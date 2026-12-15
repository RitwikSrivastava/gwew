import { videoPresetName, viewerPresetOptions } from './video-presets.js';

export const videoDefaults = {
  autoplay: false,
  controls: true,
  loop: false,
  muted: false,
  responsive: true,
  fill: true,
  fluid: false,
  mode: 'smartcrop',
  transition: 'fade,2,0.5',
  captions: [],
  captionsLang: '',
  styles: {},
};

export const videoStyleFields = {
  '--dm-control-bar-bg': { label: 'Control-bar background', type: 'color', placeholder: 'rgba(43, 51, 63, 0.7)' },
  '--dm-accent-color': { label: 'Accent color', type: 'color', placeholder: '#fff' },
  '--dm-icon-color': { label: 'Icon color', type: 'color', placeholder: '#fff' },
  '--dm-big-play-bg': { label: 'Play-button background', type: 'color', placeholder: 'rgba(43, 51, 63, 0.7)' },
  '--dm-progress-rail-bg': { label: 'Progress-rail background', type: 'color', placeholder: 'rgba(115, 133, 159, 0.5)' },
  '--dm-control-bar-scale': { label: 'Control-bar size', type: 'length', placeholder: '1em' },
  '--dm-border-color': { label: 'Play-button border color', type: 'color', placeholder: '#fff' },
  '--dm-big-play-border-radius': { label: 'Play-button corner radius', type: 'radius', placeholder: '0.4em' },
  '--dm-big-play-aspect-ratio': { label: 'Play-button aspect ratio', type: 'ratio', placeholder: '3/1.63332' },
  '--dm-big-play-scale': { label: 'Play-button size', type: 'length', placeholder: '1em' },
  '--a11y-slider-track-color': { label: 'Accessible slider-track color', type: 'color', placeholder: '#7e96ab' },
};

function validateVideoStyles(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Video styles must be an object containing supported CSS variables only.');
  }
  return Object.fromEntries(Object.entries(value).map(([name, item]) => {
    const definition = videoStyleFields[name];
    if (!Object.hasOwn(videoStyleFields, name) || typeof item !== 'string' || item.length > 100) {
      throw new Error('Use supported video CSS variables with short CSS values.');
    }
    const text = item.trim();
    let valid;
    if (definition.type === 'color') {
      valid = /^(?:#[a-f0-9]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([0-9.,%+\-/\s]+\))$/i.test(text)
        && CSS.supports('color', text);
    } else if (definition.type === 'ratio') {
      valid = /^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?$/.test(text)
        && text.split('/').every((part) => Number(part) > 0);
    } else {
      valid = /^(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%)$/.test(text)
        && (definition.type === 'radius' || parseFloat(text) > 0);
      if (text === '0' && definition.type === 'radius') valid = true;
    }
    if (!valid) throw new Error(`Invalid ${definition.label.toLowerCase()} value.`);
    return [name, text];
  }));
}

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('Use an HTTPS URL without credentials or a fragment.');
  }
  return url;
}

export function videoDeliveryUrl(value) {
  const url = httpsUrl(value);
  const query = [...url.searchParams];
  if (url.port || !/^delivery-[a-z0-9-]+\.adobeaemcloud\.com$/i.test(url.hostname)
    || (query.length && (query.length !== 1 || query[0][0] !== 'viewerPreset'))
    || !/^\/adobe\/assets\/urn:aaid:aem:[a-z0-9-]+\/play$/i.test(url.pathname)) {
    throw new Error('DM Video requires an Adobe delivery URL ending in /urn:aaid:aem:<asset-id>/play.');
  }
  if (query.length) videoPresetName(query[0][1]);
  return url;
}

