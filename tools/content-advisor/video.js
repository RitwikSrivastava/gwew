import './vendor/spectrum.min.js';
import settingsHeader from './settings-header.js';
import {
  resolveVideoSettings, validateVideoConfig, validateVideoSettings,
  videoDefaults, videoDeliveryUrl, videoStyleFields, videoViewerParams,
} from '../../scripts/video-config.js';
import loadVideoPreset from '../../scripts/video-preset-loader.js';
import loadVideoPresets from './video-presets.js';

export function isVideoAsset(asset) {
  const mime = asset?.mimetype || asset?.['dc:format'];
  return typeof mime === 'string' && mime.toLowerCase().startsWith('video/');
}

export function selectedDmVideo(snapshot) {
  const index = snapshot?.selection?.blockIndex;
  if (!Number.isSafeInteger(index) || index < 0 || typeof snapshot.html !== 'string') return null;
  const doc = new DOMParser().parseFromString(snapshot.html, 'text/html');
  return doc.querySelectorAll('[data-block-index]')[index]?.classList.contains('dm-video')
    ? doc.querySelectorAll('[data-block-index]')[index] : null;
}

function videoLink(href, title) {
  const link = document.createElement('a');
  link.href = videoDeliveryUrl(href).href;
  link.title = title;
  link.textContent = link.href;
  const paragraph = document.createElement('p');
  paragraph.append(link);
  return paragraph;
}

export function videoBlockHtml(href, title, value, block) {
  const config = validateVideoConfig(value);
  const url = videoDeliveryUrl(href);
  if (config.preset) url.searchParams.set('viewerPreset', config.preset);
  else url.searchParams.delete('viewerPreset');
  videoViewerParams(url.href, config);
  const clone = block ? block.cloneNode(true) : document.createElement('div');
  clone.classList.add('dm-video');
  const metadataRows = [...clone.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'viewer config');
  if (metadataRows.length > 1) throw new Error('DM Video has duplicate Viewer Config rows.');
  let videoRow = [...clone.children].find((row) => !metadataRows.includes(row));
  if (!videoRow) {
    videoRow = document.createElement('div');
    videoRow.append(document.createElement('div'), document.createElement('div'));
    videoRow.firstElementChild.textContent = 'Video';
    clone.prepend(videoRow);
  }
  const cells = [...videoRow.children];
  if (cells.length !== 1 && (cells.length !== 2
    || cells[0].textContent.trim().toLowerCase() !== 'video')) {
    throw new Error('DM Video needs a single video cell or a labeled Video row.');
  }
  cells[cells.length - 1].replaceChildren(videoLink(url.href, title));
  const row = metadataRows[0] || document.createElement('div');
  const label = document.createElement('div');
  label.textContent = 'Viewer Config';
  const cell = document.createElement('div');
  const paragraph = document.createElement('p');
  paragraph.textContent = JSON.stringify(config);
  cell.append(paragraph);
  row.replaceChildren(label, cell);
  if (!row.parentElement) clone.append(row);
  [clone, ...clone.querySelectorAll('*')].forEach((element) => {
    ['data-block-index', 'data-prose-index', 'data-image-index'].forEach((name) => {
      element.removeAttribute(name);
    });
  });
  return clone.outerHTML;
}

function field(parent, name, title, type = 'text', value = '') {
  const tag = type === 'checkbox' ? 'sp-switch' : `sp-${type === 'number' ? 'number-field' : 'textfield'}`;
  const input = document.createElement(tag);
  input.setAttribute('name', name);
  if (type === 'checkbox') {
    input.checked = value;
    input.textContent = title;
    parent.append(input);
    return input;
  }
  input.label = title;
  if (type === 'number') {
    input.formatOptions = { maximumFractionDigits: 20, useGrouping: false };
    input.value = Number(value);
  } else {
    input.type = type;
    input.value = value;
  }
  const wrapper = document.createElement('div');
  wrapper.className = 'video-field';
  const label = document.createElement('sp-field-label');
  input.id = `video-field-${crypto.randomUUID()}`;
  label.setAttribute('for', input.id);
  label.textContent = title;
  wrapper.append(label, input);
  parent.append(wrapper);
  return input;
}

