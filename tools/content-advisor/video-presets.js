import { videoDeliveryUrl } from '../../scripts/video-config.js';
import { videoPresetName } from '../../scripts/video-presets.js';
import { readDeliveryText } from '../../scripts/video-preset-loader.js';

export default async function loadVideoPresets(href, { fetchPreset = fetch, signal } = {}) {
  const { origin } = videoDeliveryUrl(href);
  // This tenant still uses the selector preview's shared discovery backend.
  const preview = origin === 'https://delivery-p66302-e574366.adobeaemcloud.com';
  const url = new URL('/adobe/assets/viewerPresets', preview
    ? 'https://no1010042v2xrgt.corp.adobe.com:8443' : origin);
  const headers = preview ? {
    'x-adobe-routing': 'tenant=cm-p66302-e574366,experiment=advancedvideocapabilities',
    'x-sky-dm-storage-container': 'sa06630205743660c4da4ead',
  } : {};
  const requestSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
  const names = new Set();
  const cursors = new Set();
  url.searchParams.set('limit', '50');
  for (let page = 0; page < 20; page += 1) {
    // eslint-disable-next-line no-await-in-loop -- Each cursor comes from the previous page.
    const text = await readDeliveryText(url.href, fetchPreset, requestSignal, 'application/json', headers);
    const result = JSON.parse(text);
    if (!Array.isArray(result?.items)) throw new Error('The viewer preset list is invalid.');
    result.items.forEach((item) => names.add(videoPresetName(item?.name)));
    if (result.cursor === undefined) return [...names].sort((a, b) => a.localeCompare(b));
    if (typeof result.cursor !== 'string' || !result.cursor || result.cursor.length > 2048
      || cursors.has(result.cursor)) {
      throw new Error('The viewer preset list returned an invalid cursor.');
    }
    cursors.add(result.cursor);
    url.searchParams.set('cursor', result.cursor);
  }
  throw new Error('The viewer preset list has too many pages.');
}
