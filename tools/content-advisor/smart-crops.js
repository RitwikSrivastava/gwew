import { validateSmartCrops } from '../../scripts/smart-crops.js';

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

export function withCropMetadata(block, html, crops) {
  const clone = block.cloneNode(true);
  const metadataRows = [...clone.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'smart crops');
  if (metadataRows.length > 1) throw new Error('DM Image has duplicate Smart Crops rows.');
  const imageRow = [...clone.children].find((row) => !metadataRows.includes(row));
  const cells = [...(imageRow?.children || [])];
  let imageCell;
  if (cells.length === 1) [imageCell] = cells;
  else if (cells.length === 2 && cells[0].textContent.trim().toLowerCase() === 'image') {
    [, imageCell] = cells;
  }
  if (!imageCell) throw new Error('DM Image needs a single image cell or a labeled Image row.');
  imageCell.innerHTML = html;
  const row = metadataRows[0] || document.createElement('div');
  const label = document.createElement('div');
  label.textContent = 'Smart Crops';
  const value = document.createElement('div');
  const paragraph = document.createElement('p');
  paragraph.textContent = JSON.stringify(validateSmartCrops(crops));
  value.append(paragraph);
  row.replaceChildren(label, value);
  if (!row.parentElement) clone.append(row);
  [clone, ...clone.querySelectorAll('*')].forEach((element) => {
    ['data-block-index', 'data-prose-index', 'data-image-index'].forEach((name) => {
      element.removeAttribute(name);
    });
  });
  return clone.outerHTML;
}
