import {
  readVideoConfig, resolveVideoSettings, videoDeliveryUrl, videoViewerParams,
} from '../../scripts/video-config.js';
import loadVideoPreset from '../../scripts/video-preset-loader.js';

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
  const container = document.createElement('dm-video-player');
  container.id = `dm-video-${crypto.randomUUID()}`;
  const themeClass = `${container.id}-theme`;
  container.className = `dm-video-player ${themeClass}`;
  container.setAttribute('role', 'group');
  const title = link.title?.trim();
  container.setAttribute('aria-label', title && title !== link.href ? title : 'Video player');
  container.dataset.viewerConfig = JSON.stringify(config);
  const abort = new AbortController();
  block.dataset.mode = config.overrides.mode ?? (config.preset ? '' : 'smartcrop');
  container.initialize = async () => {
    const observer = new MutationObserver(() => {
      if (!container.isConnected) abort.abort();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      const [Viewer, baseline] = await Promise.all([
        loadViewer(url),
        config.preset
          ? loadVideoPreset(url.href, config.preset, { signal: abort.signal }) : undefined,
      ]);
      if (!container.isConnected) return;
      const settings = resolveVideoSettings(config, baseline);
      block.dataset.mode = settings.mode;
      // The hosted viewer accesses control-bar components during init even with controls off.
      const viewer = new Viewer({
        containerId: container.id,
        params: { ...params, ...(!settings.controls ? { controls: true } : {}) },
      });
      const player = await viewer.init();
      if (!container.isConnected) {
        player?.dispose?.();
        return;
      }
      if (!settings.controls) player.player.controls(false);
      // The viewer's Smart Crop manager otherwise reacts only to window resizes.
      const resizeObserver = settings.mode === 'smartcrop' ? new ResizeObserver(() => {
        if (container.isConnected) player.smartCropManager?.handleResize?.();
      }) : undefined;
      resizeObserver?.observe(container);
      observer.disconnect();
      const cleanup = new MutationObserver(() => {
        if (!container.isConnected) {
          cleanup.disconnect();
          resizeObserver?.disconnect();
          player?.dispose?.();
        }
      });
      cleanup.observe(document.body, { childList: true, subtree: true });
    } catch {
      if (!container.isConnected) return;
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = 'This video could not be loaded. Check its delivery URL, preset stylesheet, viewer availability, and access permissions.';
      container.replaceChildren(message);
    } finally {
      observer.disconnect();
    }
  };
  // EW decorates replacement blocks detached, then mounts them after decoration resolves.
  block.replaceChildren(container);
  const declarations = Object.entries(config.overrides.styles || {})
    .map(([name, value]) => `${name}: ${value}${config.preset ? ' !important' : ''};`);
  if (declarations.length) {
    const stylesheet = document.createElement('style');
    stylesheet.textContent = `.dm-video-player.${themeClass} .video-js { ${declarations.join(' ')} }`;
    block.append(stylesheet);
  }
  await container.ready;
}
