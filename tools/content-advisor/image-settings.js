import {
  imageAdjustments, imageConfigFromUrl, imageHasPreset, imageRenditionUrl, validateImageConfig,
} from '../../scripts/image-config.js';
import { closestSmartCrop } from '../../scripts/smart-crops.js';

function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

export default function mountImageSettings(section, onChange) {
  let values = {};
  const preview = node('figure', '', { class: 'image-settings-preview' });
  const views = node('div', '', { class: 'image-settings-views', role: 'group', 'aria-label': 'Image view' });
  const cropButton = node('sp-button', 'Edit crop', { variant: 'secondary', size: 's', 'data-image-view': 'crop' });
  const resultButton = node('sp-button', 'Preview result', { variant: 'secondary', size: 's', 'data-image-view': 'result' });
  views.append(cropButton, resultButton);
  const cropView = node('div', '', { class: 'image-settings-crop-view' });
  const resultView = node('div', '', { class: 'image-settings-result' });
  const previewMode = node('sp-picker', '', {
    id: 'image-preview-screen', label: 'Preview screen size', 'aria-label': 'Preview screen size',
  });
  [['selected', 'Crop being edited'], ['mobile', 'Mobile'], ['tablet', 'Tablet'], ['desktop', 'Desktop']]
    .forEach(([value, label]) => previewMode.append(node('sp-menu-item', label, { value })));
  previewMode.value = 'selected';
  const previewContext = node('p', '', { class: 'image-settings-preview-context' });
  const previewImage = node('img', '', { alt: 'Dynamic Media delivery preview' });
  const previewStatus = node('p', '', { role: 'status', class: 'image-settings-preview-status' });
  resultView.append(
    node('sp-field-label', 'Preview screen size (does not change your edits)', { for: previewMode.id }),
    previewMode,
    previewContext,
    previewImage,
    previewStatus,
  );
  preview.append(views, resultView, cropView);
  const showView = (value) => {
    cropView.hidden = value !== 'crop';
    resultView.hidden = value !== 'result';
    cropButton.setAttribute('aria-pressed', String(value === 'crop'));
    resultButton.setAttribute('aria-pressed', String(value === 'result'));
  };
  resultButton.addEventListener('click', () => showView('result'));
  showView('crop');
  const tabs = node('sp-tabs', '', { selected: 'transform', size: 'm' });
  tabs.auto = true;
  tabs.label = 'Image settings';
  const panels = {};
  ['Transform', 'Adjust'].forEach((title) => {
    const value = title.toLowerCase();
    const tab = node('sp-tab', '', { value, label: title });
    panels[value] = node('sp-tab-panel', '', { value });
    tabs.append(tab, panels[value]);
  });
  tabs.addEventListener('change', (event) => {
    if (event.target === tabs) showView(tabs.selected === 'adjust' ? 'result' : 'crop');
  });
  cropButton.addEventListener('click', () => { tabs.selected = 'transform'; showView('crop'); });
  section.append(preview, tabs);
  const display = node('fieldset', '', { class: 'image-settings-display' });
  display.append(node('legend', 'Display settings - all crops'));
  panels.transform.append(display);
  const controls = new Map();
  const changed = () => { onChange(); };
  const select = (name, label, choices) => {
    const id = `image-setting-${name}`;
    const field = node('div', '', { class: 'image-settings-field' });
    const picker = node('sp-picker', '', { name, id, label });
    choices.forEach(([value, text]) => picker.append(node('sp-menu-item', text, { value })));
    field.append(node('sp-field-label', label, { for: id }), picker);
    display.append(field);
    picker.addEventListener('change', changed);
    controls.set(name, picker);
  };
  select('fit', 'Fit on the page', [
    ['natural', 'Keep crop proportions'], ['crop', 'Fill frame'], ['contain', 'Fit entire crop inside frame'],
  ]);
  select('rotate', 'Rotate clockwise', [
    ['0', 'No rotation'], ['90', '90 degrees'], ['180', '180 degrees'], ['270', '270 degrees'],
  ]);
  select('flip', 'Flip', [['none', 'None'], ['h', 'Horizontal'], ['v', 'Vertical'], ['hv', 'Both']]);
  display.append(node('p', 'These settings apply to every crop. Use Preview result to see the delivered image.'));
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
      changed();
    });
    field.append(slider, reset);
    panels.adjust.append(field);
    controls.set(name, slider);
  });
  const monochrome = node('sp-button', 'Black and white', { variant: 'secondary', 'data-action': 'monochrome' });
  monochrome.addEventListener('click', () => {
    values.saturation = -100;
    controls.get('saturation').value = -100;
    changed();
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
    values = { ...Object.fromEntries(defaults), ...config };
    controls.forEach((control, key) => {
      control.value = key === 'rotate' ? String(config.rotate || 0)
        : ({ fit: config.fit || 'natural', flip: config.flip || 'none' }[key] ?? values[key]);
    });
    tint.checked = Boolean(config.tint);
    color.value = config.tint || '#3b82f6';
  };
  reset.addEventListener('click', () => { resetValues({}); changed(); });
  panels.adjust.append(monochrome, tintField, reset, node('p', 'Reset restores fit, orientation and adjustments. Crop rectangles are unchanged.'));
  let timer;
  let source;
  let entries = [];
  let selected = '';
  let enabled = false;
  const read = () => validateImageConfig({
    ...Object.fromEntries(Object.keys(imageAdjustments).map((key) => [key, values[key]])),
    fit: controls.get('fit').value,
    flip: controls.get('flip').value,
    rotate: Number(controls.get('rotate').value),
    ...(tint.checked ? { tint: color.value } : {}),
  });
  const renderPreview = () => {
    if (!source) return;
    try {
      const mode = previewMode.value;
      const ratio = { mobile: 1, tablet: 4 / 3, desktop: 16 / 9 }[mode];
      const crop = ratio ? closestSmartCrop(entries, ratio)
        : entries.find((entry) => entry.name === selected);
      previewContext.textContent = crop
        ? `Preview uses Smart Crop "${crop.name}". You are editing "${selected}".`
        : 'Preview uses the original image without a Smart Crop.';
      const config = imageHasPreset(source) ? null : read();
      const url = imageRenditionUrl(
        source,
        640,
        crop,
        config,
        ratio || (crop ? crop.aspectRatio.width / crop.aspectRatio.height : 16 / 9),
      );
      if (previewImage.getAttribute('src') === url) return;
      previewStatus.textContent = 'Loading delivery preview...';
      previewImage.src = url;
    } catch (error) {
      previewStatus.textContent = error.message;
      previewImage.removeAttribute('src');
    }
  };
  previewMode.addEventListener('change', renderPreview);
  previewImage.addEventListener('load', () => { previewStatus.textContent = 'Delivery preview only. Save to update the page.'; });
  previewImage.addEventListener('error', () => { previewStatus.textContent = 'Delivery preview unavailable. Check the delivery URL and access permissions.'; });
  return {
    transform: panels.transform,
    cropView,
    editCrop() { tabs.selected = 'transform'; showView('crop'); },
    reset(href, config) {
      clearTimeout(timer);
      source = undefined;
      previewImage.removeAttribute('src');
      previewMode.value = 'selected';
      tabs.selected = 'transform';
      showView('crop');
      resetValues(config ?? (imageHasPreset(href) ? {} : imageConfigFromUrl(href)));
    },
    setDisabled(disabled) {
      enabled = !disabled;
      [...controls.values(), tint, color, monochrome, reset,
        ...panels.adjust.querySelectorAll('[data-reset-image-setting]')]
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
