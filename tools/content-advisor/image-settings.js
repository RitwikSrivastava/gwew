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
  const previewMode = node('sp-picker', '', { label: 'Delivery preview', 'aria-label': 'Delivery preview' });
  [['selected', 'Selected crop'], ['mobile', 'Mobile (1:1)'], ['tablet', 'Tablet (4:3)'], ['desktop', 'Desktop (16:9)']]
    .forEach(([value, label]) => previewMode.append(node('sp-menu-item', label, { value })));
  previewMode.value = 'selected';
  const previewImage = node('img', '', { alt: 'Dynamic Media delivery preview' });
  const previewStatus = node('figcaption', '', { role: 'status' });
  preview.append(previewMode, previewImage, previewStatus);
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
  section.append(preview, tabs);
  const controls = new Map();
  const changed = () => { onChange(); };
  const select = (name, label, choices) => {
    const id = `image-setting-${name}`;
    const field = node('div', '', { class: 'image-settings-field' });
    const picker = node('sp-picker', '', { name, id, label });
    choices.forEach(([value, text]) => picker.append(node('sp-menu-item', text, { value })));
    field.append(node('sp-field-label', label, { for: id }), picker);
    panels.transform.append(field);
    picker.addEventListener('change', changed);
    controls.set(name, picker);
  };
  select('fit', 'Fit in responsive frame', [
    ['natural', 'Natural crop proportions'], ['crop', 'Fill frame'], ['contain', 'Show entire image'],
  ]);
  select('rotate', 'Rotate clockwise', [
    ['0', 'No rotation'], ['90', '90 degrees'], ['180', '180 degrees'], ['270', '270 degrees'],
  ]);
  select('flip', 'Flip', [['none', 'None'], ['h', 'Horizontal'], ['v', 'Vertical'], ['hv', 'Both']]);
  panels.transform.append(node('p', 'Fit and orientation apply after the selected crop.'));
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
    reset(href, config) {
      clearTimeout(timer);
      source = undefined;
      previewImage.removeAttribute('src');
      previewMode.value = 'selected';
      tabs.selected = 'transform';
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
