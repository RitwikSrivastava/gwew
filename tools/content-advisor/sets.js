import { readSetType, setViewerUrl } from '../../scripts/dm-sets.js';

export function selectedDmSet(snapshot) {
  const index = snapshot?.selection?.blockIndex;
  if (!Number.isSafeInteger(index) || index < 0 || typeof snapshot.html !== 'string') return null;
  const doc = new DOMParser().parseFromString(snapshot.html, 'text/html');
  const block = doc.querySelectorAll('[data-block-index]')[index];
  return block?.classList.contains('dm-set') ? block : null;
}

export function setBlockHtml(href, title, type, block) {
  const viewerHref = setViewerUrl(href, type);
  const clone = block ? block.cloneNode(true) : document.createElement('div');
  clone.classList.add('dm-set');
  const types = [...clone.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'set type');
  if (types.length > 1) throw new Error('DM Set has duplicate Set Type rows.');
  let setRow = [...clone.children].find((row) => !types.includes(row));
  if (!setRow) {
    setRow = document.createElement('div');
    setRow.append(document.createElement('div'), document.createElement('div'));
    setRow.firstElementChild.textContent = 'Set';
    clone.prepend(setRow);
  }
  const cells = [...setRow.children];
  if (cells.length !== 1 && (cells.length !== 2
    || cells[0].textContent.trim().toLowerCase() !== 'set')) {
    throw new Error('DM Set needs a single set cell or a labeled Set row.');
  }
  const link = document.createElement('a');
  link.href = viewerHref;
  link.title = title;
  link.textContent = viewerHref;
  cells[cells.length - 1].replaceChildren(link);
  const typeRow = types[0] || document.createElement('div');
  const label = document.createElement('div');
  label.textContent = 'Set Type';
  const value = document.createElement('div');
  value.textContent = type;
  typeRow.replaceChildren(label, value);
  if (!typeRow.parentElement) clone.append(typeRow);
  readSetType(clone);
  [clone, ...clone.querySelectorAll('*')].forEach((element) => {
    ['data-block-index', 'data-prose-index', 'data-image-index', 'data-image-version']
      .forEach((name) => element.removeAttribute(name));
  });
  return clone.outerHTML;
}
