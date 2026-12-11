import { imageHtml, selectedDeliveryUrl } from './selection.js';
import { discoverSmartCrops, selectedDmImage, withCropMetadata } from './smart-crops.js';
import mountVideoConfigurator, { isVideoAsset, selectedDmVideo, videoBlockHtml } from './video.js';
import { readVideoConfig, videoDeliveryUrl } from '../../scripts/video-config.js';

export default function mountPanel({
  actions, resolveSelection, insertAsLink = false, root = document, fetchCrops = fetch,
}) {
  const status = root.querySelector('#status');
  const select = root.querySelector('#select');
  const selector = root.querySelector('#selector');
  const chooseAsset = root.querySelector('#choose-asset');
  const configurator = root.querySelector('#video-configurator');
  const videoConfigurator = mountVideoConfigurator(root);
  let editable;
  let liveDocument;
  let busy = false;
  let selectedAssets = [];
  let videoKey;
  let destinationKey;
  let videoDestination;
  let editingVideo = false;
  const showVideoEditor = (visible) => {
    editingVideo = visible;
    if (selector) selector.hidden = visible;
    configurator?.classList.toggle('editing', visible);
    videoConfigurator?.show(visible);
    select.textContent = visible ? 'Update video' : 'Select';
    if (chooseAsset) {
      chooseAsset.hidden = !videoDestination;
      chooseAsset.textContent = visible ? 'Choose another asset' : 'Back to video settings';
    }
  };
  const loadVideoDestination = () => {
    const block = selectedDmVideo(liveDocument);
    const key = block ? `${liveDocument.selection.blockIndex}:${block.outerHTML}` : undefined;
    if (key === destinationKey) return;
    destinationKey = key;
    videoDestination = undefined;
    videoKey = undefined;
    selectedAssets = [];
    showVideoEditor(false);
    if (!block || !videoConfigurator) return;
    const link = block.querySelector('a[href]');
    if (!link) throw new Error('The selected DM Video needs a video delivery link.');
    const { href } = videoDeliveryUrl(link.getAttribute('href'));
    videoConfigurator.reset(readVideoConfig(block));
    videoDestination = { href, alt: link.title || '', isVideo: true };
    showVideoEditor(true);
  };
  const prepareVideo = (asset) => {
    const video = isVideoAsset(asset);
    videoConfigurator?.show(video);
    if (!video) {
      videoKey = undefined;
      return;
    }
    const id = asset['repo:assetId'] || asset['repo:id'];
    const key = `${asset['repo:repositoryId'] || ''}/${id}`;
    if (key !== videoKey) {
      const block = selectedDmVideo(liveDocument);
      const href = block?.querySelector('a[href]')?.getAttribute('href');
      const config = href && id && new URL(href).pathname.endsWith(`/${id}/play`)
        ? readVideoConfig(block) : {};
      videoConfigurator?.reset(config);
      videoKey = key;
    }
  };
  const updateSelect = () => {
    select.disabled = busy || !editable || (!editingVideo && selectedAssets.length !== 1);
    if (chooseAsset) chooseAsset.disabled = busy;
  };
  const panel = {
    handleAssetSelection(assets) {
      if (editingVideo) return;
      selectedAssets = Array.isArray(assets) ? assets : [];
      try {
        prepareVideo(selectedAssets.length === 1 ? selectedAssets[0] : null);
      } catch (error) {
        status.setAttribute('role', 'alert');
        status.textContent = error.message;
      }
      updateSelect();
    },
    async handleSelection(assets) {
      if (busy) return;
      try {
        if (!editable) throw new Error('Open an editable EW document before inserting an asset.');
        if (!editingVideo && (!Array.isArray(assets) || assets.length !== 1)) {
          throw new Error('Select one approved image or video in Content Advisor.');
        }
        const result = editingVideo ? videoDestination : resolveSelection(assets[0]);
        if (result.error) throw new Error(result.error);
        const snapshot = liveDocument;
        const videoBlock = selectedDmVideo(snapshot);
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
          const replacement = withCropMetadata(block, html, crops);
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
  actions.subscribeLiveDocument((snapshot) => {
    editable = snapshot.editable === true;
    liveDocument = snapshot;
    try {
      loadVideoDestination();
    } catch (error) {
      status.setAttribute('role', 'alert');
      status.textContent = error.message;
    }
    updateSelect();
  });
  chooseAsset?.addEventListener('click', () => {
    try {
      if (!editingVideo) {
        videoConfigurator.reset(readVideoConfig(selectedDmVideo(liveDocument)));
      }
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
