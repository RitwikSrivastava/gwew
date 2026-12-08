import { imageHtml, selectedDeliveryUrl } from './selection.js';

export default function mountPanel({ actions, resolveSelection, root = document }) {
  const status = root.querySelector('#status');
  const selection = root.querySelector('#selection');
  const url = root.querySelector('#delivery-url');
  const alt = root.querySelector('#alt');
  const insert = root.querySelector('#insert');
  let href;
  let editable;
  const reportError = (error) => {
    href = undefined;
    selection.hidden = true;
    status.setAttribute('role', 'alert');
    status.textContent = error.message;
  };
  actions.subscribeLiveDocument((snapshot) => {
    editable = snapshot.editable === true;
    insert.disabled = !editable;
  });
  insert.addEventListener('click', () => {
    try {
      if (!editable) throw new Error('Open an editable EW document before inserting an image.');
      if (!href) throw new Error('Confirm an image selection in Content Advisor first.');
      actions.sendHTML(imageHtml(href, alt.value));
      href = undefined;
      selection.hidden = true;
      status.textContent = 'Image sent to EW. Check its position and wait for EW autosave before publishing.';
    } catch (error) {
      reportError(error);
    }
  });
  return {
    handleSelection(assets) {
      try {
        href = undefined;
        if (!Array.isArray(assets) || assets.length !== 1) {
          throw new Error('Select one approved image in Content Advisor.');
        }
        const result = resolveSelection(assets[0]);
        if (result.error) throw new Error(result.error);
        if (!result.isImage) throw new Error('Only image assets are supported.');
        href = selectedDeliveryUrl(assets[0], result.href);
        url.value = href;
        alt.value = typeof result.alt === 'string' ? result.alt : '';
        selection.hidden = false;
        insert.disabled = editable !== true;
        status.setAttribute('role', 'status');
        status.textContent = 'Rendition ready. Place the EW cursor in an image cell, then insert.';
      } catch (error) {
        reportError(error);
      }
    },
  };
}