function selectField(parent, name, title, options, value) {
  const wrapper = document.createElement('div');
  wrapper.className = 'video-field';
  const label = document.createElement('sp-field-label');
  const select = document.createElement('sp-picker');
  select.setAttribute('name', name);
  select.id = `video-field-${crypto.randomUUID()}`;
  select.label = title;
  label.setAttribute('for', select.id);
  label.textContent = title;
  options.forEach((text) => {
    const option = document.createElement('sp-menu-item');
    option.value = text;
    option.textContent = text;
    select.append(option);
  });
  select.value = value;
  wrapper.append(label, select);
  parent.append(wrapper);
  return select;
}

function colorPicker(input, definition) {
  const row = document.createElement('div');
  row.className = 'video-color-field';
  const swatch = document.createElement('sp-swatch');
  swatch.label = `Choose ${definition.label.toLowerCase()}`;
  const picker = document.createElement('div');
  picker.className = 'video-color-picker';
  picker.id = `${input.id}-picker`;
  picker.hidden = true;
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', `${definition.label} picker`);
  swatch.setAttribute('aria-controls', picker.id);
  swatch.setAttribute('aria-expanded', 'false');
  const area = document.createElement('sp-color-area');
  area.labelX = 'Saturation';
  area.labelY = 'Brightness';
  const hue = document.createElement('sp-color-slider');
  hue.label = 'Hue';
  const opacity = document.createElement('sp-slider');
  opacity.label = 'Opacity (%)';
  opacity.min = 0;
  opacity.max = 100;
  opacity.step = 1;
  picker.append(area, hue, opacity);
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const channels = (color) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data;
  };
  let rgb;
  input.before(row);
  row.append(input, swatch);
  row.after(picker);
  const sync = () => {
    const color = input.value.trim() || definition.placeholder;
    try {
      validateVideoSettings({ styles: { [input.name]: color } });
      swatch.color = color;
      swatch.nothing = false;
      const [r, g, b, a] = channels(color);
      rgb = [r, g, b];
      area.color = `rgb(${r}, ${g}, ${b})`;
      hue.value = area.hue;
      opacity.value = Math.round((a / 255) * 100);
      input.invalid = false;
    } catch {
      swatch.nothing = true;
      input.invalid = true;
    }
  };
  swatch.addEventListener('change', () => {
    picker.hidden = !swatch.selected;
    swatch.setAttribute('aria-expanded', String(swatch.selected));
  });
  const close = () => {
    picker.hidden = true;
    swatch.selected = false;
    swatch.setAttribute('aria-expanded', 'false');
  };
  picker.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
    swatch.focus();
  });
  const choose = (event) => {
    if (event.currentTarget === hue) area.hue = hue.value;
    if (event.currentTarget !== opacity) rgb = [...channels(area.color)].slice(0, 3);
    const [r, g, b] = rgb;
    const alpha = opacity.value / 100;
    input.value = alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
    input.invalid = false;
    swatch.color = input.value;
    swatch.nothing = false;
    hue.value = area.hue;
  };
  [area, hue, opacity].forEach((control) => {
    control.addEventListener('input', choose);
    control.addEventListener('change', choose);
  });
  input.addEventListener('input', sync);
  sync();
  return () => { sync(); close(); };
}

