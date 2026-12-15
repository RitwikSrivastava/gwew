/* eslint-disable import/no-unresolved -- Pure URL/metadata helpers hosted by EW. */
import {
  buildDeliveryUrl, buildDmUrl, getAssetAlt, getDmApprovalStatus,
} from 'https://da.live/nx2/utils/aem-assets/urls.js';
import { videoDeliveryUrl, videoConfigFromPreset } from '../../scripts/video-config.js';
import { validateViewerPreset, viewerPresetOptions, viewerPresetStylesheet } from '../../scripts/video-presets.js';
import { scene7SetDeliveryUrl, setTypeFromMime, setViewerUrl } from '../../scripts/dm-sets.js';

export function assetMetadata(selection) {
  const { _embedded: embedded } = selection || {};
  const repository = embedded?.['http://ns.adobe.com/adobecloud/rel/metadata/repository'];
  return { ...repository, ...selection };
}

function assetMime(asset) {
  const primaryMime = asset['dc:format'];
  return typeof primaryMime === 'string' && /^\s*multipart\/related\s*(?:;|$)/i.test(primaryMime)
    ? primaryMime : asset.mimetype || primaryMime;
}

export function assetSelectionType(selection) {
  const mime = assetMime(assetMetadata(selection));
  if (setTypeFromMime(mime)) return 'set';
  if (typeof mime !== 'string') return null;
  if (mime.toLowerCase().startsWith('image/')) return 'image';
  if (mime.toLowerCase().startsWith('video/')) return 'video';
  return null;
}

export function selectedVideoPreset(selection) {
  const { selectedMedia } = assetMetadata(selection);
  if (selectedMedia === undefined || (Array.isArray(selectedMedia) && !selectedMedia.length)) {
    return undefined;
  }
  if (!Array.isArray(selectedMedia) || selectedMedia.length !== 1
    || selectedMedia[0]?.apiStyle !== 'openapi') {
    throw new Error('Select exactly one OpenAPI viewer preset for this video.');
  }
  const rendition = selectedMedia[0];
  if (rendition.base !== undefined) {
    if (typeof rendition.base !== 'string' || !rendition.base.trim()
      || rendition.viewerPreset !== undefined || rendition.settings !== undefined
      || rendition.preset !== undefined || rendition.smartcrop !== undefined
      || (rendition.modifiers !== undefined
        && (!Array.isArray(rendition.modifiers) || rendition.modifiers.length))) {
      throw new Error('Select an unmodified base video rendition or a viewer preset.');
    }
    return undefined;
  }
  const { viewerPreset: name, settings } = rendition;
  return validateViewerPreset({ name, settings });
}

export function resolveAssetSelection(selection, config) {
  const asset = assetMetadata(selection);
  const mime = assetMime(asset);
  const type = assetSelectionType(asset);
  const setType = setTypeFromMime(mime);
  const isImage = type === 'image';
  const isVideo = type === 'video';
  if (!isImage && !isVideo && !setType) {
    throw new Error('Select an image, video, image set, mixed-media set, or spin set with a valid MIME type.');
  }
  if (config.tierType === 'author' && !setType) {
    const { status, activationTarget } = getDmApprovalStatus(asset);
    if (status !== 'approved' || (activationTarget && activationTarget !== 'delivery')) {
      throw new Error('The selected asset is not approved and activated for delivery.');
    }
  }
  const name = asset['repo:name'] || asset.name;
  const id = config.tierType === 'delivery'
    ? asset['repo:assetId'] || asset['repo:id'] : asset['repo:id'];
  if (typeof name !== 'string' || !name || typeof id !== 'string' || !id) {
    throw new Error('Content Advisor did not return the asset name and asset ID.');
  }
  const normalized = {
    ...asset, name, mimetype: mime.toLowerCase(), 'repo:name': name, 'repo:assetId': id,
  };
  if (setType) {
    const publishing = normalized['repo:scene7FileStatus'];
    if (publishing !== 'PublishComplete') {
      throw new Error('The selected set has not finished publishing to Scene7. Publish it before inserting.');
    }
    return {
      href: setViewerUrl(scene7SetDeliveryUrl(normalized['repo:scene7Domain'], normalized['repo:scene7File']), setType),
      isImage: false,
      isVideo: false,
      isSet: true,
      setType,
      alt: getAssetAlt(normalized),
    };
  }
  const builder = config.tierType === 'delivery' ? buildDeliveryUrl : buildDmUrl;
  const href = builder(normalized, config.assetOrigin, config.assetBasePath);
  let videoUrl;
  if (isVideo) {
    videoUrl = videoDeliveryUrl(href);
    const preset = selectedVideoPreset(asset);
    if (preset) {
      videoUrl.searchParams.set('viewerPreset', preset.name);
      videoConfigFromPreset(preset);
      const { customcss } = viewerPresetOptions(preset);
      if (customcss) viewerPresetStylesheet(customcss, videoUrl.href);
    }
  }
  return {
    href: isVideo ? videoUrl.href : href,
    isImage,
    isVideo,
    alt: getAssetAlt(normalized),
  };
}

