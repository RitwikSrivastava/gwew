export function videoPresetName(value) {
  if (typeof value !== 'string' || value.length > 200
    || !/^[.\w-]+$/.test(value) || ['.', '..'].includes(value)) {
    throw new Error('The video viewer preset needs a valid preset name.');
  }
  return value;
}

export function validateViewerPreset(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !['name', 'settings'].includes(key))) {
    throw new Error('The video viewer preset needs a name and saved settings.');
  }
  const name = videoPresetName(value.name);
  const { settings } = value;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)
    || Object.keys(settings).some((key) => !['modifiers', 'description', 'style'].includes(key))
    || (settings.description != null && typeof settings.description !== 'string')
    || (settings.style !== undefined && typeof settings.style !== 'string')
    || (settings.modifiers !== undefined && (!Array.isArray(settings.modifiers)
      || settings.modifiers.some((modifier) => !modifier || typeof modifier !== 'object'
        || Object.keys(modifier).some((key) => !['key', 'value'].includes(key))
        || typeof modifier.key !== 'string' || !modifier.key
        || typeof modifier.value !== 'string')))) {
    throw new Error('The video viewer preset returned invalid settings.');
  }
  return {
    name,
    settings: {
      ...settings,
      ...(settings.modifiers === undefined ? {} : {
        modifiers: settings.modifiers.map(({ key, value: item }) => ({ key, value: item })),
      }),
    },
  };
}

export function viewerPresetOptions(preset) {
  const { settings } = validateViewerPreset(preset);
  const options = Object.fromEntries((settings.modifiers || []).map(({ key, value }) => {
    const name = key.toLowerCase();
    if (['autoplay', 'controls', 'loop', 'muted', 'responsive', 'fill', 'fluid', 'isletterboxed'].includes(name)) {
      if (!['0', '1', 'true', 'false'].includes(value)) {
        throw new Error(`Viewer preset ${key} must be 0, 1, true, or false.`);
      }
      return [name, value === '1' || value === 'true'];
    }
    if (name === 'playbackrates') {
      const rates = value.split(',').map((rate) => Number(rate.trim()));
      if (!rates.length || rates.some((rate) => !Number.isFinite(rate) || rate <= 0)) {
        throw new Error('Viewer preset playback rates must be positive numbers.');
      }
      return [name, rates];
    }
    if (['initialbitrate', 'progressivebitrate'].includes(name)) {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        throw new Error(`Viewer preset ${key} must be a non-negative integer.`);
      }
      return [name, Number(value)];
    }
    if (name === 'playback' || name === 'playbacktype') {
      if (!['auto', 'hls', 'hls-advanced', 'dash', 'progressive'].includes(value)) {
        throw new Error(`Unsupported viewer preset playback format: ${value}.`);
      }
      return ['playback', { type: value }];
    }
    if (name === 'themescopeid') {
      if (!/^[a-z_][\w-]*$/i.test(value)) throw new Error('Invalid viewer preset theme scope.');
      return [name, value];
    }
    if (name === 'transition') return [name, value.replace(/^\[|\]$/g, '')];
    if (name === 'mode') return [name, value.toLowerCase()];
    if (name === 'style') return ['customcss', value];
    throw new Error(`Unsupported video viewer preset option: ${key}. Choose another preset.`);
  }));
  if (settings.style !== undefined) options.customcss = settings.style;
  return options;
}

export function viewerPresetStylesheet(value, href) {
  const video = new URL(href);
  if (typeof value !== 'string' || (!value.startsWith('/') && !value.startsWith('https://'))) {
    throw new Error('Preset CSS must reference an Adobe delivery stylesheet.');
  }
  const url = new URL(value, video.origin);
  if (url.origin !== video.origin || url.username || url.password || url.search || url.hash
    || !/^\/adobe\/assets\/urn:aaid:aem:[a-z0-9-]+\/original\/as\/[^/]+\.css$/i.test(url.pathname)) {
    throw new Error('Preset CSS must be a credential-free CSS asset on the video delivery origin.');
  }
  return url.href;
}
