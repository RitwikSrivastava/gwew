import { readVideoConfig, videoDeliveryUrl, videoViewerParams } from '../../scripts/video-config.js';

const viewerLoaders = new Map();

class VideoPlayer extends HTMLElement {
  connectedCallback() {
    if (this.initialize) this.ready ??= this.initialize();
  }
}

if (!customElements.get('dm-video-player')) {
  customElements.define('dm-video-player', VideoPlayer);
}

function loadViewer(url) {
  const src = `${url.origin}/adobe/assets/urn:aaid:aem:dmviewers-html5/as/DMVideoViewer.js`;
  if (!viewerLoaders.has(src)) {
    const script = document.createElement('script');
    script.src = src;
    const loaded = new Promise((resolve, reject) => {
      script.onload = () => {
        const Viewer = window.dmviewers?.VideoViewer;
        if (typeof Viewer === 'function') resolve(Viewer);
        else reject(new Error('The Adobe video viewer is unavailable.'));
      };
      script.onerror = () => reject(new Error('The Adobe video viewer could not be loaded.'));
    }).catch((error) => {
      viewerLoaders.delete(src);
      script.remove();
      throw error;
    });
    viewerLoaders.set(src, loaded);
    document.head.append(script);
  }
  return viewerLoaders.get(src);
}

export default async function decorate(block) {
  const config = readVideoConfig(block);
  const row = [...block.children].find((item) => item.children.length !== 2
    || item.firstElementChild.textContent.trim().toLowerCase() !== 'viewer config');
  const link = row?.querySelector('a[href]');
  if (!link) throw new Error('DM Video requires a video delivery link.');
  const url = videoDeliveryUrl(link.href);
  const params = videoViewerParams(url.href, config);
  let presetStylesheet;
  let presetStyleReady;
  if (params.customcss) {
    presetStylesheet = document.createElement('link');
    presetStylesheet.rel = 'stylesheet';
    presetStylesheet.href = params.customcss;
    presetStyleReady = new Promise((resolve, reject) => {
      presetStylesheet.onload = resolve;
      presetStylesheet.onerror = () => reject(new Error('The video preset stylesheet could not be loaded.'));
    });
    delete params.customcss;
  }
  const container = document.createElement('dm-video-player');
  container.id = `dm-video-${crypto.randomUUID()}`;
  const themeClass = `${container.id}-theme`;
  container.className = `dm-video-player ${themeClass}`;
  container.setAttribute('role', 'group');
  const title = link.title?.trim();
  container.setAttribute('aria-label', title && title !== link.href ? title : 'Video player');
  container.dataset.viewerConfig = JSON.stringify(config);
  block.dataset.mode = config.mode;
  container.initialize = async () => {
    try {
      const [Viewer] = await Promise.all([loadViewer(url), presetStyleReady]);
      if (!container.isConnected) return;
      // The hosted viewer accesses control-bar components during init even with controls off.
      const viewer = new Viewer({
        containerId: container.id, params: { ...params, controls: true },
      });
      const player = await viewer.init();
      if (!container.isConnected) {
        player?.dispose?.();
        return;
      }
      if (!config.controls) player.player.controls(false);
      // The viewer's Smart Crop manager otherwise reacts only to window resizes.
      const resizeObserver = config.mode === 'smartcrop' ? new ResizeObserver(() => {
        if (container.isConnected) player.smartCropManager?.handleResize?.();
      }) : undefined;
      resizeObserver?.observe(container);
      const observer = new MutationObserver(() => {
        if (!container.isConnected) {
          observer.disconnect();
          resizeObserver?.disconnect();
          player?.dispose?.();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    } catch {
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = 'This video could not be loaded. Check its delivery URL, preset stylesheet, viewer availability, and access permissions.';
      container.replaceChildren(message);
    }
  };
  // EW decorates replacement blocks detached, then mounts them after decoration resolves.
  block.replaceChildren(container, ...(presetStylesheet ? [presetStylesheet] : []));
  const declarations = Object.entries(config.styles).map(([name, value]) => `${name}: ${value};`);
  if (declarations.length) {
    const stylesheet = document.createElement('style');
    stylesheet.textContent = `.dm-video-player.${themeClass} .video-js { ${declarations.join(' ')} }`;
    block.append(stylesheet);
  }
  await container.ready;
}