function styleSlider(parent, name, definition, resetValue) {
  const wrapper = document.createElement('div');
  wrapper.className = 'video-field video-slider-field';
  const slider = document.createElement('sp-slider');
  slider.dataset.style = name;
  slider.variant = 'filled';
  const reset = document.createElement('sp-button');
  reset.type = 'button';
  reset.variant = 'secondary';
  reset.treatment = 'outline';
  reset.size = 's';
  reset.textContent = 'Reset';
  reset.dataset.resetStyle = name;
  reset.setAttribute('aria-label', `Reset ${definition.label.toLowerCase()} to inherited value`);
  const ratio = definition.type === 'ratio';
  const radius = definition.type === 'radius';
  const proportions = document.createElement('span');
  const ratioLabel = (value) => {
    const quarters = value * 4;
    if (!Number.isInteger(quarters)) return `${Number(value.toPrecision(3))}:1`;
    let divisor = 1;
    if (quarters % 2 === 0) divisor = 2;
    if (quarters % 4 === 0) divisor = 4;
    return `${quarters / divisor}:${4 / divisor}`;
  };
  if (ratio) {
    proportions.className = 'video-shape-ratio';
    slider.labelVisibility = 'text';
    slider.getAriaHandleText = (value) => ratioLabel(value).replace(':', ' to ');
  }
  wrapper.append(slider);
  if (ratio) {
    const endpoints = document.createElement('div');
    endpoints.className = 'video-shape-endpoints';
    endpoints.setAttribute('aria-hidden', 'true');
    const [tall, wide] = ['Tall (1:4)', 'Wide (4:1)'].map((label) => {
      const endpoint = document.createElement('span');
      endpoint.textContent = label;
      return endpoint;
    });
    endpoints.append(tall, proportions, wide);
    wrapper.append(endpoints);
  }
  wrapper.append(reset);
  parent.append(wrapper);
  let stored = '';
  let unit = 'em';
  const updateReadout = (value = slider.value) => {
    if (!ratio) return;
    proportions.textContent = ratioLabel(value);
  };
  const control = {
    name,
    get value() { return stored; },
    set value(value) {
      stored = value;
      const resolved = value || definition.placeholder;
      let numeric;
      let range;
      if (ratio) {
        const [width, height = 1] = resolved.split('/').map(Number);
        numeric = width / height;
        range = [0.25, 4, 0.25];
        slider.label = 'Play-button shape';
      } else {
        const match = resolved.match(/^(\d+(?:\.\d+)?|\.\d+)(px|em|rem|%)?$/);
        numeric = Number(match[1]);
        unit = match[2] || 'em';
        range = {
          em: [radius ? 0 : 0.5, 3, 0.05],
          rem: [radius ? 0 : 0.5, 3, 0.05],
          px: [radius ? 0 : 8, 48, 1],
          '%': radius ? [0, 100, 1] : [50, 300, 5],
        }[unit];
        slider.label = `${definition.label} (${unit})`;
      }
      const [min, max, step] = range;
      slider.min = ratio ? min : Math.min(min, numeric);
      slider.max = ratio ? max : Math.max(max, numeric);
      slider.step = step;
      slider.value = numeric;
      reset.disabled = !stored;
      updateReadout();
    },
  };
  const updateValue = (event) => {
    const range = event.composedPath().find(
      (element) => element.localName === 'input' && element.type === 'range',
    );
    const current = range ? Number(range.value) : slider.value;
    const stepped = Math.round(current / slider.step) * slider.step;
    const value = ratio
      ? Math.min(slider.max, Math.max(slider.min, stepped))
      : Number(current.toFixed(2)) || current;
    stored = ratio ? `${value}/1` : `${value}${unit}`;
    reset.disabled = false;
    updateReadout(value);
  };
  slider.addEventListener('input', updateValue);
  slider.addEventListener('change', updateValue);
  reset.addEventListener('click', () => {
    control.value = resetValue();
    slider.focus();
  });
  control.value = '';
  return control;
}

