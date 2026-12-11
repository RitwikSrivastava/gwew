export const videoDefaults = {
  autoplay: false,
  controls: true,
  loop: false,
  muted: false,
  isLetterBoxed: true,
  responsive: true,
  fill: true,
  fluid: false,
  transition: 'fade,2,0.5',
  captions: [],
  captionsLang: '',
};

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('Use an HTTPS URL without credentials or a fragment.');
  }
  return url;
}

export function videoDeliveryUrl(value) {
  const url = httpsUrl(value);
  if (url.port || url.search || !/^delivery-[a-z0-9-]+\.adobeaemcloud\.com$/i.test(url.hostname)
    || !/^\/adobe\/assets\/urn:aaid:aem:[a-z0-9-]+\/play$/i.test(url.pathname)) {
    throw new Error('DM Video requires an Adobe delivery URL ending in /urn:aaid:aem:<asset-id>/play.');
  }
  return url;
}

export function validateVideoConfig(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !Object.hasOwn(videoDefaults, key))) {
    throw new Error('Viewer Config must be an object containing supported video options only.');
  }
  const config = { ...videoDefaults, ...value };
  Object.entries(videoDefaults).forEach(([key, fallback]) => {
    if (typeof fallback === 'boolean' && typeof config[key] !== 'boolean') {
      throw new Error(`${key} must be true or false.`);
    }
  });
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

export function videoViewerParams(href, value) {
  const url = videoDeliveryUrl(href);
  const config = validateVideoConfig(value);
  const asset = new URL(url.href);
  asset.pathname = asset.pathname.replace(/\/play$/, '');
  asset.search = '';
  const params = Object.fromEntries(Object.entries(config).map(([key, item]) => [
    key.toLowerCase(), item,
  ]));
  delete params.captionslang;
  return {
    ...params,
    language: config.captionsLang || undefined,
    solution: 'polaris',
    posterimage: `${asset.href}/as/thumbnail.jpeg?preferwebp=true`,
    sources: { DASH: `${asset.href}/manifest.mpd`, HLS: `${asset.href}/manifest.m3u8` },
  };
}

export function readVideoConfig(block) {
  const rows = [...block.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'viewer config');
  if (rows.length > 1) throw new Error('DM Video has duplicate Viewer Config rows.');
  return validateVideoConfig(rows.length ? JSON.parse(rows[0].lastElementChild.textContent) : {});
}
