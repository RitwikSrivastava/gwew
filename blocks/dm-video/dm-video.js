import { readVideoConfig, videoDeliveryUrl } from '../../scripts/video-config.js';

export default function decorate(block) {
  const config = readVideoConfig(block);
  const row = [...block.children].find((item) => item.children.length !== 2
    || item.firstElementChild.textContent.trim().toLowerCase() !== 'viewer config');
  const link = row?.querySelector('a[href]');
  if (!link) throw new Error('DM Video requires a video delivery link.');
  const frame = document.createElement('iframe');
  const { href } = videoDeliveryUrl(link.href);
  const player = new URL('../../tools/dm-video-player.html', import.meta.url);
  player.hash = new URLSearchParams({ url: href, config: JSON.stringify(config) }).toString();
  frame.src = player.href;
  const title = link.title?.trim();
  frame.title = title && title !== link.href ? title : 'Video player';
  frame.loading = 'lazy';
  frame.allow = 'autoplay; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.dataset.viewerConfig = JSON.stringify(config);
  block.replaceChildren(frame);
}
