import { imageHtml, selectedDeliveryUrl } from './selection.js';
import { discoverSmartCrops, selectedDmImage, withCropMetadata } from './smart-crops.js';

export default function mountPanel({
  actions, resolveSelection, insertAsLink = false, root = document, fetchCrops = fetch,
}) {
  const status = root.querySelector('#status');
  const select = root.querySelector('#select');
  let editable;
  let liveDocument;
  let busy = false;
  let selectedAssets = [];
  const updateSelect = () => {
    select.disabled = busy || !editable || selectedAssets.length !== 1;
  };
  actions.subscribeLiveDocument((snapshot) => {
    editable = snapshot.editable === true;
    liveDocument = snapshot;
    updateSelect();
  });
  const panel = {
    handleAssetSelection(assets) {
      selectedAssets = Array.isArray(assets) ? assets : [];
      updateSelect();
    },
    async handleSelection(assets) {
      if (busy) return;
      try {
        if (!editable) throw new Error('Open an editable EW document before inserting an asset.');
        if (!Array.isArray(assets) || assets.length !== 1) {
          throw new Error('Select one approved image in Content Advisor.');
        }
        const result = resolveSelection(assets[0]);
        if (result.error) throw new Error(result.error);
        if (!result.isImage) throw new Error('Only image assets are supported.');
        const href = selectedDeliveryUrl(assets[0], result.href);
        const alt = typeof result.alt === 'string' ? result.alt : '';
        const html = imageHtml(href, alt, { asLink: insertAsLink });
        const snapshot = liveDocument;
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
  select.addEventListener('click', () => panel.handleSelection(selectedAssets));
  return panel;
}
