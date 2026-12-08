import { decorateDmImages, pictureFromLink } from '../../scripts/dm-images.js';

export default function decorate(block) {
  decorateDmImages(block);
  let picture = block.querySelector('picture');
  if (!picture) {
    const link = block.querySelector('a[href]');
    if (!link) {
      throw new Error('DM Image requires an image or a link to an HTTPS image delivery URL.');
    }
    picture = pictureFromLink(link);
  }
  const img = picture.querySelector('img');
  if (!img || new URL(img.src).protocol !== 'https:') {
    throw new Error('DM Image requires an HTTPS image delivery URL.');
  }
  block.replaceChildren(picture);
  img.loading = 'lazy';
  img.decoding = 'async';
  const showError = () => {
    // eslint-disable-next-line no-console
    console.error('DM Image failed to load the authored delivery URL.');
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'This image could not be loaded. Check its delivery URL and access permissions.';
    block.append(message);
  };
  img.addEventListener('error', showError, { once: true });
  if (img.complete && !img.naturalWidth) {
    img.removeEventListener('error', showError);
    showError();
  }
}