export function validateVideoSettings(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !Object.hasOwn(videoDefaults, key))) {
    throw new Error('Video overrides must contain supported video options only.');
  }
  const config = { ...videoDefaults, ...value };
  config.styles = validateVideoStyles(config.styles);
  Object.entries(videoDefaults).forEach(([key, fallback]) => {
    if (typeof fallback === 'boolean' && typeof config[key] !== 'boolean') {
      throw new Error(`${key} must be true or false.`);
    }
  });
  if (!['smartcrop', ''].includes(config.mode)) {
    throw new Error('Video mode must be smartcrop or an empty string to disable smart crop.');
  }
  if (typeof config.transition !== 'string'
    || !/^(fade|slide|cut|none),-?\d+(?:\.\d+)?,\d+(?:\.\d+)?$/.test(config.transition)) {
    throw new Error('Transition must be effect,delay,duration (for example fade,2,0.5).');
  }
  const [, delay] = config.transition.split(',');
  if (Number(delay) < 0 && Number(delay) !== -1) {
    throw new Error('Control-bar delay must be -1 (always visible) or a non-negative number.');
  }
  if (!Array.isArray(config.captions) || config.captions.length > 20) {
    throw new Error('Captions must be a list of no more than 20 tracks.');
  }
  config.captions = config.captions.map((track) => {
    if (!track || typeof track !== 'object' || Array.isArray(track)
      || Object.keys(track).some((key) => !['src', 'label', 'language', 'kind', 'default'].includes(key))
      || typeof track.src !== 'string'
      || typeof track.label !== 'string'
      || typeof track.language !== 'string'
      || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(track.language)
      || !['subtitles', 'captions'].includes(track.kind)
      || typeof track.default !== 'boolean') {
      throw new Error('Each caption track needs an HTTPS URL, label, language code, kind, and default flag.');
    }
    return { ...track, src: httpsUrl(track.src).href };
  });
  if (config.captions.filter((track) => track.default).length > 1) {
    throw new Error('Choose at most one default caption track.');
  }
  if (typeof config.captionsLang !== 'string'
    || (config.captionsLang && !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(config.captionsLang))) {
    throw new Error('The initial caption language must be a language code, for example en or en-US.');
  }
  return config;
}

export function videoConfigFromPreset(preset) {
  const options = viewerPresetOptions(preset);
  return validateVideoSettings({
    // A named preset uses native viewer defaults, not Base's default-on Smart Crop.
    mode: '',
    ...Object.fromEntries(Object.keys(videoDefaults)
      .filter((key) => Object.hasOwn(options, key.toLowerCase()))
      .map((key) => [key, options[key.toLowerCase()]])),
  });
}

export function validateVideoConfig(value = { preset: null, overrides: {} }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !['preset', 'overrides'].includes(key))
    || (value.preset !== null && typeof value.preset !== 'string')) {
    throw new Error('Viewer Config must contain preset (a name or null) and overrides.');
  }
  const normalized = validateVideoSettings(value.overrides);
  if (!value.overrides || typeof value.overrides !== 'object' || Array.isArray(value.overrides)) {
    throw new Error('Video overrides must be an object.');
  }
  return {
    preset: value.preset === null ? null : videoPresetName(value.preset),
    overrides: Object.fromEntries(Object.keys(value.overrides)
      .map((key) => [key, normalized[key]])),
  };
}

export function resolveVideoSettings(value, baseline = videoDefaults) {
  const { overrides } = validateVideoConfig(value);
  return validateVideoSettings({
    ...baseline,
    ...overrides,
    styles: { ...baseline.styles, ...overrides.styles },
  });
}

export function videoViewerParams(href, value) {
  const url = videoDeliveryUrl(href);
  const config = validateVideoConfig(value);
  const reference = url.searchParams.get('viewerPreset');
  if (reference && reference !== config.preset) {
    throw new Error('The video link and saved Viewer Config select different presets. Reselect the preset in CCA.');
  }
  const settings = config.preset ? config.overrides : resolveVideoSettings(config);
  const asset = new URL(url.href);
  asset.pathname = asset.pathname.replace(/\/play$/, '');
  asset.search = '';
  const params = Object.fromEntries(Object.entries(settings).map(([key, item]) => [
    key.toLowerCase(), item,
  ]));
  delete params.captionslang;
  delete params.styles;
  return {
    ...(config.preset ? { config: config.preset } : {}),
    ...params,
    ...(Object.hasOwn(settings, 'captionsLang') ? { language: settings.captionsLang || '' } : {}),
    solution: 'polaris',
    ...(settings.mode === '' ? {
      posterimage: `${asset.href}/as/thumbnail.jpeg?preferwebp=true`,
    } : {}),
    sources: { DASH: `${asset.href}/manifest.mpd`, HLS: `${asset.href}/manifest.m3u8` },
  };
}

export function readVideoConfig(block) {
  const rows = [...block.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'viewer config');
  if (rows.length > 1) throw new Error('DM Video has duplicate Viewer Config rows.');
  return validateVideoConfig(rows.length
    ? JSON.parse(rows[0].lastElementChild.textContent) : undefined);
}
