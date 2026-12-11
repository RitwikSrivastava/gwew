import { validateCropRectangle, validateSmartCrops } from '../../scripts/smart-crops.js';
import { validateImageConfig } from '../../scripts/image-config.js';

export function cropAssetUrl(href) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash
    || !/^\/adobe\/assets\/urn:aaid:aem:[^/]+\/as\/[^/]+$/.test(url.pathname)) {
    throw new Error('Editing Smart Crops requires an HTTPS OpenAPI asset delivery URL.');
  }
  return url;
}

function metadataNumber(value) {
  return typeof value === 'number' || (typeof value === 'string' && value.trim())
    ? Number(value) : NaN;
}

export async function discoverCropRectangles(href, fetchMetadata = fetch) {
  const url = cropAssetUrl(href);
  url.pathname = `${url.pathname.slice(0, url.pathname.lastIndexOf('/as/'))}/metadata`;
  url.search = '';
  const response = await fetchMetadata(url.href, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Image crop metadata is unavailable. Saved crops have not changed.');
  const data = await response.json();
  const sourceWidth = metadataNumber(data.assetMetadata?.['tiff:ImageWidth']);
  const sourceHeight = metadataNumber(data.assetMetadata?.['tiff:ImageLength']);
  const entries = data.repositoryMetadata?.smartcrops ?? {};
  if (!Number.isSafeInteger(sourceWidth) || sourceWidth <= 0
    || !Number.isSafeInteger(sourceHeight) || sourceHeight <= 0
    || !entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error('Image crop metadata is invalid. Saved crops have not changed.');
  }
  const crops = validateSmartCrops(Object.entries(entries).map(([name, value]) => {
    const numbers = ['left', 'top', 'normalizedWidth', 'normalizedHeight']
      .map((key) => metadataNumber(value?.[key]));
    const [left, top, width, height] = numbers;
    if (numbers.some((number) => !Number.isFinite(number))
      || left < 0 || top < 0 || width <= 0 || height <= 0
      || left + width > 1 + Number.EPSILON || top + height > 1 + Number.EPSILON) {
      throw new Error('Delivered crop coordinates are invalid. Saved crops have not changed.');
    }
    const x = Math.round(left * sourceWidth);
    const y = Math.round(top * sourceHeight);
    return {
      name,
      width: metadataNumber(value.width),
      height: metadataNumber(value.height),
      crop: validateCropRectangle({
        x,
        y,
        width: Math.round(Math.min(1, left + width) * sourceWidth) - x,
        height: Math.round(Math.min(1, top + height) * sourceHeight) - y,
        sourceWidth,
        sourceHeight,
      }),
    };
  }));
  return { sourceWidth, sourceHeight, crops };
}

export async function discoverSmartCrops(href, fetchCrops = fetch) {
  const url = new URL(href);
  const match = url.pathname.match(/^(.*\/urn:aaid:aem:[^/]+)\/as\/[^/]+$/);
  if (url.protocol !== 'https:' || url.username || url.password || !match) {
    throw new Error('Saving Smart Crops requires an OpenAPI asset delivery URL.');
  }
  url.pathname = `${match[1]}/smartCrops`;
  url.search = '';
  url.hash = '';
  const response = await fetchCrops(url.href, {
    credentials: 'omit', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Smart Crop discovery failed (${response.status}). Nothing was inserted.`);
  const data = await response.json();
  if (!Array.isArray(data.items)) throw new Error('Smart Crop discovery returned an invalid crop list.');
  return validateSmartCrops(data.items.map((item) => ({
    name: item.name,
    width: item.dimensions?.width,
    height: item.dimensions?.height,
    aspectRatio: item.aspectRatio,
  })));
}

export function selectedDmImage(snapshot) {
  const index = snapshot?.selection?.blockIndex;
  if (!Number.isSafeInteger(index) || index < 0 || typeof snapshot.html !== 'string') return null;
  const doc = new DOMParser().parseFromString(snapshot.html, 'text/html');
  // EW selects by block ordinal; data-block-index holds a ProseMirror position.
  const block = doc.querySelectorAll('[data-block-index]')[index];
  return block?.classList.contains('dm-image') ? block : null;
}

export function withCropMetadata(block, html, crops, config) {
  const clone = block.cloneNode(true);
  const metadataRows = [...clone.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'smart crops');
  if (metadataRows.length > 1) throw new Error('DM Image has duplicate Smart Crops rows.');
  const configRows = [...clone.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'image config');
  if (configRows.length > 1) throw new Error('DM Image has duplicate Image Config rows.');
  const imageRow = [...clone.children].find((row) => !metadataRows.includes(row)
    && !configRows.includes(row));
  const cells = [...(imageRow?.children || [])];
  let imageCell;
  if (cells.length === 1) [imageCell] = cells;
  else if (cells.length === 2 && cells[0].textContent.trim().toLowerCase() === 'image') {
    [, imageCell] = cells;
  }
  if (!imageCell) throw new Error('DM Image needs a single image cell or a labeled Image row.');
  if (html !== null) imageCell.innerHTML = html;
  const row = metadataRows[0] || document.createElement('div');
  const label = document.createElement('div');
  label.textContent = 'Smart Crops';
  const value = document.createElement('div');
  const paragraph = document.createElement('p');
  paragraph.textContent = JSON.stringify(validateSmartCrops(crops));
  value.append(paragraph);
  row.replaceChildren(label, value);
  if (!row.parentElement) clone.append(row);
  if (config === null) configRows[0]?.remove();
  else if (config !== undefined) {
    const configRow = configRows[0] || document.createElement('div');
    const configLabel = document.createElement('div');
    configLabel.textContent = 'Image Config';
    const configValue = document.createElement('div');
    configValue.textContent = JSON.stringify(validateImageConfig(config));
    configRow.replaceChildren(configLabel, configValue);
    if (!configRow.parentElement) clone.append(configRow);
  }
  [clone, ...clone.querySelectorAll('*')].forEach((element) => {
    ['data-block-index', 'data-prose-index', 'data-image-index'].forEach((name) => {
      element.removeAttribute(name);
    });
  });
  return clone.outerHTML;
}
