export const imageAdjustments = {
  brightness: {
    label: 'Brightness', min: -100, max: 100, default: 0,
  },
  contrast: {
    label: 'Contrast', min: -100, max: 100, default: 0,
  },
  saturation: {
    label: 'Saturation', min: -100, max: 100, default: 0,
  },
  blur: {
    label: 'Blur (px)', min: 0, max: 100, default: 0,
  },
  opacity: {
    label: 'Opacity (%)', min: 0, max: 100, default: 100,
  },
};

export function validateImageConfig(value) {
  const keys = [...Object.keys(imageAdjustments), 'rotate', 'flip', 'fit', 'containerFit', 'tint'];
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !keys.includes(key))) {
    throw new Error('Image Config must contain only supported image settings.');
  }
  const result = {};
  Object.entries(value).forEach(([key, setting]) => {
    const field = imageAdjustments[key];
    if (field) {
      if (!Number.isInteger(setting) || setting < field.min || setting > field.max) {
        throw new Error(`${field.label} must be a whole number from ${field.min} to ${field.max}.`);
      }
      if (setting !== field.default) result[key] = setting;
    } else {
      const choices = {
        rotate: [0, 90, 180, 270],
        flip: ['none', 'h', 'v', 'hv'],
        fit: ['natural', 'crop', 'contain'],
        containerFit: ['contain', 'cover'],
      };
      if (key === 'tint') {
        if (typeof setting !== 'string' || !/^#[0-9a-f]{6}$/i.test(setting)) {
          throw new Error('Image tint must be a six-digit hexadecimal color.');
        }
        result.tint = setting.toLowerCase();
      } else {
        if (!choices[key].includes(setting)) throw new Error(`Unsupported image ${key}.`);
        // Accept retired container fitting without applying or resaving it.
        if (key === 'containerFit') return;
        if (setting !== choices[key][0]) result[key] = setting;
      }
    }
  });
  return result;
}

export function readImageConfig(block) {
  const rows = [...block.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'image config');
  if (rows.length > 1) throw new Error('DM Image has duplicate Image Config rows.');
  if (!rows.length) return null;
  const config = validateImageConfig(JSON.parse(rows[0].lastElementChild.textContent));
  rows[0].remove();
  return config;
}

export function imageConfigFromUrl(href) {
  const params = new URL(href).searchParams;
  const value = {};
  ['brightness', 'contrast', 'saturation', 'blur', 'rotate'].forEach((key) => {
    if (params.has(key)) value[key] = Number(params.get(key));
  });
  if (params.has('transparency')) value.opacity = 100 - Number(params.get('transparency'));
  if (params.has('flip')) value.flip = params.get('flip');
  if (params.has('fit')) value.fit = params.get('fit') === 'constrain' ? 'natural' : params.get('fit');
  if (params.has('colorize')) {
    const match = params.get('colorize').match(/^([0-9a-f]{6}),autobrightness,50$/i);
    if (!match) throw new Error('This rendition uses a custom color treatment. Choose an untreated rendition before editing.');
    value.tint = `#${match[1]}`;
  }
  return validateImageConfig(value);
}

export function imageHasPreset(href) {
  const params = new URL(href).searchParams;
  return params.has('preset') || [...params.keys()].some((key) => /^\$.+\$$/.test(key));
}

export function imageRenditionUrl(href, width, crop, value, ratio) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('An HTTPS image delivery URL without credentials is required.');
  }
  const scene7 = /^\/is\/image\/.+/.test(url.pathname);
  const config = value === null || value === undefined ? null : validateImageConfig(value);
  if (config && (scene7 || !/^\/adobe\/assets\/[^/]+\/as\/[^/]+$/.test(url.pathname))) {
    throw new Error('Image configuration requires OpenAPI image delivery.');
  }
  const preset = imageHasPreset(href);
  if (preset && config && Object.keys(config).length) {
    throw new Error('Choose a rendition without an image preset before applying custom image settings.');
  }
  const managed = config && !preset
    ? ['brightness', 'contrast', 'saturation', 'blur', 'rotate', 'flip', 'fit', 'height', 'colorize', 'transparency'] : [];
  const widthKey = scene7 ? 'wid' : 'width';
  const params = (url.search ? url.search.slice(1).split('&') : []).filter((part) => {
    const key = new URLSearchParams(part).keys().next().value;
    return key !== widthKey && !managed.includes(key) && (!crop || preset || scene7
      || (key !== 'smartcrop' && (!crop.crop || key !== 'crop')));
  });
  if (crop && !preset) {
    if (scene7) url.pathname = `${url.pathname.replace(/:[^/]*$/, '')}:${encodeURIComponent(crop.name)}`;
    else if (crop.crop) {
      const {
        x, y, width: cropWidth, height,
      } = crop.crop;
      params.push(`crop=${x},${y},${cropWidth},${height}`);
    } else params.push(`smartcrop=${encodeURIComponent(crop.name)}`);
  }
  let pixelWidth = scene7 ? undefined : crop?.crop?.width;
  if ([90, 270].includes(config?.rotate)) pixelWidth = crop?.crop?.height;
  const limit = pixelWidth ? Math.min(crop.width, pixelWidth) : crop?.width;
  const outputWidth = crop && !preset ? Math.max(1, Math.floor(Math.min(width, limit))) : width;
  params.push(`${widthKey}=${outputWidth}`);
  if (config && !preset) {
    Object.entries(config).forEach(([key, setting]) => {
      if (key === 'fit') return;
      if (key === 'opacity') params.push(`transparency=${100 - setting}`);
      else if (key === 'tint') params.push(`colorize=${setting.slice(1)},autobrightness,50`);
      else params.push(`${key}=${setting}`);
    });
    if (config.fit && ratio) {
      params.push(`fit=${config.fit}`, `height=${Math.max(1, Math.round(outputWidth / ratio))}`);
    }
  }
  url.search = params.join('&');
  return url.href;
}
