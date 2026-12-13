import { decorateDmImages, pictureFromLink } from '../../scripts/dm-images.js';
import { closestSmartCrop, readSmartCrops } from '../../scripts/smart-crops.js';
import { imageHasPreset, imageRenditionUrl, readImageConfig } from '../../scripts/image-config.js';

const cropBreakpoints = [
  { media: '(min-width: 900px)', width: 2000, ratio: 16 / 9 },
  { media: '(min-width: 600px)', width: 2000, ratio: 4 / 3 },
  { width: 750, ratio: 1 },
];
const widthBreakpoints = [{ media: '(min-width: 600px)', width: 2000 }, { width: 750 }];

function responsivePicture(picture, img, crops, config) {
  const href = img.src;
  const url = new URL(href);
  const scene7 = /^\/is\/image\/.+/.test(url.pathname);
  const openapi = /^\/.+\/as\/[^/]+$/.test(url.pathname);
  if (!scene7 && !openapi) {
    if (config) throw new Error('Image configuration requires OpenAPI image delivery.');
    return;
  }
  const hasPreset = imageHasPreset(href);
  const breakpoints = (crops.length || config?.fit) && !hasPreset
    ? cropBreakpoints : widthBreakpoints;
  picture.querySelectorAll('source').forEach((source) => source.remove());
  img.removeAttribute('srcset');
  img.removeAttribute('sizes');
  breakpoints.forEach(({ media, width, ratio }) => {
    const crop = ratio ? closestSmartCrop(crops, ratio) : null;
    const src = imageRenditionUrl(href, width, crop, config, ratio);
    if (media) {
      const source = document.createElement('source');
      source.media = media;
      source.srcset = src;
      picture.insertBefore(source, img);
    } else {
      img.src = src;
    }
  });
  picture.dataset.dmResponsive = 'true';
}

export default function decorate(block) {
  const config = readImageConfig(block);
  const crops = readSmartCrops(block);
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
  if (!img || new URL(img.src).protocol !== 'https:'
    || new URL(img.src).username || new URL(img.src).password) {
    throw new Error('DM Image requires an HTTPS image delivery URL.');
  }
  block.replaceChildren(picture);
  if (config?.containerFit) block.dataset.containerFit = config.containerFit;
  img.dataset.smartCrops = JSON.stringify(crops);
  if (config) img.dataset.imageConfig = JSON.stringify(config);
  img.loading = 'lazy';
  img.decoding = 'async';
  responsivePicture(picture, img, crops, config);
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