export default function mountVideoConfigurator(root, {
  onClose = () => {}, onChange = () => {}, fetchPreset = fetch,
} = {}) {
  const container = root.querySelector('#video-configurator');
  if (!container) return null;
  let authored = validateVideoConfig();
  let baseline = videoDefaults;
  let initial = resolveVideoSettings(authored);
  let ready = true;
  let request;
  let sourceHref;
  let listRequest;
  let listOrigin;
  let presetNames = [];
  const resetStyles = new Set();
  const presetField = document.createElement('div');
  presetField.className = 'video-preset-settings';
  const presetPicker = selectField(presetField, 'viewerPreset', 'Viewer preset', [], ':base');
  presetPicker.size = 'l';
  const listStatus = document.createElement('sp-help-text');
  listStatus.className = 'video-preset-list-status';
  listStatus.setAttribute('role', 'status');
  const retryList = document.createElement('sp-button');
  retryList.textContent = 'Retry preset list';
  retryList.type = 'button';
  retryList.variant = 'secondary';
  retryList.size = 's';
  retryList.hidden = true;
  retryList.dataset.action = 'retry-video-preset-list';
  presetField.append(listStatus, retryList);
  const renderPresets = () => {
    const names = [...new Set([authored.preset, ...presetNames].filter(Boolean))];
    const items = [[':base', 'No preset (block defaults)'], ...names.map((name) => [name, name])];
    presetPicker.replaceChildren(...items.map(([value, label]) => {
      const item = document.createElement('sp-menu-item');
      item.value = value;
      item.textContent = label;
      return item;
    }));
    presetPicker.value = authored.preset || ':base';
  };
  const loadPresets = () => {
    if (!sourceHref) return;
    const { origin } = videoDeliveryUrl(sourceHref);
    if (origin !== listOrigin) presetNames = [];
    listOrigin = origin;
    listRequest?.abort();
    const current = new AbortController();
    listRequest = current;
    renderPresets();
    listStatus.textContent = 'Loading presets...';
    retryList.hidden = true;
    loadVideoPresets(sourceHref, { fetchPreset, signal: current.signal }).then((names) => {
      if (listRequest !== current) return;
      presetNames = names;
      renderPresets();
      listStatus.textContent = names.length ? '' : 'No presets found.';
    }).catch(() => {
      if (listRequest !== current || current.signal.aborted) return;
      listStatus.textContent = 'Could not load the preset list. You can still edit this video.';
      retryList.hidden = false;
    });
  };
  const hint = document.createElement('sp-help-text');
  const retry = document.createElement('sp-button');
  retry.textContent = 'Retry loading preset';
  retry.type = 'button';
  retry.variant = 'secondary';
  retry.hidden = true;
  retry.dataset.action = 'retry-video-preset';
  const form = document.createElement('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  container.append(settingsHeader('Video viewer', onClose), presetField, hint, retry, form);
  const resetAll = document.createElement('sp-button');
  resetAll.type = 'button';
  resetAll.variant = 'secondary';
  resetAll.treatment = 'outline';
  resetAll.dataset.action = 'reset-video-overrides';
  const tabs = document.createElement('sp-tabs');
  tabs.selected = 'appearance';
  tabs.label = 'Video viewer settings';
  tabs.auto = true;
  const panels = Object.fromEntries(['appearance', 'behavior'].map((value) => {
    const tab = document.createElement('sp-tab');
    tab.value = value;
    tab.label = value === 'appearance' ? 'Appearance' : 'Behavior';
    const panel = document.createElement('sp-tab-panel');
    panel.value = value;
    tabs.append(tab, panel);
    return [value, panel];
  }));
  form.append(resetAll, tabs);
  const options = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Playback and layout';
  options.append(legend);
  panels.behavior.append(options);
  const smartCrop = field(options, 'mode', 'Smart crop', 'checkbox', videoDefaults.mode === 'smartcrop');
  const labels = {
    autoplay: 'Autoplay',
    controls: 'Show controls',
    loop: 'Loop',
    muted: 'Start muted',
    responsive: 'Responsive controls',
    fill: 'Fill the player container',
    fluid: 'Fluid player height',
  };
  Object.entries(labels).forEach(([name, label]) => {
    field(options, name, label, 'checkbox', videoDefaults[name]);
  });
  const styles = document.createElement('fieldset');
  const stylesLegend = document.createElement('legend');
  stylesLegend.textContent = 'Viewer appearance';
  const stylesHint = document.createElement('sp-help-text');
  stylesHint.textContent = 'Choose colors and adjust sizes, corner rounding, and shape. Reset sliders or clear color fields to inherit the preset or block defaults.';
  styles.append(stylesLegend, stylesHint);
  panels.appearance.append(styles);
  const stylePreviews = [];
  const styleInputs = Object.entries(videoStyleFields).map(([name, definition]) => {
    if (['length', 'radius', 'ratio'].includes(definition.type)) {
      return styleSlider(styles, name, definition, () => {
        resetStyles.add(name);
        return baseline.styles[name] || '';
      });
    }
    const input = field(styles, name, definition.label);
    input.placeholder = definition.placeholder;
    input.maxlength = 100;
    if (definition.type === 'color') stylePreviews.push(colorPicker(input, definition));
    input.addEventListener('change', () => {
      if (input.value.trim()) return;
      resetStyles.add(name);
      input.value = baseline.styles[name] || '';
      stylePreviews.forEach((sync) => sync());
    });
    return input;
  });
  const transition = document.createElement('fieldset');
  const transitionLegend = document.createElement('legend');
  transitionLegend.textContent = 'Control-bar transition';
  transition.append(transitionLegend);
  panels.behavior.append(transition);
  selectField(transition, 'effect', 'Effect', ['fade', 'slide', 'cut', 'none'], 'fade');
  const delay = field(transition, 'delay', 'Hide after seconds (-1 keeps controls visible)', 'number', '2');
  delay.min = -1;
  const duration = field(transition, 'duration', 'Animation duration in seconds', 'number', '0.5');
  duration.min = 0;
  const captions = document.createElement('fieldset');
  const captionsLegend = document.createElement('legend');
  captionsLegend.textContent = 'Captions and subtitles';
  captions.append(captionsLegend);
  panels.behavior.append(captions);
  field(captions, 'captionsLang', 'Initial caption language (optional)');
  const tracks = document.createElement('div');
  const add = document.createElement('sp-button');
  add.type = 'button';
  add.variant = 'secondary';
  add.dataset.action = 'add-caption';
  add.textContent = 'Add caption track';
  captions.append(tracks, add);
  const addTrack = (track = {}) => {
    const row = document.createElement('fieldset');
    const trackLegend = document.createElement('legend');
    trackLegend.textContent = 'Caption track';
    row.append(trackLegend);
    field(row, 'src', 'WebVTT URL', 'url', track.src || '').required = true;
    field(row, 'label', 'Label', 'text', track.label || '');
    field(row, 'language', 'Language code', 'text', track.language || '').required = true;
    selectField(row, 'kind', 'Kind', ['subtitles', 'captions'], track.kind || 'subtitles');
    field(row, 'default', 'Default track', 'checkbox', track.default === true);
    const remove = document.createElement('sp-button');
    remove.type = 'button';
    remove.variant = 'negative';
    remove.treatment = 'outline';
    remove.dataset.action = 'remove-caption';
    remove.textContent = 'Remove track';
    remove.addEventListener('click', () => row.remove());
    row.append(remove);
    tracks.append(row);
  };
  add.addEventListener('click', () => addTrack());
  const control = (name) => form.querySelector(`[name="${name}"]`);
  const render = () => {
    const config = resolveVideoSettings(authored, baseline);
    initial = config;
    tabs.selected = 'appearance';
    Object.keys(labels).forEach((key) => { control(key).checked = config[key]; });
    smartCrop.checked = config.mode === 'smartcrop';
    styleInputs.forEach((input) => { input.value = config.styles[input.name] || ''; });
    stylePreviews.forEach((sync) => sync());
    const [effect, hideDelay, animationDuration] = config.transition.split(',');
    control('effect').value = effect;
    delay.value = Number(hideDelay);
    duration.value = Number(animationDuration);
    control('captionsLang').value = config.captionsLang;
    tracks.replaceChildren();
    config.captions.forEach(addTrack);
    resetAll.textContent = authored.preset ? 'Reset to preset' : 'Reset to block defaults';
    renderPresets();
    hint.textContent = 'Changes apply to this video only. Choosing another preset resets them.';
    hint.setAttribute('role', 'status');
    retry.hidden = true;
    form.hidden = false;
    ready = true;
  };
  resetAll.addEventListener('click', () => {
    authored = { preset: authored.preset, overrides: {} };
    resetStyles.clear();
    render();
  });
  const editor = {
    get ready() { return ready; },
    show(visible) { container.hidden = !visible; },
    clear() {
      request?.abort();
      request = undefined;
      listRequest?.abort();
      listRequest = undefined;
      ready = false;
    },
    load(href, value) {
      editor.clear();
      authored = validateVideoConfig(value);
      resetStyles.clear();
      sourceHref = href ? videoDeliveryUrl(href).href : undefined;
      loadPresets();
      if (!authored.preset) {
        if (href) videoViewerParams(href, authored);
        baseline = videoDefaults;
        render();
        onChange();
        return Promise.resolve();
      }
      sourceHref = videoDeliveryUrl(href).href;
      videoViewerParams(sourceHref, authored);
      const current = new AbortController();
      request = current;
      renderPresets();
      hint.textContent = 'Loading preset settings...';
      hint.setAttribute('role', 'status');
      retry.hidden = true;
      form.hidden = true;
      onChange();
      return loadVideoPreset(sourceHref, authored.preset, {
        fetchPreset, signal: current.signal, loadStyles: true,
      }).then((settings) => {
        if (request !== current) return;
        baseline = settings;
        render();
        onChange();
      }).catch(() => {
        if (request !== current || current.signal.aborted) return;
        hint.textContent = 'Could not load this preset. Try again or choose another. Nothing was saved.';
        hint.setAttribute('role', 'alert');
        retry.hidden = false;
        onChange();
      });
    },
    read() {
      if (!ready) throw new Error('Wait for the video preset and its appearance to load before saving.');
      const missing = [...form.querySelectorAll('sp-textfield')].find(
        (input) => input.required && !input.value.trim(),
      );
      if (missing) {
        missing.invalid = true;
        tabs.selected = 'behavior';
        tabs.updateComplete.then(() => missing.focus());
        throw new Error(`Complete ${missing.label.toLowerCase()} before saving.`);
      }
      const config = Object.fromEntries(Object.keys(labels).map(
        (key) => [key, control(key).checked],
      ));
      config.mode = smartCrop.checked ? 'smartcrop' : '';
      config.transition = `${control('effect').value},${delay.value},${duration.value}`;
      config.styles = Object.fromEntries(styleInputs.filter((input) => input.value.trim()).map(
        (input) => [input.name, input.value.trim()],
      ));
      config.captionsLang = control('captionsLang').value.trim();
      config.captions = [...tracks.children].map((row) => Object.fromEntries(
        [...row.querySelectorAll('[name]')].map((input) => [
          input.getAttribute('name'), input.localName === 'sp-switch' ? input.checked : input.value.trim(),
        ]),
      ));
      try {
        validateVideoSettings({ styles: config.styles });
      } catch (error) {
        tabs.selected = 'appearance';
        throw error;
      }
      try {
        const values = validateVideoSettings(config);
        const overrides = Object.fromEntries(Object.keys(videoDefaults).filter((key) => key !== 'styles'
          && (JSON.stringify(values[key]) !== JSON.stringify(baseline[key])
            || (Object.hasOwn(authored.overrides, key)
              && JSON.stringify(values[key]) === JSON.stringify(initial[key]))))
          .map((key) => [key, values[key]]));
        const styleOverrides = Object.fromEntries(Object.entries(values.styles)
          .filter(([name, value]) => value !== baseline.styles[name]
            || (!resetStyles.has(name) && Object.hasOwn(authored.overrides.styles || {}, name)
              && value === initial.styles[name])));
        if (Object.keys(styleOverrides).length) overrides.styles = styleOverrides;
        return validateVideoConfig({ preset: authored.preset, overrides });
      } catch (error) {
        tabs.selected = 'behavior';
        throw error;
      }
    },
  };
  presetPicker.addEventListener('change', () => {
    const preset = presetPicker.value === ':base' ? null : presetPicker.value;
    if (preset === authored.preset) return;
    const url = videoDeliveryUrl(sourceHref);
    url.search = '';
    editor.load(url.href, { preset, overrides: {} });
  });
  retryList.addEventListener('click', loadPresets);
  retry.addEventListener('click', () => editor.load(sourceHref, authored));
  render();
  return editor;
}
