import {
  readSetType, setTypes, setViewerConfig, setViewerUrl,
} from '../../scripts/dm-sets.js';

const viewerLoaders = new Map();

class SetPlayer extends HTMLElement {
  connectedCallback() {
    if (this.ownerDocument === document && this.initialize && !this.ready) {
      this.attempt = {};
      this.ready = this.initialize(this.attempt);
    }
  }

  disconnectedCallback() {
    this.attempt = null;
    this.ready = null;
    this.viewer?.dispose?.();
    this.viewer = null;
  }
}

if (!customElements.get('dm-set-player')) {
  customElements.define('dm-set-player', SetPlayer);
}

function loadViewer({ scriptUrl, viewer }) {
  if (!viewerLoaders.has(scriptUrl)) {
    const script = document.createElement('script');
    script.src = scriptUrl;
    const loaded = new Promise((resolve, reject) => {
      script.onload = () => {
        const Viewer = window.s7viewers?.[viewer];
        if (typeof Viewer === 'function') resolve(Viewer);
        else reject(new Error('The Scene7 set viewer is unavailable.'));
      };
      script.onerror = () => reject(new Error('The Scene7 set viewer could not be loaded.'));
    }).catch((error) => {
      viewerLoaders.delete(scriptUrl);
      script.remove();
      throw error;
    });
    viewerLoaders.set(scriptUrl, loaded);
    document.head.append(script);
  }
  return viewerLoaders.get(scriptUrl);
}

export default async function decorate(block) {
  const type = readSetType(block);
  const row = [...block.children].find((item) => item.children.length !== 2
    || item.firstElementChild.textContent.trim().toLowerCase() !== 'set type');
  const link = row?.querySelector('a[href]');
  if (!link) throw new Error('DM Set requires a Scene7 set delivery link.');
  const config = setViewerConfig(link.getAttribute('href'), type);
  const container = document.createElement('dm-set-player');
  container.id = `dm-set-${crypto.randomUUID()}`;
  container.className = 'dm-set-player';
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', link.title?.trim() || `${setTypes[type].label} viewer`);
  container.dataset.viewerConfig = JSON.stringify(config.params);
  const fallback = document.createElement('p');
  fallback.className = 'dm-set-link';
  const viewerLink = document.createElement('a');
  viewerLink.href = setViewerUrl(link.getAttribute('href'), type);
  viewerLink.textContent = `Open ${link.title?.trim() || setTypes[type].label}`;
  viewerLink.target = '_blank';
  viewerLink.rel = 'noopener noreferrer';
  fallback.append(viewerLink);
  container.initialize = async (attempt) => {
    try {
      const Viewer = await loadViewer(config);
      if (!container.isConnected || container.attempt !== attempt) return;
      container.viewer = new Viewer({ containerId: container.id, params: config.params });
      await container.viewer.init();
    } catch {
      if (!container.isConnected || container.attempt !== attempt) return;
      container.viewer?.dispose?.();
      container.viewer = null;
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = 'This set viewer could not be loaded. Check its delivery URL and Scene7 publication.';
      container.replaceChildren(message);
    }
  };
  // EW decorates replacement blocks before mounting them in the document.
  block.replaceChildren(container, fallback);
  await container.ready;
}
