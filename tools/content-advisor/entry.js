/* eslint-disable import/no-unresolved -- EW hosts these browser ES modules. */
import mountPanel from './panel.js';
import loadRepositoryConfig from './config.js';
import { resolveAssetSelection } from './selection.js';
import { setTypes } from '../../scripts/dm-sets.js';

async function loadSelector() {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://experience.adobe.com/solutions/CQ-assets-selectors/static-assets/resources/assets-selectors.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Content Advisor could not be loaded.'));
    document.head.append(script);
  });
  if (!window.PureJSSelectors?.renderAssetSelector) {
    throw new Error('Content Advisor did not provide its selector API.');
  }
  return window.PureJSSelectors;
}

async function init() {
  const [
    { default: sdk },
    { buildAssetSelectorProps },
  ] = await Promise.all([
    import('https://da.live/nx/utils/sdk.js'),
    import('https://da.live/nx2/utils/aem-assets/selector-props.js'),
  ]);
  const { context, token, actions } = await sdk;
  if (!context?.org || !(context.site || context.repo) || !token) {
    throw new Error('Open Content Advisor from a signed-in EW document.');
  }
  const config = await loadRepositoryConfig(context, actions.daFetch);
  const panel = mountPanel({
    actions,
    insertAsLink: config.insertAsLink,
    resolveSelection: (asset) => resolveAssetSelection(asset, config),
  });
  const selectors = await loadSelector();
  const props = buildAssetSelectorProps({
    imsToken: token,
    repoConfig: config,
    filterSchema: [{
      header: 'File Type',
      groupKey: 'FileTypeGroup',
      fields: [{
        element: 'checkbox',
        name: 'type',
        defaultValue: ['image/*', 'video/*', ...Object.values(setTypes).map(({ mime }) => mime)],
        options: [
          { label: 'Images', value: 'image/*' },
          { label: 'Videos', value: 'video/*' },
          ...Object.values(setTypes).map(({ label, mime }) => ({ label: `${label}s`, value: mime })),
        ],
      }],
    }],
    handleSelection: panel.handleSelection,
  });
  await selectors.renderAssetSelector(document.querySelector('#selector'), {
    ...props,
    version: 'PR-2345-520faee7b4564bcdb7b0b4970c1bcf84f72321d5',
    // Embed without the SDK dialog's focus containment alongside the EW editor.
    noWrap: true,
    rail: false,
    handleAssetSelection: panel.handleAssetSelection,
    selectionType: 'single',
    hideRepositorySwitcher: true,
    // Do not allow upload/drag insertion to bypass confirmed rendition handling.
    featureSet: ['collections', 'detail-panel', 'advisor', 'dynamic-media'],
  });
  const status = document.querySelector('#status');
  if (status.getAttribute('role') !== 'alert') status.textContent = '';
}

init().catch((error) => {
  const status = document.querySelector('#status');
  status.setAttribute('role', 'alert');
  status.textContent = error.message;
});
