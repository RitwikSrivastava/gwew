import './vendor/spectrum.min.js';
import {
  validateVideoConfig, videoDefaults, videoDeliveryUrl, videoStyleFields,
} from '../../scripts/video-config.js';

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
  cells[cells.length - 1].replaceChildren(videoLink(href, title));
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

function colorSwatch(input, definition) {
  const row = document.createElement('div');
  row.className = 'video-color-field';
  const swatch = document.createElement('sp-swatch');
  swatch.setAttribute('aria-hidden', 'true');
  swatch.inert = true;
  input.before(row);
  row.append(input, swatch);
  const sync = () => {
    const color = input.value.trim() || definition.placeholder;
    try {
      validateVideoConfig({ styles: { [input.name]: color } });
      swatch.color = color;
      swatch.nothing = false;
      input.invalid = false;
    } catch {
      swatch.nothing = true;
      input.invalid = true;
    }
  };
  input.addEventListener('input', sync);
  sync();
  return sync;
}

function sizeSlider(input, definition) {
  const slider = document.createElement('sp-slider');
  slider.dataset.style = input.name;
  slider.variant = 'filled';
  slider.labelVisibility = 'value';
  input.before(slider);
  let unit = 'em';
  const sync = () => {
    const match = (input.value.trim() || definition.placeholder)
      .match(/^(\d+(?:\.\d+)?|\.\d+)(px|em|rem|%)$/);
    slider.disabled = !match || Number(match[1]) <= 0;
    if (slider.disabled) return;
    const value = Number(match[1]);
    [, , unit] = match;
    const [min, max, step] = {
      em: [0.5, 3, 0.05], rem: [0.5, 3, 0.05], px: [8, 48, 1], '%': [50, 300, 5],
    }[unit];
    slider.min = Math.min(min, value);
    slider.max = Math.max(max, value);
    slider.step = step;
    slider.label = `${definition.label} (${unit})`;
    slider.value = value;
  };
  const updateValue = () => {
    input.value = `${Number(slider.value.toFixed(2))}${unit}`;
    input.invalid = false;
  };
  slider.addEventListener('input', updateValue);
  slider.addEventListener('change', updateValue);
  input.addEventListener('input', sync);
  sync();
  return sync;
}

export default function mountVideoConfigurator(root) {
  const container = root.querySelector('#video-configurator');
  if (!container) return null;
  const title = document.createElement('h2');
  title.textContent = 'Video viewer';
  const hint = document.createElement('sp-help-text');
  hint.textContent = 'Configure playback and appearance below. Autoplay with sound may be blocked by the browser.';
  const form = document.createElement('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  container.append(title, hint, form);
  const options = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Playback and layout';
  options.append(legend);
  form.append(options);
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
  stylesHint.textContent = 'Leave blank for viewer defaults. Colors accept hex, names, rgb(), or hsl(). Sizes accept px, em, rem, or %. Aspect ratio uses width/height.';
  styles.append(stylesLegend, stylesHint);
  form.append(styles);
  const stylePreviews = [];
  const styleInputs = Object.entries(videoStyleFields).map(([name, definition]) => {
    const input = field(styles, name, definition.label);
    input.placeholder = definition.placeholder;
    input.maxlength = 100;
    if (definition.type === 'color') stylePreviews.push(colorSwatch(input, definition));
    if (definition.type === 'length') stylePreviews.push(sizeSlider(input, definition));
    return input;
  });
  const transition = document.createElement('fieldset');
  const transitionLegend = document.createElement('legend');
  transitionLegend.textContent = 'Control-bar transition';
  transition.append(transitionLegend);
  form.append(transition);
  selectField(transition, 'effect', 'Effect', ['fade', 'slide', 'cut', 'none'], 'fade');
  const delay = field(transition, 'delay', 'Hide after seconds (-1 keeps controls visible)', 'number', '2');
  delay.min = -1;
  const duration = field(transition, 'duration', 'Animation duration in seconds', 'number', '0.5');
  duration.min = 0;
  const captions = document.createElement('fieldset');
  const captionsLegend = document.createElement('legend');
  captionsLegend.textContent = 'Captions and subtitles';
  captions.append(captionsLegend);
  form.append(captions);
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
  return {
    show(visible) { container.hidden = !visible; },
    reset(value = {}) {
      const config = validateVideoConfig(value);
      Object.keys(labels).forEach((key) => { control(key).checked = config[key]; });
      styleInputs.forEach((input) => { input.value = config.styles[input.name] || ''; });
      stylePreviews.forEach((sync) => sync());
      const [effect, hideDelay, animationDuration] = config.transition.split(',');
      control('effect').value = effect;
      delay.value = Number(hideDelay);
      duration.value = Number(animationDuration);
      control('captionsLang').value = config.captionsLang;
      tracks.replaceChildren();
      config.captions.forEach(addTrack);
    },
    read() {
      const missing = [...form.querySelectorAll('sp-textfield')].find(
        (input) => input.required && !input.value.trim(),
      );
      if (missing) {
        missing.invalid = true;
        missing.focus();
        throw new Error(`Complete ${missing.label.toLowerCase()} before saving.`);
      }
      const config = Object.fromEntries(Object.keys(labels).map(
        (key) => [key, control(key).checked],
      ));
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
      return validateVideoConfig(config);
    },
  };
}
