import { videoDeliveryUrl, videoViewerParams } from '../scripts/video-config.js';

async function init() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const url = videoDeliveryUrl(hash.get('url'));
  const params = videoViewerParams(url.href, JSON.parse(hash.get('config') || '{}'));
  const script = document.createElement('script');
  script.src = `${url.origin}/adobe/assets/urn:aaid:aem:dmviewers-html5/as/DMVideoViewer.js`;
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error('The Adobe video viewer could not be loaded.'));
    document.head.append(script);
  });
  if (!window.dmviewers?.VideoViewer) throw new Error('The Adobe video viewer is unavailable.');
  const viewer = new window.dmviewers.VideoViewer({ containerId: 'player', params });
  await viewer.init();
  document.querySelector('#status').remove();
}

init().catch(() => {
  const status = document.querySelector('#status');
  status.setAttribute('role', 'alert');
  status.textContent = 'This video could not be loaded. Check its delivery URL, viewer availability, and access permissions.';
});
