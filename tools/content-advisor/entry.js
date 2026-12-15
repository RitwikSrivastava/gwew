/* eslint-disable import/no-unresolved -- EW hosts these browser ES modules. */
import mountPanel from './panel.js';
import loadRepositoryConfig from './config.js';
import { resolveAssetSelection } from './selection.js';
import { setTypes } from '../../scripts/dm-sets.js';

function contextFilterSchema(context) {
  const types = {
    image: [{ label: 'Images', value: 'image/*' }],
    video: [{ label: 'Videos', value: 'video/*' }],
    set: Object.values(setTypes).map(({ label, mime }) => ({ label: `${label}s`, value: mime })),
  };
  const options = Object.values(types).flat();
  const defaults = ['image', 'video'].includes(context) ? types[context] : options;
  const schema = [{
    header: 'File Type',
    groupKey: 'FileTypeGroup',
    fields: [{
      element: 'checkbox',
      name: 'type',
      defaultValue: defaults.map(({ value }) => value),
      options,
    }],
  }];
  if (context === 'set') {
    schema.push({
      header: 'Dynamic Media',
      groupKey: 'DynamicMediaGroup',
      fields: [{
        element: 'checkbox',
        name: 'scene7PublishStatus',
        defaultValue: [],
        options: [{ label: 'Published', value: 'PublishComplete' }],
      }],
    });
  }
  return schema;
}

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
  let pickerContext = 'all';
  let renderPicker;
  const panel = mountPanel({
    actions,
    insertAsLink: config.insertAsLink,
    resolveSelection: (asset) => resolveAssetSelection(asset, config),
    onContextChange(nextContext) {
      pickerContext = nextContext;
      renderPicker?.();
    },
  });
  const selectors = await loadSelector();
  const status = document.querySelector('#status');
  let revision = 0;
  renderPicker = async () => {
    revision += 1;
    const current = revision;
    const props = buildAssetSelectorProps({
      imsToken: token,
      repoConfig: {
        ...config,
        approvedOnly: config.approvedOnly && ['image', 'video'].includes(pickerContext),
      },
      filterSchema: contextFilterSchema(pickerContext),
      handleSelection: (assets) => {
        if (current === revision) return panel.handlePickerSelection(assets);
        return undefined;
      },
    });
    try {
      await selectors.renderAssetSelector(document.querySelector('#selector'), {
        ...props,
        // The hosted helper also adds read-only approval filters; keep browsing editable.
        filterSchema: props.filterSchema.map((group) => ({
          ...group,
          fields: group.fields.map((field) => ({
            ...field,
            readOnly: false,
            options: field.options?.map((option) => ({ ...option, readOnly: false })),
          })),
        })),
        // Reset the SDK's initialized query state when the block's asset type changes.
        key: pickerContext,
        version: 'PR-2345-e2d1640795f9508abf4a348c567f2f4cc1d0a464',
        // Embed without the SDK dialog's focus containment alongside the EW editor.
        noWrap: true,
        rail: false,
        handleAssetSelection: (assets) => {
          if (current === revision) panel.handleAssetSelection(assets);
        },
        selectionType: 'single',
        rememberState: false,
        hideRepositorySwitcher: true,
        // Do not allow upload/drag insertion to bypass confirmed rendition handling.
        featureSet: ['collections', 'detail-panel', 'advisor', 'dynamic-media'],
      });
    } catch (error) {
      if (current !== revision) return;
      status.setAttribute('role', 'alert');
      status.textContent = error.message;
    }
  };
  await renderPicker();
  if (status.getAttribute('role') !== 'alert') status.textContent = '';
}

init().catch((error) => {
  const status = document.querySelector('#status');
  status.setAttribute('role', 'alert');
  status.textContent = error.message;
});
