import './vendor/spectrum.min.js';
import { validateCropRectangle, validateSmartCrops } from '../../scripts/smart-crops.js';
import { cropAssetUrl, discoverCropRectangles } from './smart-crops.js';
import { imageHasPreset } from '../../scripts/image-config.js';
import mountImageSettings from './image-settings.js';
import resizeCrop from './crop-geometry.js';

function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  return node;
}

export default function mountImageCropEditor(root, options = {}) {
  const { fetchMetadata = fetch, onChange = () => {} } = options;
  const owner = root.ownerDocument || root;
  if (!owner.querySelector('link[data-image-crop-editor]')) {
    const sheet = element('link', '', {
      rel: 'stylesheet',
      href: new URL('./image-crops.css', import.meta.url).href,
      'data-image-crop-editor': '',
    });
    owner.head.append(sheet);
  }
  const section = element('section', '', { class: 'image-crop-editor', 'aria-label': 'Image settings' });
  section.hidden = true;
  const heading = element('h2', 'Image settings');
  const help = element('p', 'Drag the rectangle or its corner to adjust this crop. Click outside it to center on a subject.');
  const status = element('p', '', { role: 'status' });
  const pickerLabel = element('sp-field-label', 'Smart Crop', { for: 'image-crop-name' });
  const picker = element('sp-picker', '', { id: 'image-crop-name', label: 'Smart Crop' });
  const pickerRow = element('div', '', { class: 'image-crop-picker-row' });
  const addCrop = element('sp-button', '+', {
    variant: 'secondary',
    treatment: 'outline',
    type: 'button',
    'aria-label': 'Add crop',
    'aria-expanded': 'false',
    'data-action': 'add-crop',
  });
  pickerRow.append(picker, addCrop);
  const newCrop = element('fieldset', '', {
    class: 'image-crop-new', id: `image-new-crop-${crypto.randomUUID()}`,
  });
  newCrop.hidden = true;
  addCrop.setAttribute('aria-controls', newCrop.id);
  const newFields = element('div', '', { class: 'image-crop-fields' });
  const newControls = {};
  [['cropName', 'Crop name'], ['targetWidth', 'Target width (px)'], ['targetHeight', 'Target height (px)']].forEach(([key, label]) => {
    const id = `${newCrop.id}-${key}`;
    const name = key === 'cropName';
    const control = element(name ? 'sp-textfield' : 'sp-number-field', '', {
      id, name: key, required: '',
    });
    if (name) control.maxlength = 100;
    else {
      control.min = 1;
      control.step = 1;
      control.formatOptions = { maximumFractionDigits: 0, useGrouping: false };
    }
    newControls[key] = control;
    const wrapper = element('div', '', { class: name ? 'image-crop-name-field' : '' });
    wrapper.append(element('sp-field-label', label, { for: id }), control);
    newFields.append(wrapper);
  });
  const createCrop = element('sp-button', 'Add crop', {
    variant: 'accent', type: 'button', 'data-action': 'create-crop',
  });
  const cancelCrop = element('sp-button', 'Cancel', {
    variant: 'secondary', type: 'button', 'data-action': 'cancel-crop',
  });
  const newActions = element('div', '', { class: 'image-crop-new-actions' });
  newActions.append(cancelCrop, createCrop);
  newCrop.append(
    element('legend', 'New crop'),
    element('p', 'Choose a unique name and target dimensions. The new crop starts with the selected rectangle; adjust it after adding.'),
    newFields,
    newActions,
  );
  const dimensions = element('p');
  const stage = element('div', '', { class: 'image-crop-stage' });
  const image = element('img', '', { alt: 'Original image for crop positioning', draggable: 'false' });
  const rectangle = element('div', '', { class: 'image-crop-rectangle', 'aria-hidden': 'true' });
  const handle = element('span', '', { class: 'image-crop-handle' });
  rectangle.append(handle);
  stage.append(image, rectangle);
  const fields = element('div', '', { class: 'image-crop-fields' });
  const controls = {};
  [['x', 'Left (px)'], ['y', 'Top (px)'], ['width', 'Crop width (px)'], ['height', 'Crop height (px)']].forEach(([key, label]) => {
    const wrapper = element('div');
    const id = `image-crop-${key}`;
    controls[key] = element('sp-number-field', '', {
      id, name: key, min: key === 'x' || key === 'y' ? '0' : '1', step: '1', required: '',
    });
    wrapper.append(element('sp-field-label', label, { for: id }), controls[key]);
    fields.append(wrapper);
  });
  const revert = element('sp-button', 'Restore original Smart Crop', {
    variant: 'secondary', size: 's', 'data-action': 'revert-crop',
  });
  let ready = false;
  let crops = [];
  let active = '';
  let sourceHref;
  section.append(heading, element('p', 'Changes apply only to this block. The original DAM asset is unchanged.'), status);
  const settings = mountImageSettings(section, () => {
    onChange();
    if (ready) settings.preview(sourceHref, crops, active);
  });
  section.querySelector('.image-settings-preview').before(pickerLabel, pickerRow, newCrop);
  settings.cropView.append(stage, help);
  const ratioPicker = element('sp-picker', '', {
    label: 'Crop aspect ratio', name: 'cropRatio', id: 'image-crop-ratio',
  });
  [['target', 'Current proportions'], ['original', 'Match original proportions'], ['1:1', 'Square (1:1)'],
    ['4:3', 'Landscape (4:3)'], ['16:9', 'Wide (16:9)'], ['3:4', 'Portrait (3:4)'], ['9:16', 'Tall (9:16)']]
    .forEach(([value, label]) => ratioPicker.append(element('sp-menu-item', label, { value })));
  const lockRatio = element('sp-switch', 'Lock aspect ratio', { name: 'lockAspectRatio' });
  const zoom = element('sp-slider', '', { name: 'cropZoom', 'data-action': 'crop-zoom' });
  zoom.label = 'Zoom current crop';
  zoom.min = 1;
  zoom.max = 4;
  zoom.step = 0.05;
  zoom.value = 1;
  const cropControls = element('fieldset', '', { class: 'image-settings-crop-controls' });
  const exact = element('details', '', { class: 'image-crop-exact' });
  exact.append(element('summary', 'Exact crop coordinates'), dimensions, fields);
  cropControls.append(
    element('legend', 'Crop shape - selected crop only'),
    element('sp-field-label', 'Shape when locked', { for: ratioPicker.id }),
    ratioPicker,
    lockRatio,
    zoom,
    exact,
    revert,
  );
  settings.transform.prepend(cropControls);
  const footer = root.querySelector('footer');
  if (footer) footer.before(section);
  else (root.body || root).append(section);
  let generation = 0;
  let delivered = new Map();
  let dirty = false;
  let drag;
  let sourceWidth;
  let sourceHeight;
  let preset = false;
  let dimensionChanged;
  let zoomBase;
  let zoomName;
  const notifyChange = () => {
    settings.editCrop();
    if (ready) settings.preview(sourceHref, crops, active);
    onChange();
  };
  const message = (text, error = false) => {
    status.textContent = text;
    status.setAttribute('role', error ? 'alert' : 'status');
  };
  const current = () => crops.find((crop) => crop.name === active);
  const coordinates = () => current()?.crop || delivered.get(active)?.crop;
  const targetRatio = () => current().aspectRatio.width / current().aspectRatio.height;
  const resetZoom = () => {
    zoomBase = coordinates() ? { ...coordinates() } : undefined;
    zoomName = active;
    zoom.value = 1;
  };
  const draw = () => {
    const crop = coordinates();
    rectangle.hidden = !crop;
    if (!crop) return;
    rectangle.style.left = `${(crop.x / sourceWidth) * 100}%`;
    rectangle.style.top = `${(crop.y / sourceHeight) * 100}%`;
    rectangle.style.width = `${(crop.width / sourceWidth) * 100}%`;
    rectangle.style.height = `${(crop.height / sourceHeight) * 100}%`;
  };
  const render = () => {
    const crop = coordinates();
    const disabled = !ready || !newCrop.hidden || preset;
    Object.entries(controls).forEach(([key, control]) => {
      control.disabled = disabled || !crop;
      control.value = crop?.[key] ?? 0;
      control.max = key === 'x' || key === 'width' ? sourceWidth : sourceHeight;
    });
    picker.disabled = disabled || !crops.length;
    addCrop.disabled = disabled;
    picker.value = active;
    const original = delivered.get(active);
    const selected = current();
    const changedTarget = original && selected && (selected.width !== original.width
      || selected.height !== original.height
      || selected.aspectRatio.width / selected.aspectRatio.height
        !== original.aspectRatio.width / original.aspectRatio.height);
    revert.disabled = disabled || !original
      || !(selected?.crop || selected?.lockAspectRatio || changedTarget);
    ratioPicker.disabled = disabled || !crop;
    lockRatio.disabled = disabled || !crop;
    zoom.disabled = disabled || !crop;
    lockRatio.checked = Boolean(current()?.lockAspectRatio);
    const ratio = crop ? targetRatio() : 0;
    const knownRatio = ['1:1', '4:3', '16:9', '3:4', '9:16'].find((value) => {
      const [width, height] = value.split(':').map(Number);
      return Math.abs(width / height - ratio) < 0.00001;
    });
    ratioPicker.value = knownRatio || 'target';
    if (crop) {
      ratioPicker.querySelector('[value="target"]').textContent = `Current proportions (${Number(ratio.toFixed(2))}:1)`;
    }
    settings.setDisabled(disabled);
    if (zoomName !== active) resetZoom();
    dirty = false;
    draw();
    if (ready) settings.preview(sourceHref, crops, active);
  };
  const commit = () => {
    if (!dirty) return;
    let crop = validateCropRectangle({
      ...Object.fromEntries(Object.entries(controls).map(([key, control]) => [
        key, control.value === '' || control.value == null ? NaN : Number(control.value),
      ])),
      sourceWidth,
      sourceHeight,
    });
    if (current().lockAspectRatio && dimensionChanged) {
      const width = dimensionChanged === 'height' ? crop.height * targetRatio() : crop.width;
      crop = resizeCrop(crop, width, crop.height, targetRatio());
      controls.width.value = crop.width;
      controls.height.value = crop.height;
    }
    current().crop = crop;
    dirty = false;
    dimensionChanged = undefined;
    resetZoom();
    revert.disabled = !delivered.has(active);
    draw();
    message('Custom crop — applies only to this block.');
  };
  const closeNewCrop = () => {
    newCrop.hidden = true;
    addCrop.setAttribute('aria-expanded', 'false');
    render();
    notifyChange();
  };
  addCrop.addEventListener('click', () => {
    if (!ready || !newCrop.hidden || preset) return;
    try {
      commit();
      newControls.cropName.value = '';
      newControls.targetWidth.value = current()?.width || sourceWidth;
      newControls.targetHeight.value = current()?.height || sourceHeight;
      Object.values(newControls).forEach((control) => { control.invalid = false; });
      newCrop.hidden = false;
      addCrop.setAttribute('aria-expanded', 'true');
      render();
      message('Name the new crop and choose its target dimensions.');
      newControls.cropName.focus();
      notifyChange();
    } catch (error) {
      message(error.message, true);
    }
  });
  cancelCrop.addEventListener('click', () => {
    closeNewCrop();
    message('New crop cancelled. Existing crops have not changed.');
    addCrop.updateComplete.then(() => addCrop.focus());
  });
  newCrop.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancelCrop.click();
  });
  createCrop.addEventListener('click', () => {
    if (!ready || newCrop.hidden || preset) return;
    try {
      const name = newControls.cropName.value.trim();
      newControls.cropName.invalid = !name || name.length > 100
        || crops.some((crop) => crop.name === name);
      if (newControls.cropName.invalid) {
        newControls.cropName.focus();
        throw new Error('Use a unique crop name with 1 to 100 characters.');
      }
      const width = Number(newControls.targetWidth.value);
      const height = Number(newControls.targetHeight.value);
      newControls.targetWidth.invalid = !Number.isSafeInteger(width) || width <= 0;
      newControls.targetHeight.invalid = !Number.isSafeInteger(height) || height <= 0;
      const invalid = Object.values(newControls).find((control) => control.invalid);
      if (invalid) {
        invalid.focus();
        throw new Error('Target width and height must be positive whole pixels.');
      }
      crops = validateSmartCrops([...crops, {
        name,
        width,
        height,
        aspectRatio: { width, height },
        crop: {
          ...(coordinates() || {
            x: 0, y: 0, width: sourceWidth, height: sourceHeight, sourceWidth, sourceHeight,
          }),
        },
      }]);
      active = name;
      picker.append(element('sp-menu-item', name, { value: name }));
      closeNewCrop();
      message('Custom crop added. Adjust its rectangle, then save image crops to update this block.');
      picker.updateComplete.then(() => picker.focus());
    } catch (error) {
      message(error.message, true);
    }
  });
  Object.values(controls).forEach((control) => {
    control.addEventListener('input', () => {
      dirty = true;
      if (['width', 'height'].includes(control.name)) dimensionChanged = control.name;
    });
    control.addEventListener('change', () => {
      dirty = true;
      try { commit(); } catch (error) { message(error.message, true); }
      notifyChange();
    });
  });
  picker.addEventListener('change', () => {
    try {
      commit();
      if (!crops.some((crop) => crop.name === picker.value)) return;
      active = picker.value;
      settings.editCrop();
      resetZoom();
      message(current().crop ? 'Custom crop — applies only to this block.' : 'Delivered Smart Crop (unchanged).');
      render();
    } catch (error) {
      picker.value = active;
      message(error.message, true);
    }
  });
  revert.addEventListener('click', () => {
    if (!ready || !delivered.has(active)) return;
    const { crop, ...original } = delivered.get(active);
    crops[crops.findIndex((entry) => entry.name === active)] = {
      ...original, aspectRatio: { ...original.aspectRatio },
    };
    dimensionChanged = undefined;
    resetZoom();
    message('Delivered Smart Crop restored. Save to update this block.');
    render();
    notifyChange();
  });
  const applyRatio = () => {
    if (!ready || preset || !current() || !newCrop.hidden) return;
    try {
      commit();
      current().lockAspectRatio = lockRatio.checked;
      if (lockRatio.checked) {
        const crop = coordinates();
        current().crop = resizeCrop(crop, crop.width, crop.height, targetRatio(), true);
      }
      resetZoom();
      render();
      notifyChange();
    } catch (error) { message(error.message, true); }
  };
  lockRatio.addEventListener('change', applyRatio);
  ratioPicker.addEventListener('change', () => {
    if (!ready || preset || !current() || !newCrop.hidden) return;
    try {
      commit();
      const choice = ratioPicker.value;
      let ratioDimensions = choice.split(':').map(Number);
      if (choice === 'original') ratioDimensions = [sourceWidth, sourceHeight];
      if (choice === 'target') {
        ratioDimensions = [current().aspectRatio.width, current().aspectRatio.height];
      }
      const [width, height] = ratioDimensions;
      current().aspectRatio = { width, height };
      current().height = Math.max(1, Math.round((current().width * height) / width));
      lockRatio.checked = true;
      applyRatio();
    } catch (error) { message(error.message, true); }
  });
  const zoomCrop = (event) => {
    if (!ready || preset || !zoomBase || !newCrop.hidden) return;
    try {
      commit();
      const range = event.composedPath().find((part) => part.localName === 'input' && part.type === 'range');
      const factor = range ? Number(range.value) : zoom.value;
      current().crop = resizeCrop(
        zoomBase,
        zoomBase.width / factor,
        zoomBase.height / factor,
        current().lockAspectRatio ? targetRatio() : null,
        true,
      );
      render();
      notifyChange();
    } catch (error) { message(error.message, true); }
  };
  zoom.addEventListener('input', zoomCrop);
  zoom.addEventListener('change', zoomCrop);
  image.addEventListener('click', (event) => {
    if (!ready || preset || !coordinates() || !newCrop.hidden) return;
    const bounds = image.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    try {
      commit();
      const crop = { ...coordinates() };
      const x = ((event.clientX - bounds.left) / bounds.width) * sourceWidth - crop.width / 2;
      const y = ((event.clientY - bounds.top) / bounds.height) * sourceHeight - crop.height / 2;
      crop.x = Math.max(0, Math.min(sourceWidth - crop.width, Math.round(x)));
      crop.y = Math.max(0, Math.min(sourceHeight - crop.height, Math.round(y)));
      current().crop = validateCropRectangle(crop);
      resetZoom();
      render();
      notifyChange();
    } catch (error) { message(error.message, true); }
  });
  rectangle.addEventListener('pointerdown', (event) => {
    if (!ready || preset || !newCrop.hidden || event.button !== 0) return;
    try { commit(); } catch (error) { message(error.message, true); return; }
    const bounds = stage.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    drag = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      bounds,
      crop: { ...coordinates() },
      resize: event.target === handle,
    };
    rectangle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  rectangle.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = Math.round(((event.clientX - drag.x) / drag.bounds.width) * sourceWidth);
    const dy = Math.round(((event.clientY - drag.y) / drag.bounds.height) * sourceHeight);
    const crop = { ...drag.crop };
    if (drag.resize) {
      crop.width = Math.max(1, Math.min(sourceWidth - crop.x, crop.width + dx));
      crop.height = Math.max(1, Math.min(sourceHeight - crop.y, crop.height + dy));
      if (current().lockAspectRatio) {
        const width = Math.abs(dx / drag.crop.width) >= Math.abs(dy / drag.crop.height)
          ? crop.width : crop.height * targetRatio();
        Object.assign(crop, resizeCrop(crop, width, crop.height, targetRatio()));
      }
    } else {
      crop.x = Math.max(0, Math.min(sourceWidth - crop.width, crop.x + dx));
      crop.y = Math.max(0, Math.min(sourceHeight - crop.height, crop.y + dy));
    }
    current().crop = validateCropRectangle(crop);
    render();
    message('Custom crop — applies only to this block.');
    notifyChange();
  });
  const endDrag = () => { drag = undefined; resetZoom(); };
  rectangle.addEventListener('pointerup', endDrag);
  rectangle.addEventListener('pointercancel', endDrag);
  rectangle.addEventListener('lostpointercapture', endDrag);
  image.addEventListener('error', () => {
    if (!section.hidden) message('The original image preview could not load. Use the original-pixel coordinate fields.', true);
  });
  return {
    section,
    show(visible) {
      section.hidden = !visible;
      if (!visible) drag = undefined;
    },
    clear() {
      generation += 1;
      ready = false;
      drag = undefined;
      newCrop.hidden = true;
      addCrop.setAttribute('aria-expanded', 'false');
      render();
      section.hidden = true;
      image.removeAttribute('src');
      settings.clear();
    },
    get ready() { return ready && newCrop.hidden && !preset; },
    async load(href, savedCrops, config = null) {
      generation += 1;
      const request = generation;
      ready = false;
      drag = undefined;
      sourceHref = href;
      zoomName = undefined;
      newCrop.hidden = true;
      addCrop.setAttribute('aria-expanded', 'false');
      picker.replaceChildren();
      crops = [];
      active = '';
      dimensions.textContent = '';
      render();
      image.removeAttribute('src');
      message('Loading original image dimensions and delivered Smart Crops...');
      onChange();
      try {
        preset = imageHasPreset(href);
        settings.reset(href, config);
        const saved = validateSmartCrops(savedCrops);
        const metadata = await discoverCropRectangles(href, fetchMetadata);
        if (request !== generation) return false;
        ({ sourceWidth, sourceHeight } = metadata);
        if (saved.some(({ crop }) => crop && (crop.sourceWidth !== sourceWidth
          || crop.sourceHeight !== sourceHeight))) {
          throw new Error('The original image dimensions have changed. Saved crops were retained; reselect the asset before editing.');
        }
        delivered = new Map(metadata.crops.map((crop) => [crop.name, crop]));
        crops = saved.map((crop) => ({ ...crop }));
        metadata.crops.forEach(({ crop, ...entry }) => {
          if (!crops.some((item) => item.name === entry.name)) crops.push(entry);
        });
        if (crops.some((crop) => !crop.crop && !delivered.has(crop.name))) {
          throw new Error('Delivered rectangles are unavailable for these Smart Crops. Saved crops have not changed.');
        }
        crops.forEach(({ name }) => picker.append(element('sp-menu-item', name, { value: name })));
        active = crops[0]?.name || '';
        const preview = cropAssetUrl(href);
        // A modified rendition is not the original coordinate space.
        preview.search = '';
        image.width = sourceWidth;
        image.height = sourceHeight;
        stage.style.maxWidth = `${Math.min(640, (280 * sourceWidth) / sourceHeight)}px`;
        image.src = preview.href;
        dimensions.textContent = `Original image: ${sourceWidth} × ${sourceHeight} pixels.`;
        ready = true;
        render();
        if (preset) message('This image uses a preset. Choose a rendition without a preset to use custom image settings.');
        else if (!crops.length) message('No delivered Smart Crops. Use + to add a custom crop.');
        else message(current().crop ? 'Custom crop — applies only to this block.' : 'Delivered Smart Crop (unchanged).');
        notifyChange();
        return true;
      } catch (error) {
        if (request !== generation) return false;
        message(`${error.message} No changes were saved.`, true);
        ready = false;
        onChange();
        return false;
      }
    },
    read() {
      if (!ready) throw new Error('Wait for valid image crop metadata before saving. Saved crops have not changed.');
      if (!newCrop.hidden) throw new Error('Finish adding the new crop or cancel before saving.');
      if (preset) throw new Error('Choose a rendition without a preset before editing.');
      commit();
      return validateSmartCrops(crops);
    },
    readConfig() { return settings.read(); },
  };
}
