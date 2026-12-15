import {
  videoConfigFromPreset, videoDeliveryUrl, videoStyleFields, validateVideoSettings,
} from './video-config.js';
import { videoPresetName, viewerPresetOptions, viewerPresetStylesheet } from './video-presets.js';

export async function readDeliveryText(url, fetchPreset, signal, accept, headers = {}) {
  const response = await fetchPreset(url, {
    credentials: 'omit', redirect: 'error', signal, headers: { ...headers, Accept: accept },
  });
  if (!response.ok) throw new Error('The video preset or its stylesheet is unavailable.');
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (type !== accept) throw new Error('The video preset or stylesheet returned an unexpected format.');
  const limit = 256 * 1024;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    let done = false;
    while (!done) {
      // eslint-disable-next-line no-await-in-loop -- Enforce the limit before reading more data.
      const chunk = await reader.read();
      done = chunk.done;
      if (chunk.value) {
        bytes += chunk.value.byteLength;
        if (bytes > limit) throw new Error('The video preset or stylesheet is too large.');
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

export function videoPresetStyles(css, scope) {
  if (typeof scope !== 'string' || !/^[a-z_][\w-]*$/i.test(scope)) {
    throw new Error('A preset stylesheet needs a valid theme scope.');
  }
  // An unattached sheet parses declarations without loading or applying any CSS.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const styles = {};
  const priorities = {};
  [...sheet.cssRules].forEach((rule) => {
    if (rule.type !== CSSRule.STYLE_RULE
      || !rule.selectorText.split(',').some((selector) => selector.trim() === `.${scope} .video-js`)) return;
    Object.keys(videoStyleFields).forEach((name) => {
      const value = rule.style.getPropertyValue(name).trim();
      const important = rule.style.getPropertyPriority(name) === 'important';
      if (!value || (priorities[name] && !important)) return;
      styles[name] = value;
      priorities[name] = important;
    });
  });
  return validateVideoSettings({ styles }).styles;
}

export default async function loadVideoPreset(href, name, {
  fetchPreset = fetch, signal, loadStyles = false,
} = {}) {
  const video = videoDeliveryUrl(href);
  const presetName = videoPresetName(name);
  const requestSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
  const settings = JSON.parse(await readDeliveryText(
    `${video.origin}/adobe/assets/viewerPresets/${encodeURIComponent(presetName)}`,
    fetchPreset,
    requestSignal,
    'application/json',
  ));
  const preset = { name: presetName, settings };
  const config = videoConfigFromPreset(preset);
  const options = viewerPresetOptions(preset);
  if (options.customcss) {
    const stylesheet = viewerPresetStylesheet(options.customcss, video.href);
    if (loadStyles) {
      config.styles = videoPresetStyles(
        await readDeliveryText(stylesheet, fetchPreset, requestSignal, 'text/css'),
        options.themescopeid,
      );
    }
  }
  return config;
}
