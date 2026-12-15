import {
  assetMetadata, assetSelectionType, imageHtml, selectedDeliveryUrl, selectedVideoPreset,
} from './selection.js';
import {
  cropAssetUrl, discoverSmartCrops, selectedDmImage, withCropMetadata,
} from './smart-crops.js';
import mountImageCropEditor from './image-crops.js';
import { readSmartCrops } from '../../scripts/smart-crops.js';
import { imageHasPreset, readImageConfig } from '../../scripts/image-config.js';
import mountVideoConfigurator, { selectedDmVideo, videoBlockHtml } from './video.js';
import { readVideoConfig, videoDeliveryUrl } from '../../scripts/video-config.js';
import { selectedDmSet, setBlockHtml } from './sets.js';

export default function mountPanel({
  actions, resolveSelection, insertAsLink = false, root = document, fetchCrops = fetch,
  fetchMetadata = fetch, fetchPreset = fetch,
  onContextChange = () => {},
}) {
  const status = root.querySelector('#status');
  const select = root.querySelector('#select');
  const selector = root.querySelector('#selector');
  const chooseAsset = root.querySelector('#choose-asset');
  const configurator = root.querySelector('#video-configurator');
  let videoConfigurator;
  let imageEditor;
  let editable;
  let liveDocument;
  let busy = false;
  let selectedAssets = [];
  let videoKey;
  let destinationKey;
  let videoDestination;
  let editingVideo = false;
  let editingImage = false;
  let imageDestinationKey;
  let imageDestination;
  let unsubscribeDocument;
  let refreshedDocument;
  let assetContext;
  const imageIdentity = (snapshot) => {
    const block = selectedDmImage(snapshot);
    if (!block) return undefined;
    [block, ...block.querySelectorAll('*')].forEach((element) => {
      ['data-block-index', 'data-prose-index', 'data-image-index', 'data-image-version']
        .forEach((name) => element.removeAttribute(name));
      element.classList.remove('ProseMirror-selectednode');
      if (!element.getAttribute('class')) element.removeAttribute('class');
    });
    return `${snapshot.selection.blockIndex}:${block.outerHTML}`;
  };
  const imageHref = (block) => block?.querySelector('img[src]')?.getAttribute('src')
    || block?.querySelector('a[href]')?.getAttribute('href');
  const showEditor = (mode) => {
    editingVideo = mode === 'video';
    editingImage = mode === 'image';
    if (selector) selector.hidden = editingVideo || editingImage;
    configurator?.classList.toggle('editing', editingVideo);
    videoConfigurator?.show(editingVideo);
    imageEditor?.show(editingImage);
    select.textContent = 'Select';
    if (editingVideo) select.textContent = 'Update video';
    else if (editingImage) select.textContent = 'Save image settings';
    if (chooseAsset) {
      chooseAsset.hidden = !videoDestination && !imageDestination;
      chooseAsset.textContent = imageDestination ? 'Back to image settings' : 'Back to video settings';
      if (editingVideo || editingImage) chooseAsset.textContent = 'Choose another asset';
    }
  };
  const showVideoEditor = (visible) => showEditor(visible ? 'video' : null);
  const loadVideoDestination = () => {
    const block = selectedDmVideo(liveDocument);
    const key = block ? `${liveDocument.selection.blockIndex}:${block.outerHTML}` : undefined;
    if (key === destinationKey) return;
    destinationKey = key;
    videoDestination = undefined;
    videoKey = undefined;
    selectedAssets = [];
    videoConfigurator?.clear();
    showVideoEditor(false);
    if (!block || !videoConfigurator) return;
    const link = block.querySelector('a[href]');
    if (!link) throw new Error('The selected DM Video needs a video delivery link.');
    const { href } = videoDeliveryUrl(link.getAttribute('href'));
    videoConfigurator.load(href, readVideoConfig(block));
    videoDestination = { href, alt: link.title || '', isVideo: true };
    showVideoEditor(true);
  };
  const loadImageDestination = () => {
    if (!imageEditor) return;
    const block = selectedDmImage(liveDocument);
    const key = imageIdentity(liveDocument);
    if (key === imageDestinationKey) return;
    imageDestinationKey = key;
    imageDestination = undefined;
    imageEditor.clear();
    if (!block) {
      if (editingImage) showEditor(null);
      return;
    }
    showEditor(null);
    selectedAssets = [];
    imageDestination = {
      href: imageHref(block),
      crops: readSmartCrops(block.cloneNode(true)),
      config: readImageConfig(block.cloneNode(true)),
    };
    showEditor('image');
    imageEditor.load(imageDestination.href, imageDestination.crops, imageDestination.config);
  };
  const prepareVideo = (selection) => {
    const asset = assetMetadata(selection);
    const video = assetSelectionType(asset) === 'video';
    videoConfigurator?.show(video);
    if (!video || !videoConfigurator) {
      videoKey = undefined;
      videoConfigurator?.clear();
      return;
    }
    const id = asset['repo:assetId'] || asset['repo:id'];
    const preset = selectedVideoPreset(selection);
    const key = `${asset['repo:repositoryId'] || ''}/${id}/${JSON.stringify(preset) || ''}`;
    if (key !== videoKey) {
      const block = selectedDmVideo(liveDocument);
      const href = block?.querySelector('a[href]')?.getAttribute('href');
      let config = href && id && new URL(href).pathname.endsWith(`/${id}/play`)
        ? readVideoConfig(block) : undefined;
      if (preset) config = { preset: preset.name, overrides: {} };
      else if (config?.preset) config = undefined;
      const result = resolveSelection(selection);
      if (result?.error) throw new Error(result.error);
      videoConfigurator?.load(result?.href, config);
      videoKey = key;
    }
  };
  const updateSelect = () => {
    select.disabled = busy || !editable || (editingImage ? !imageEditor?.ready
      : (!editingVideo && selectedAssets.length !== 1)
        || ((editingVideo || (configurator && !configurator.hidden)) && !videoConfigurator?.ready));
    if (chooseAsset) chooseAsset.disabled = busy;
    root.querySelectorAll('.configurator-close').forEach((button) => { button.disabled = busy; });
  };
  const closeSettings = () => {
    if (busy) return;
    if (editingImage) imageEditor.clear();
    videoConfigurator?.clear();
    selectedAssets = [];
    videoKey = undefined;
    showEditor(null);
    status.setAttribute('role', 'status');
    status.textContent = '';
    updateSelect();
    if (chooseAsset && !chooseAsset.hidden) chooseAsset.focus();
    else if (selector) {
      selector.setAttribute('tabindex', '-1');
      selector.focus();
    }
  };
  videoConfigurator = mountVideoConfigurator(root, {
    onClose: closeSettings, onChange: updateSelect, fetchPreset,
  });
  imageEditor = selector && chooseAsset ? mountImageCropEditor(root, {
    fetchMetadata, onChange: updateSelect, onClose: closeSettings,
  }) : null;
  const receiveDocument = (snapshot) => {
    editable = snapshot.editable === true;
    liveDocument = snapshot;
    let nextContext = 'all';
    if (selectedDmImage(snapshot)) nextContext = 'image';
    else if (selectedDmVideo(snapshot)) nextContext = 'video';
    else if (selectedDmSet(snapshot)) nextContext = 'set';
    const changedContext = nextContext !== assetContext;
    assetContext = nextContext;
    if (changedContext) {
      selectedAssets = [];
      videoKey = undefined;
      videoConfigurator?.clear();
      videoConfigurator?.show(false);
    }
    try {
      loadVideoDestination();
      loadImageDestination();
    } catch (error) {
      status.setAttribute('role', 'alert');
      status.textContent = error.message;
    }
    if (changedContext) onContextChange(assetContext);
    updateSelect();
    refreshedDocument?.(snapshot);
  };
  const refreshDocument = () => {
    if (typeof unsubscribeDocument !== 'function') return Promise.resolve(liveDocument);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        refreshedDocument = undefined;
        reject(new Error('EW did not refresh the live document. Nothing was saved; retry after reconnecting.'));
      }, 5000);
      refreshedDocument = (snapshot) => {
        clearTimeout(timer);
        refreshedDocument = undefined;
        resolve(snapshot);
      };
      try {
        unsubscribeDocument();
        unsubscribeDocument = actions.subscribeLiveDocument(receiveDocument);
      } catch (error) {
        clearTimeout(timer);
        refreshedDocument = undefined;
        reject(error);
      }
    });
  };
  const panel = {
    handleAssetSelection(assets) {
      if (editingVideo || editingImage) return;
      selectedAssets = Array.isArray(assets) ? assets : [];
      if (assetContext && assetContext !== 'all'
        && selectedAssets.some((asset) => assetSelectionType(asset) !== assetContext)) {
        selectedAssets = [];
        status.setAttribute('role', 'alert');
        status.textContent = 'Choose an asset matching the selected block.';
      }
      try {
        prepareVideo(selectedAssets.length === 1 ? selectedAssets[0] : null);
      } catch (error) {
        selectedAssets = [];
        videoKey = undefined;
        videoConfigurator?.clear();
        videoConfigurator?.show(false);
        status.setAttribute('role', 'alert');
        status.textContent = error.message;
      }
      updateSelect();
    },
    handlePickerSelection(assets) {
      if (editingVideo || editingImage) return undefined;
      return panel.handleSelection(assets);
    },
    async handleSelection(assets) {
      if (busy) return;
      try {
        if (!editable) throw new Error('Open an editable EW document before inserting an asset.');
        if (editingImage) {
          const snapshot = liveDocument;
          const block = selectedDmImage(snapshot);
          if (!block || imageHref(block) !== imageDestination?.href) {
            throw new Error('The selected image changed. Select the destination again and retry.');
          }
          const identity = imageIdentity(snapshot);
          const crops = imageEditor.read();
          const config = imageEditor.readConfig();
          busy = true;
          updateSelect();
          const current = await refreshDocument();
          if (!current.editable || identity !== imageIdentity(current)) {
            throw new Error('The selected image or its configuration changed. Select the destination again and retry.');
          }
          const replacement = withCropMetadata(selectedDmImage(current), null, crops, config);
          const response = await actions.sendHTML(replacement, {
            replace: true,
            expected: { html: current.html, blockIndex: current.selection.blockIndex },
          });
          if (!response?.ok) {
            throw new Error(`EW could not confirm the image crop update: ${response?.message || response?.error || 'replacement failed'}. Saved crops have not changed.`);
          }
          status.setAttribute('role', 'status');
          status.textContent = 'DM Image settings updated for this block only. Wait for EW autosave before publishing.';
          return;
        }
        if (!editingVideo && (!Array.isArray(assets) || assets.length !== 1)) {
          throw new Error('Select one approved image, video, or media set in Content Advisor.');
        }
        const result = editingVideo ? videoDestination : resolveSelection(assets[0]);
        if (result.error) throw new Error(result.error);
        const snapshot = liveDocument;
        const videoBlock = selectedDmVideo(snapshot);
        const setBlock = selectedDmSet(snapshot);
        if (result.isSet) {
          if (videoBlock || selectedDmImage(snapshot)) {
            throw new Error('Choose a DM Set block or a destination outside DM Image and DM Video for this set.');
          }
          const html = setBlockHtml(result.href, typeof result.alt === 'string' ? result.alt : '', result.setType, setBlock);
          busy = true;
          updateSelect();
          if (setBlock) {
            const response = await actions.sendHTML(html, {
              replace: true,
              expected: { html: snapshot.html, blockIndex: snapshot.selection.blockIndex },
            });
            if (!response?.ok) {
              throw new Error(`EW could not confirm the DM Set update: ${response?.message || response?.error || 'replacement failed'}. Check the block before retrying.`);
            }
          } else {
            actions.sendHTML(html);
          }
          status.setAttribute('role', 'status');
          status.textContent = `DM Set ${setBlock ? 'updated' : 'sent to EW'}. Wait for EW autosave before publishing.`;
          return;
        }
        if (setBlock) throw new Error('Select an image, mixed-media, or spin set for DM Set, or move the cursor outside it.');
        if (result.isVideo) {
          if (selectedDmImage(snapshot)) {
            throw new Error('Choose a DM Video block or a destination outside DM Image for this video.');
          }
          if (!editingVideo) prepareVideo(assets[0]);
          if (!videoConfigurator) throw new Error('The video configurator is unavailable. Reopen this panel.');
          const html = videoBlockHtml(
            result.href,
            typeof result.alt === 'string' ? result.alt : '',
            videoConfigurator.read(),
            videoBlock,
          );
          busy = true;
          updateSelect();
          if (videoBlock) {
            const response = await actions.sendHTML(html, {
              replace: true,
              expected: { html: snapshot.html, blockIndex: snapshot.selection.blockIndex },
            });
            if (!response?.ok) {
              throw new Error(`EW could not confirm the DM Video update: ${response?.message || response?.error || 'replacement failed'}. Check the block before retrying.`);
            }
          } else {
            actions.sendHTML(html);
          }
          status.setAttribute('role', 'status');
          status.textContent = `DM Video ${videoBlock ? 'updated' : 'sent to EW'} with viewer configuration. Wait for EW autosave before publishing.`;
          return;
        }
        if (videoBlock) throw new Error('Select a video for DM Video, or move the cursor to an image destination.');
        if (!result.isImage) throw new Error('Only image assets are supported.');
        const href = selectedDeliveryUrl(assets[0], result.href);
        const alt = typeof result.alt === 'string' ? result.alt : '';
        const html = imageHtml(href, alt, { asLink: insertAsLink });
        const block = selectedDmImage(snapshot);
        if (block) {
          busy = true;
          updateSelect();
          status.setAttribute('role', 'status');
          status.textContent = 'Discovering Smart Crops...';
          const crops = await discoverSmartCrops(result.href, fetchCrops);
          if (!editable || liveDocument.html !== snapshot.html
            || liveDocument.selection?.blockIndex !== snapshot.selection.blockIndex) {
            throw new Error('The document or selected block changed. Select the destination again and retry.');
          }
          let sameAsset = false;
          try {
            const previous = cropAssetUrl(imageHref(block));
            const next = cropAssetUrl(href);
            sameAsset = previous.origin === next.origin
              && previous.pathname.split('/as/')[0] === next.pathname.split('/as/')[0];
          } catch {
            // Scene7 rendition selection retains its existing named-crop behavior.
          }
          if (sameAsset) {
            const saved = readSmartCrops(block.cloneNode(true));
            crops.forEach((crop) => {
              const custom = saved.find((item) => item.name === crop.name)?.crop;
              if (custom) crop.crop = custom;
            });
            saved.forEach((crop) => {
              if (crop.crop && !crops.some((item) => item.name === crop.name)) crops.push(crop);
            });
          }
          const replacement = withCropMetadata(
            block,
            html,
            crops,
            sameAsset && !imageHasPreset(href) ? undefined : null,
          );
          const response = await actions.sendHTML(replacement, {
            replace: true,
            expected: { html: snapshot.html, blockIndex: snapshot.selection.blockIndex },
          });
          if (!response?.ok) {
            throw new Error(`EW could not confirm the DM Image update: ${response?.message || response?.error || 'replacement failed'}. Check the block before retrying.`);
          }
          status.setAttribute('role', 'status');
          status.textContent = `DM Image updated with ${crops.length} Smart Crops. Wait for EW autosave before publishing.`;
          return;
        }
        actions.sendHTML(html);
        status.setAttribute('role', 'status');
        status.textContent = `${insertAsLink ? 'Link' : 'Image'} sent to EW. Wait for EW autosave before publishing.`;
      } catch (error) {
        status.setAttribute('role', 'alert');
        status.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        busy = false;
        updateSelect();
      }
    },
  };
  unsubscribeDocument = actions.subscribeLiveDocument(receiveDocument);
  chooseAsset?.addEventListener('click', () => {
    try {
      if (imageDestination) {
        selectedAssets = [];
        videoKey = undefined;
        if (editingImage) {
          imageEditor.clear();
          showEditor(null);
        } else {
          showEditor('image');
          imageEditor.load(imageDestination.href, imageDestination.crops, imageDestination.config);
        }
        updateSelect();
        return;
      }
      if (!editingVideo) {
        const selected = selectedDmVideo(liveDocument);
        videoConfigurator.load(videoDestination.href, readVideoConfig(selected));
      } else videoConfigurator.clear();
      selectedAssets = [];
      videoKey = undefined;
      showVideoEditor(!editingVideo);
    } catch (error) {
      status.setAttribute('role', 'alert');
      status.textContent = error.message;
    }
    updateSelect();
  });
  select.addEventListener('click', () => panel.handleSelection(selectedAssets));
  return panel;
}
