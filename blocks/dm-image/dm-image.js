import { decorateDmImages, pictureFromLink } from '../../scripts/dm-images.js';
import { readSmartCrops } from '../../scripts/smart-crops.js';

const cropBreakpoints = [
  { media: '(min-width: 900px)', width: 2000, ratio: 16 / 9 },
  { media: '(min-width: 600px)', width: 2000, ratio: 4 / 3 },
  { width: 750, ratio: 1 },
];
const widthBreakpoints = [{ media: '(min-width: 600px)', width: 2000 }, { width: 750 }];

function closestCrop(crops, ratio) {
  return crops.reduce((best, crop) => {
    // Relative ratio distance treats portrait and landscape deviations symmetrically.
    const distance = (item) => Math.abs(Math.log(
      (item.aspectRatio.width / item.aspectRatio.height) / ratio,
    ));
    if (!best || distance(crop) < distance(best)
      || (distance(crop) === distance(best) && crop.width > best.width)) return crop;
    return best;
  }, null);
}

function renditionUrl(href, width, scene7, crop) {
  const url = new URL(href);
  const widthKey = scene7 ? 'wid' : 'width';
  // Change only rendition/width commands; preserve other raw modifiers and presets.
  const params = (url.search ? url.search.slice(1).split('&') : []).filter((part) => {
    const key = new URLSearchParams(part).keys().next().value;
    return key !== widthKey && (!crop || scene7 || (key !== 'smartcrop'
      && (!crop.crop || key !== 'crop')));
  });
  if (crop) {
    if (scene7) url.pathname = `${url.pathname.replace(/:[^/]*$/, '')}:${encodeURIComponent(crop.name)}`;
    else if (crop.crop) {
      const {
        x, y, width: cropWidth, height,
      } = crop.crop;
      params.push(`crop=${x},${y},${cropWidth},${height}`);
    } else params.push(`smartcrop=${encodeURIComponent(crop.name)}`);
  }
  const cropWidth = !scene7 && crop?.crop ? Math.min(crop.width, crop.crop.width) : crop?.width;
  params.push(`${widthKey}=${crop ? Math.max(1, Math.floor(Math.min(width, cropWidth))) : width}`);
  url.search = params.join('&');
  return url.href;
}

function responsivePicture(picture, img, crops) {
  const href = img.src;
  const url = new URL(href);
  const scene7 = /^\/is\/image\/.+/.test(url.pathname);
  const openapi = /^\/.+\/as\/[^/]+$/.test(url.pathname);
  if (!scene7 && !openapi) return;
  const hasPreset = url.searchParams.has('preset')
    || [...url.searchParams.keys()].some((key) => /^\$.+\$$/.test(key));
  const breakpoints = crops.length && !hasPreset ? cropBreakpoints : widthBreakpoints;
  picture.querySelectorAll('source').forEach((source) => source.remove());
  img.removeAttribute('srcset');
  img.removeAttribute('sizes');
  breakpoints.forEach(({ media, width, ratio }) => {
    const crop = ratio ? closestCrop(crops, ratio) : null;
    const src = renditionUrl(href, width, scene7, crop);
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
  img.dataset.smartCrops = JSON.stringify(crops);
  img.loading = 'lazy';
  img.decoding = 'async';
  responsivePicture(picture, img, crops);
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
