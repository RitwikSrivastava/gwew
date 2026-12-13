import { readSetType, setTypes, setViewerUrl } from '../../scripts/dm-sets.js';

export default function decorate(block) {
  const type = readSetType(block);
  const row = [...block.children].find((item) => item.children.length !== 2
    || item.firstElementChild.textContent.trim().toLowerCase() !== 'set type');
  const link = row?.querySelector('a[href]');
  if (!link) throw new Error('DM Set requires a Scene7 set delivery link.');
  const frame = document.createElement('iframe');
  frame.src = setViewerUrl(link.getAttribute('href'), type);
  frame.title = link.title?.trim() || `${setTypes[type].label} viewer`;
  frame.loading = 'lazy';
  frame.allow = 'fullscreen';
  frame.allowFullscreen = true;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
  frame.addEventListener('error', () => {
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'This set viewer could not be loaded. Check its delivery URL and Scene7 publication.';
    block.replaceChildren(message);
  }, { once: true });
  block.replaceChildren(frame);
}
