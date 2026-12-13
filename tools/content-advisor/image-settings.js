import {
  imageAdjustments, imageConfigFromUrl, imageHasPreset, imageRenditionUrl, validateImageConfig,
} from '../../scripts/image-config.js';

function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

export default function mountImageSettings(section, onChange) {
  let values = {};
  const preview = node('figure', '', { class: 'image-settings-preview' });
  const previewContext = node('p', '', { class: 'image-settings-preview-context' });
  const previewImage = node('img', '', { alt: 'Image preview with crop and image adjustments' });
  const previewStatus = node('p', '', { role: 'status', class: 'image-settings-preview-status' });
  preview.append(
    node('figcaption', 'Preview'),
    previewContext,
    previewImage,
    previewStatus,
  );
  const tabs = node('sp-tabs', '', { selected: 'image', size: 'm' });
  tabs.auto = true;
  tabs.label = 'Image settings';
  const panels = {};
  [['image', 'Image'], ['crop', 'Crops']].forEach(([value, title]) => {
    const tab = node('sp-tab', '', { value, label: title });
    panels[value] = node('sp-tab-panel', '', { value });
    tabs.append(tab, panels[value]);
  });
  section.append(preview, tabs);
  const display = node('fieldset', '', { class: 'image-settings-display' });
  display.append(node('legend', 'Orientation'));
  panels.image.append(display);
  const controls = new Map();
  const changed = () => { onChange(); };
  const fitting = node('fieldset', '', { class: 'image-settings-display image-settings-fitting' });
  const fitId = `image-container-fit-${crypto.randomUUID()}`;
  const fitHelp = node('p', 'Fit and Fill use the page layout, not delivery dimensions. With automatic height, both look the same. The preview demonstrates the choice in its own frame.', { id: `${fitId}-help` });
  const fitControls = [];
  fitting.append(node('legend', 'Inside the container'), fitHelp);
  [['contain', 'Fit inside container', 'Show the entire crop; leave space if needed.'],
    ['cover', 'Fill container', 'Fill the frame; trim the crop further if needed.']]
    .forEach(([value, label, description]) => {
      const option = node('label', '', { class: 'image-settings-fit-option' });
      const radio = node('input', '', {
        type: 'radio',
        name: fitId,
        value,
        'data-container-fit': value,
        'aria-describedby': `${fitId}-help`,
      });
      const text = node('span');
      text.append(node('strong', label), node('span', description));
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        values.containerFit = radio.value;
        changed();
      });
      option.append(radio, text);
      fitting.append(option);
      fitControls.push(radio);
    });
  panels.image.prepend(fitting);
  const rotation = node('p', '', { 'data-image-rotation': '', role: 'status' });
  const orientation = node('div', '', { class: 'image-settings-orientation' });
  const orientationButtons = [];
  const flipButtons = new Map();
  const updateOrientation = () => {
    rotation.textContent = `Rotation: ${values.rotate || 0} degrees`;
    flipButtons.forEach((button, direction) => {
      const pressed = (values.flip || 'none').includes(direction);
      button.setAttribute('aria-pressed', String(pressed));
      button.variant = pressed ? 'accent' : 'secondary';
    });
  };
  [['rotate-left', 'Rotate left', 'Rotate image left'], ['rotate-right', 'Rotate right', 'Rotate image right'],
    ['flip-h', 'Flip horizontal', 'Flip image horizontally'],
    ['flip-v', 'Flip vertical', 'Flip image vertically']].forEach(([action, label, accessibleLabel]) => {
    const button = node('sp-button', label, {
      variant: 'secondary', 'data-action': action, 'aria-label': accessibleLabel,
    });
    button.addEventListener('click', () => {
      if (action.startsWith('rotate')) {
        values.rotate = ((values.rotate || 0) + (action === 'rotate-right' ? 90 : 270)) % 360;
      } else {
        const direction = action.slice(-1);
        const flipped = new Set(values.flip === 'none' ? [] : (values.flip || '').split(''));
        if (flipped.has(direction)) flipped.delete(direction);
        else flipped.add(direction);
        values.flip = ['h', 'v'].filter((axis) => flipped.has(axis)).join('') || 'none';
      }
      updateOrientation();
      changed();
    });
    if (action.startsWith('flip')) flipButtons.set(action.slice(-1), button);
    orientationButtons.push(button);
    orientation.append(button);
  });
  display.append(rotation, orientation);
  panels.image.append(node('p', 'Image adjustments apply to every crop. Edit crop positioning in Crops.'));
  const legacyFit = node('div', '', { class: 'image-settings-legacy-fit' });
  legacyFit.hidden = true;
  const clearFit = node('sp-button', 'Use crop proportions', {
    variant: 'secondary', size: 's', 'data-action': 'clear-legacy-fit',
  });
  const updateLegacyFit = () => { legacyFit.hidden = !values.fit; };
  clearFit.addEventListener('click', () => {
    delete values.fit;
    updateLegacyFit();
    changed();
  });
  legacyFit.append(
    node('p', 'Previously saved frame fitting is still applied. Use crop proportions to remove it without changing other adjustments.'),
    clearFit,
  );
  panels.image.append(legacyFit);
  let colorSaturation = 0;
  const monochrome = node('sp-switch', 'Black and white', { name: 'monochrome', 'data-action': 'monochrome' });
  const updateMonochrome = () => {
    monochrome.checked = values.saturation === -100;
    if (!monochrome.checked) colorSaturation = values.saturation || 0;
  };
  monochrome.addEventListener('change', () => {
    values.saturation = monochrome.checked ? -100 : colorSaturation;
    controls.get('saturation').value = values.saturation;
    changed();
  });
  Object.entries(imageAdjustments).forEach(([name, definition]) => {
    const field = node('div', '', { class: 'image-settings-field image-settings-slider-field' });
    const slider = node('sp-slider', '', { name, 'data-image-setting': name });
    slider.label = definition.label;
    slider.min = definition.min;
    slider.max = definition.max;
    slider.step = 1;
    const update = (event) => {
      const range = event.composedPath().find((part) => part.localName === 'input' && part.type === 'range');
      values[name] = range ? Number(range.value) : slider.value;
      updateMonochrome();
      changed();
    };
    slider.addEventListener('input', update);
    slider.addEventListener('change', update);
    const reset = node('sp-button', 'Reset', {
      variant: 'secondary',
      size: 's',
      'data-reset-image-setting': name,
      'aria-label': `Reset ${definition.label.toLowerCase()}`,
    });
    reset.addEventListener('click', () => {
      values[name] = definition.default;
      slider.value = definition.default;
      updateMonochrome();
      changed();
    });
    field.append(slider, reset);
    panels.image.append(field);
    controls.set(name, slider);
  });
  const tint = node('sp-switch', 'Apply tint', { name: 'enableTint' });
  const color = node('input', '', {
    type: 'color', name: 'tint', 'aria-label': 'Tint color', value: '#3b82f6',
  });
  const tintField = node('div', '', { class: 'image-settings-tint' });
  tintField.append(tint, color);
  tint.addEventListener('change', changed);
  color.addEventListener('input', changed);
  const reset = node('sp-button', 'Reset image settings', { variant: 'secondary', 'data-action': 'reset-image-settings' });
  const resetValues = (value) => {
    const config = validateImageConfig(value);
    const defaults = Object.entries(imageAdjustments).map(([key, field]) => [key, field.default]);
    values = { ...Object.fromEntries(defaults), containerFit: 'contain', ...config };
    controls.forEach((control, key) => { control.value = values[key]; });
    fitControls.forEach((control) => { control.checked = control.value === values.containerFit; });
    colorSaturation = 0;
    updateMonochrome();
    tint.checked = Boolean(config.tint);
    color.value = config.tint || '#3b82f6';
    updateLegacyFit();
    updateOrientation();
  };
  reset.addEventListener('click', () => { resetValues({}); changed(); });
  panels.image.append(monochrome, tintField, reset, node('p', 'Reset restores image adjustments and orientation, selects Fit inside container, and removes saved delivery frame fitting. Crop rectangles are unchanged.'));
  let timer;
  let source;
  let entries = [];
  let selected = '';
  let enabled = false;
  const read = () => validateImageConfig({
    ...Object.fromEntries(Object.keys(imageAdjustments).map((key) => [key, values[key]])),
    ...(values.fit ? { fit: values.fit } : {}),
    containerFit: values.containerFit,
    flip: values.flip || 'none',
    rotate: values.rotate || 0,
    ...(tint.checked ? { tint: color.value } : {}),
  });
  const renderPreview = () => {
    if (!source) return;
    try {
      const crop = entries.find((entry) => entry.name === selected);
      previewContext.textContent = crop
        ? `Previewing crop "${crop.name}".`
        : 'Preview uses the original image without a crop.';
      const config = imageHasPreset(source) ? null : read();
      previewImage.style.objectFit = config?.containerFit || 'contain';
      const url = imageRenditionUrl(
        source,
        640,
        crop,
        config,
        crop ? crop.aspectRatio.width / crop.aspectRatio.height : undefined,
      );
      if (previewImage.getAttribute('src') === url) return;
      previewStatus.textContent = 'Loading delivery preview...';
      previewImage.src = url;
    } catch (error) {
      previewStatus.textContent = error.message;
      previewImage.removeAttribute('src');
    }
  };
  previewImage.addEventListener('load', () => { previewStatus.textContent = 'Preview updated. Save to apply changes.'; });
  previewImage.addEventListener('error', () => { previewStatus.textContent = 'Preview unavailable. Check the image URL and permissions.'; });
  return {
    crop: panels.crop,
    reset(href, config) {
      clearTimeout(timer);
      source = undefined;
      previewImage.removeAttribute('src');
      tabs.selected = 'image';
      resetValues(config ?? (imageHasPreset(href) ? {} : imageConfigFromUrl(href)));
    },
    setDisabled(disabled) {
      enabled = !disabled;
      [...controls.values(), ...orientationButtons, ...fitControls, tint, color,
        monochrome, reset, clearFit,
        ...panels.image.querySelectorAll('[data-reset-image-setting]')]
        .forEach((control) => { control.disabled = disabled; });
    },
    preview(href, crops, active) {
      source = href;
      entries = crops;
      selected = active;
      clearTimeout(timer);
      timer = setTimeout(renderPreview, 200);
    },
    clear() {
      clearTimeout(timer);
      source = undefined;
      entries = [];
      enabled = false;
      previewImage.removeAttribute('src');
    },
    read() {
      if (!enabled) throw new Error('Image settings are not editable for this rendition.');
      return read();
    },
  };
}