export function resolveImageSelection(asset, config) {
  const result = resolveAssetSelection(asset, config);
  if (!result.isImage) throw new Error('Select an image asset with a valid MIME type.');
  return result;
}

function deliveryUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('Content Advisor must return an HTTPS delivery URL without credentials or a fragment.');
  }
  return url;
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim() || /[?#&\r\n]/.test(value)) {
    throw new Error(`Content Advisor returned an invalid ${label}.`);
  }
  return value;
}

export function selectedDeliveryUrl(asset, baseHref) {
  const url = deliveryUrl(baseHref);
  const media = asset.selectedMedia;
  if (media === undefined || (Array.isArray(media) && !media.length)) return url.href;
  if (!Array.isArray(media) || media.length !== 1 || !media[0]) {
    throw new Error('Select exactly one Dynamic Media rendition for this image.');
  }
  const rendition = media[0];
  const {
    apiStyle, preset, smartcrop, modifiers,
  } = rendition;
  if (preset && smartcrop) {
    throw new Error('Select a preset or a Smart Crop, not both.');
  }
  if (apiStyle === 'openapi') {
    if (!/^\/.+\/as\/[^/]+$/.test(url.pathname)) {
      throw new Error('The configured delivery URL is not a Dynamic Media OpenAPI image.');
    }
    if (preset) url.searchParams.set('preset', text(preset, 'preset'));
    if (smartcrop) url.searchParams.set('smartcrop', text(smartcrop, 'Smart Crop'));
  } else if (apiStyle === 'scene7') {
    const domain = text(asset['repo:scene7Domain'], 'Scene7 domain').replace(/^http:/, 'https:');
    const scene7 = deliveryUrl(domain);
    const file = text(rendition.base || asset['repo:scene7File'], 'Scene7 image');
    scene7.pathname = `/is/image/${file}`;
    scene7.search = '';
    if (smartcrop) scene7.pathname += `:${text(smartcrop, 'Smart Crop')}`;
    if (preset) scene7.search = `?$${encodeURIComponent(text(preset, 'preset'))}$`;
    url.href = scene7.href;
  } else {
    throw new Error('Content Advisor returned an unsupported Dynamic Media API style.');
  }
  if (modifiers !== undefined && modifiers !== null) {
    if (!Array.isArray(modifiers) || modifiers.some((part) => typeof part !== 'string'
      || !part || /[?#\r\n]/.test(part))) {
      throw new Error('Content Advisor returned invalid image modifiers.');
    }
    // Keep Scene7 commands and encoded values verbatim, including order and duplicates.
    if (modifiers.length) url.search += `${url.search ? '&' : '?'}${modifiers.join('&')}`;
  }
  return url.href;
}

export function imageHtml(href, alt, { asLink = false } = {}) {
  const link = document.createElement('a');
  link.href = deliveryUrl(href).href;
  if (!asLink) link.dataset.editAs = 'image';
  link.title = alt;
  link.textContent = link.href;
  const paragraph = document.createElement('p');
  paragraph.append(link);
  return paragraph.outerHTML;
}
