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
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.name = name;
  input.type = type;
  if (type === 'checkbox') input.checked = value;
  else input.value = value;
  label.append(document.createTextNode(title), input);
  parent.append(label);
  return input;
}

function selectField(parent, name, title, options, value) {
  const label = document.createElement('label');
  const select = document.createElement('select');
  select.name = name;
  options.forEach((text) => {
    const option = document.createElement('option');
    option.value = text;
    option.textContent = text;
    select.append(option);
  });
  select.value = value;
  label.append(document.createTextNode(title), select);
  parent.append(label);
  return select;
}

export default function mountVideoConfigurator(root) {
  const container = root.querySelector('#video-configurator');
  if (!container) return null;
  const title = document.createElement('h2');
  title.textContent = 'Video viewer';
  const hint = document.createElement('p');
  hint.textContent = 'Configure this video, then click Select. Autoplay with sound may be blocked by the browser.';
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
  const stylesHint = document.createElement('p');
  stylesHint.textContent = 'Leave blank for viewer defaults. Colors accept hex, names, rgb(), or hsl(). Sizes accept px, em, rem, or %. Aspect ratio uses width/height.';
  styles.append(stylesLegend, stylesHint);
  form.append(styles);
  const styleInputs = Object.entries(videoStyleFields).map(([name, definition]) => {
    const input = field(styles, name, definition.label);
    input.placeholder = definition.placeholder;
    input.maxLength = 100;
    return input;
  });
  const transition = document.createElement('fieldset');
  const transitionLegend = document.createElement('legend');
  transitionLegend.textContent = 'Control-bar transition';
  transition.append(transitionLegend);
  form.append(transition);
  selectField(transition, 'effect', 'Effect', ['fade', 'slide', 'cut', 'none'], 'fade');
  const delay = field(transition, 'delay', 'Hide after seconds (-1 keeps controls visible)', 'number', '2');
  delay.min = '-1';
  delay.step = 'any';
  const duration = field(transition, 'duration', 'Animation duration in seconds', 'number', '0.5');
  duration.min = '0';
  duration.step = 'any';
  const captions = document.createElement('fieldset');
  const captionsLegend = document.createElement('legend');
  captionsLegend.textContent = 'Captions and subtitles';
  captions.append(captionsLegend);
  form.append(captions);
  field(captions, 'captionsLang', 'Initial caption language (optional)');
  const tracks = document.createElement('div');
  const add = document.createElement('button');
  add.type = 'button';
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
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove track';
    remove.addEventListener('click', () => row.remove());
    row.append(remove);
    tracks.append(row);
  };
  add.addEventListener('click', () => addTrack());
  return {
    show(visible) { container.hidden = !visible; },
    reset(value = {}) {
      const config = validateVideoConfig(value);
      Object.keys(labels).forEach((key) => { form.elements[key].checked = config[key]; });
      styleInputs.forEach((input) => { input.value = config.styles[input.name] || ''; });
      [form.elements.effect.value, delay.value, duration.value] = config.transition.split(',');
      form.elements.captionsLang.value = config.captionsLang;
      tracks.replaceChildren();
      config.captions.forEach(addTrack);
    },
    read() {
      if (!form.reportValidity()) throw new Error('Complete the video configuration fields before selecting.');
      const config = Object.fromEntries(Object.keys(labels).map(
        (key) => [key, form.elements[key].checked],
      ));
      config.transition = `${form.elements.effect.value},${delay.value},${duration.value}`;
      config.styles = Object.fromEntries(styleInputs.filter((input) => input.value.trim()).map(
        (input) => [input.name, input.value.trim()],
      ));
      config.captionsLang = form.elements.captionsLang.value.trim();
      config.captions = [...tracks.children].map((row) => Object.fromEntries(
        [...row.querySelectorAll('input, select')].map((input) => [
          input.name, input.type === 'checkbox' ? input.checked : input.value.trim(),
        ]),
      ));
      return validateVideoConfig(config);
    },
  };
}
