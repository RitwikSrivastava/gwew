import { validateCropRectangle, validateSmartCrops, readSmartCrops } from '../scripts/smart-crops.js';
import { discoverCropRectangles, withCropMetadata } from '../tools/content-advisor/smart-crops.js';
import mountImageCropEditor from '../tools/content-advisor/image-crops.js';
import decorateImage from '../blocks/dm-image/dm-image.js';
import mountPanel from '../tools/content-advisor/panel.js';
import mountVideoConfigurator from '../tools/content-advisor/video.js';
import {
  imageConfigFromUrl, imageRenditionUrl, readImageConfig, validateImageConfig,
} from '../scripts/image-config.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = async (run, message) => {
  try { await run(); } catch { return; }
  throw new Error(message);
};
const waitFor = async (predicate, attempt = 0) => {
  if (predicate()) return;
  if (attempt === 100) throw new Error('Timed out waiting for image editor state.');
  await new Promise((resolve) => { setTimeout(resolve, 10); });
  await waitFor(predicate, attempt + 1);
};
const fixture = document.querySelector('#fixture');
const base = 'https://delivery-example.adobeaemcloud.com/adobe/assets/urn:aaid:aem:test/as/shoes.avif';
const metadata = {
  assetMetadata: { 'tiff:ImageWidth': 741, 'tiff:ImageLength': 414 },
  repositoryMetadata: {
    smartcrops: {
      Small: {
        width: '400',
        height: '400',
        left: '.3873144399460189',
        top: '0',
        normalizedWidth: '.5587044534412956',
        normalizedHeight: '1',
      },
      Medium: {
        width: '700',
        height: '525',
        left: '.12685560053981107',
        top: '0',
        normalizedWidth: '.7449392712550608',
        normalizedHeight: '1',
      },
      Large: {
        width: '1260',
        height: '720',
        left: '.005398110661268556',
        top: '0',
        normalizedWidth: '.9784075573549258',
        normalizedHeight: '1',
      },
    },
  },
};
const fetchMetadata = async () => Response.json(metadata);
const custom = {
  x: 100, y: 50, width: 400, height: 300, sourceWidth: 741, sourceHeight: 414,
};
const block = (href, crops) => {
  const node = document.createElement('div');
  node.className = 'dm-image variant';
  node.dataset.blockIndex = '42';
  const row = document.createElement('div');
  const cell = document.createElement('div');
  const link = document.createElement('a');
  link.href = href;
  link.textContent = href;
  link.dataset.imageId = 'retained';
  cell.append(link);
  row.append(cell);
  node.append(row);
  const markup = withCropMetadata(node, null, crops);
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  return doc.body.firstElementChild;
};
const passed = [];
try {
  const discovered = await discoverCropRectangles(`${base}?smartcrop=Small&quality=80`, async (url, options) => {
    assert(url.endsWith('/urn:aaid:aem:test/metadata'), 'Metadata URL drops rendition commands');
    assert(options.credentials === 'omit' && options.redirect === 'error', 'Metadata fetch omits credentials and redirects');
    return Response.json(metadata);
  });
  assert(discovered.sourceWidth === 741 && discovered.sourceHeight === 414, 'Original metadata dimensions');
  assert(discovered.crops[0].crop.x === 287 && discovered.crops[0].crop.width === 414, 'Normalized rectangle converted to original pixels');
  await rejects(() => discoverCropRectangles(base.replace('https:', 'http:'), fetchMetadata), 'Reject HTTP metadata source');
  await rejects(() => discoverCropRectangles(base.replace('https://', 'https://user:pass@'), fetchMetadata), 'Reject URL credentials');
  await rejects(() => discoverCropRectangles(base, async () => Response.json({
    ...metadata, repositoryMetadata: { smartcrops: { Bad: { ...metadata.repositoryMetadata.smartcrops.Small, left: '.9' } } },
  })), 'Reject out-of-bounds metadata');
  await rejects(() => discoverCropRectangles(base, async () => Response.json({
    ...metadata, assetMetadata: { 'tiff:ImageWidth': 0, 'tiff:ImageLength': 414 },
  })), 'Reject absent original dimensions');
  passed.push('Metadata URL, original-pixel conversion, untrusted URL and metadata validation');

  await Promise.all([
    { ...custom, x: -1 }, { ...custom, width: 0 }, { ...custom, x: NaN },
    { ...custom, width: Infinity }, { ...custom, x: 0.5 }, { ...custom, y: 200 },
    { ...custom, sourceWidth: 400 },
  ].map((crop) => rejects(() => validateCropRectangle(crop), 'Reject invalid crop rectangle')));
  const saved = discovered.crops.map(({ crop, ...entry }) => entry);
  saved[0].crop = custom;
  assert(validateSmartCrops(saved)[0].crop.x === 100, 'Custom rectangle survives validation');
  const authored = block(`${base}?quality=82&foo=a%2Bb&foo=c&crop=1,2,3,4&smartcrop=old`, saved);
  assert(authored.classList.contains('variant') && !authored.hasAttribute('data-block-index'), 'Variants retained and editor indexes removed');
  const roundtrip = readSmartCrops(authored.cloneNode(true));
  assert(roundtrip[0].crop.sourceWidth === 741 && roundtrip[1].crop === undefined, 'Crop JSON roundtrip preserves custom and untouched entries');
  fixture.append(authored);
  decorateImage(authored);
  const img = authored.querySelector('img');
  const small = new URL(img.src);
  assert(small.searchParams.get('crop') === '100,50,400,300' && !small.searchParams.has('smartcrop'), 'Custom crop uses pixel crop, not smartcrop');
  const narrow = block(base, [{ ...saved[0], crop: { ...custom, width: 123 } }]);
  decorateImage(narrow);
  assert(new URL(narrow.querySelector('img').src).searchParams.get('width') === '123', 'Custom rectangle pixel width caps output below target and responsive widths');
  assert(img.src.includes('quality=82&foo=a%2Bb&foo=c'), 'Raw duplicate and encoded modifiers preserved');
  assert(img.dataset.imageId === 'retained', 'Image instrumentation retained');
  const medium = new URL(authored.querySelectorAll('source')[1].srcset);
  assert(medium.searchParams.get('smartcrop') === 'Medium', 'Uncustomized responsive crop remains named');
  const scene7 = block('https://example.scene7.com/is/image/company/shoes', saved);
  decorateImage(scene7);
  assert(scene7.querySelector('img').src.includes('/shoes:Small?wid=400'), 'Scene7 behavior remains unchanged');
  const preset = block(`${base}?preset=Hero&quality=80`, saved);
  decorateImage(preset);
  assert(new URL(preset.querySelector('img').src).searchParams.get('preset') === 'Hero'
    && !new URL(preset.querySelector('img').src).searchParams.has('crop'), 'Preset selection remains unchanged');
  passed.push('Rectangle bounds, JSON roundtrip, responsive overrides, modifiers, instrumentation, Scene7, presets');

  await Promise.all([
    [], null, { brightness: 101 }, { brightness: '20' }, { rotate: 45 },
    { flip: 'lr' }, { fit: 'stretch' }, { opacity: -1 }, { blur: 1.5 },
    { tint: 'red&src=other' }, { layers: 'other' },
    { containerFit: 'fill' }, { containerFit: 'cover; color:red' },
  ].map((value) => rejects(() => validateImageConfig(value), 'Reject unsafe image configuration')));
  const config = {
    brightness: 25, contrast: -10, saturation: -100, rotate: 90, fit: 'contain', opacity: 60,
  };
  const configBlock = new DOMParser().parseFromString(
    withCropMetadata(block(`${base}?brightness=5&foo=a%2Bb&foo=c`, saved), null, saved, config),
    'text/html',
  ).body.firstElementChild;
  assert(readImageConfig(configBlock.cloneNode(true)).brightness === 25, 'Image settings roundtrip independently of crop metadata');
  decorateImage(configBlock);
  const configuredMobile = new URL(configBlock.querySelector('img').src);
  assert(
    configuredMobile.searchParams.get('brightness') === '25'
    && configuredMobile.searchParams.getAll('brightness').length === 1
    && configuredMobile.searchParams.get('saturation') === '-100'
    && configuredMobile.searchParams.get('transparency') === '40'
    && configuredMobile.searchParams.get('width') === '300'
    && configuredMobile.searchParams.get('height') === '300'
    && configBlock.querySelector('img').src.includes('foo=a%2Bb&foo=c')
    && !configBlock.textContent.includes('Image Config'),
    'Responsive delivery applies settings, rotated crop width caps, frame dimensions and raw modifiers without visible JSON',
  );
  const defaultsUrl = imageRenditionUrl(`${base}?brightness=15&contrast=2&colorize=ff0000,autobrightness,50&quality=85`, 320, null, {});
  assert(
    !new URL(defaultsUrl).searchParams.has('brightness')
    && !new URL(defaultsUrl).searchParams.has('colorize')
    && new URL(defaultsUrl).searchParams.get('quality') === '85',
    'Explicit reset removes managed commands instead of sending neutral transforms or deleting delivery settings',
  );
  assert(
    imageConfigFromUrl(`${base}?brightness=35&transparency=25&flip=h`).opacity === 75,
    'Existing supported URL settings initialize the configurator without changing semantics',
  );
  await rejects(
    () => imageRenditionUrl(`${base}?preset=Hero`, 320, null, { brightness: 25 }),
    'Custom settings cannot silently compete with an image preset',
  );
  const unsupportedConfig = new DOMParser().parseFromString(
    withCropMetadata(block('https://example.com/image.jpg', []), null, [], config),
    'text/html',
  ).body.firstElementChild;
  await rejects(
    () => decorateImage(unsupportedConfig),
    'Image configuration on an unknown delivery API fails rather than silently ignoring settings',
  );
  passed.push('Image configuration validation, JSON persistence, responsive transforms, resets, raw modifier preservation and preset precedence');

  const root = document.createElement('div');
  fixture.append(root);
  const editor = mountImageCropEditor(root, { fetchMetadata });
  editor.show(true);
  assert(await editor.load(base, saved), 'Editor loads delivered metadata');
  assert(editor.read()[0].crop.x === 100, 'Saved custom rectangle retained on load');
  const x = root.querySelector('[name="x"]');
  const width = root.querySelector('[name="width"]');
  await x.updateComplete;
  x.value = 120;
  x.dispatchEvent(new Event('input'));
  assert(editor.read()[0].crop.x === 120, 'Spectrum coordinate controls update original-pixel override');
  width.value = 9999;
  width.dispatchEvent(new Event('input'));
  await rejects(() => editor.read(), 'Out-of-bounds coordinate edits block saving');
  root.querySelector('[data-action="revert-crop"]').click();
  assert(!editor.read()[0].crop, 'Revert removes override and restores delivered named crop');
  passed.push('Spectrum coordinate editing, invalid edits blocked, revert, stale editor cleared');

  const addCrop = root.querySelector('[data-action="add-crop"]');
  const createCrop = root.querySelector('[data-action="create-crop"]');
  const newCrop = root.querySelector('.image-crop-new');
  addCrop.click();
  assert(
    !editor.ready && !newCrop.hidden && root.querySelector('#image-crop-name').disabled,
    'Add opens a crop form and prevents saving or switching crops before finishing',
  );
  await rejects(() => editor.read(), 'An unfinished new crop cannot be silently discarded by saving');
  root.querySelector('[name="cropName"]').value = 'Small';
  createCrop.click();
  assert(
    !newCrop.hidden && root.querySelector('[name="cropName"]').invalid,
    'A duplicate crop name is rejected without replacing the existing crop',
  );
  root.querySelector('[name="cropName"]').value = 'Banner <local>';
  root.querySelector('[name="targetWidth"]').value = NaN;
  createCrop.click();
  assert(
    !newCrop.hidden && root.querySelector('[name="targetWidth"]').invalid,
    'Invalid target dimensions cannot create a crop',
  );
  root.querySelector('[name="targetWidth"]').value = 960;
  root.querySelector('[name="targetHeight"]').value = 540;
  createCrop.click();
  const added = editor.read();
  assert(
    editor.ready && newCrop.hidden && added.length === 4
    && added[3].name === 'Banner <local>' && added[3].width === 960
    && added[3].aspectRatio.height === 540 && added[3].crop.x === 287
    && !added[0].crop && !root.querySelector('local'),
    'A new named crop preserves delivered entries, clones the current rectangle, and treats its name as text',
  );
  [['x', 100], ['y', 50], ['width', 400], ['height', 300]].forEach(([key, value]) => {
    const control = root.querySelector(`[name="${key}"]`);
    control.value = value;
    control.dispatchEvent(new Event('input'));
  });
  const localCrops = editor.read();
  const localBlock = block(base, localCrops);
  decorateImage(localBlock);
  const localDesktop = new URL(localBlock.querySelector('source').srcset);
  assert(
    localDesktop.searchParams.get('crop') === '100,50,400,300'
    && !localDesktop.searchParams.has('smartcrop'),
    'Added crops roundtrip through block JSON and participate in responsive pixel-crop delivery',
  );
  const cropPicker = root.querySelector('#image-crop-name');
  cropPicker.value = 'Small';
  cropPicker.dispatchEvent(new Event('change'));
  assert(
    root.querySelector('[name="x"]').value === 287
    && root.querySelector('[data-action="revert-crop"]').disabled,
    'Editing an added crop does not mutate the delivered crop it started from',
  );
  addCrop.click();
  root.querySelector('[name="cropName"]').value = 'Cancelled crop';
  root.querySelector('[data-action="cancel-crop"]').click();
  assert(
    editor.ready && editor.read().length === 4,
    'Cancelling an addition retains all existing and previously added drafts',
  );
  assert(
    await editor.load(base, localCrops) && editor.read()[3].crop.x === 100,
    'Saved block-local crops reopen even though their names are absent from asset metadata',
  );
  addCrop.click();
  editor.clear();
  assert(newCrop.hidden && addCrop.disabled, 'Clearing the editor also clears an unfinished crop addition');
  await rejects(() => editor.read(), 'Cleared editor cannot save stale crops');
  const emptyRoot = document.createElement('div');
  fixture.append(emptyRoot);
  const emptyEditor = mountImageCropEditor(emptyRoot, {
    fetchMetadata: async () => Response.json({ ...metadata, repositoryMetadata: {} }),
  });
  assert(
    await emptyEditor.load(base, [], { fit: 'contain' }) && !emptyEditor.read().length,
    'Valid image dimensions permit custom crops even without delivered Smart Crops',
  );
  const originalPreview = emptyRoot.querySelector('.image-settings-preview img');
  await waitFor(() => originalPreview.getAttribute('src'));
  assert(
    !new URL(originalPreview.src).searchParams.has('height')
    && !new URL(originalPreview.src).searchParams.has('smartcrop')
    && emptyRoot.querySelector('.image-settings-preview-context').textContent === 'Preview uses the original image without a crop.',
    'Without a selected crop, Adjust previews the original image without inventing a frame ratio',
  );
  emptyRoot.querySelector('[data-action="add-crop"]').click();
  emptyRoot.querySelector('[name="cropName"]').value = 'First crop';
  emptyRoot.querySelector('[data-action="create-crop"]').click();
  assert(
    emptyEditor.read()[0].crop.width === 741 && emptyEditor.read()[0].crop.height === 414,
    'The first custom crop starts from the full original image',
  );
  passed.push('Adding custom crops, name/dimension validation, cancellation, draft safety, JSON persistence, responsive delivery, empty metadata');

  const settingsRoot = document.createElement('div');
  fixture.append(settingsRoot);
  const settingsEditor = mountImageCropEditor(settingsRoot, { fetchMetadata });
  settingsEditor.show(true);
  await settingsEditor.load(base, []);
  const imageTabs = settingsRoot.querySelector('sp-tabs');
  const cropPanel = settingsRoot.querySelector('sp-tab-panel[value="crop"]');
  const imagePanel = settingsRoot.querySelector('sp-tab-panel[value="image"]');
  const sharedPreview = settingsRoot.querySelector('.image-settings-preview');
  await imageTabs.updateComplete;
  assert(
    imageTabs.selected === 'image'
    && getComputedStyle(cropPanel).display === 'none' && getComputedStyle(imagePanel).display !== 'none'
    && [...imageTabs.querySelectorAll('sp-tab')].map((tab) => tab.label).join(',') === 'Image,Crops'
    && sharedPreview.parentElement === imageTabs.parentElement
    && sharedPreview.compareDocumentPosition(imageTabs) === Node.DOCUMENT_POSITION_FOLLOWING
    && !settingsRoot.querySelector('[name="fit"]'),
    'Image opens first, Crops is second, and the shared output preview sits above both without legacy delivery fitting controls',
  );
  settingsRoot.querySelector('[data-action="rotate-right"]').click();
  assert(settingsEditor.readConfig().rotate === 90, 'Rotate right turns the image clockwise by 90 degrees');
  settingsRoot.querySelector('[data-action="rotate-left"]').click();
  assert(!settingsEditor.readConfig().rotate, 'Rotate left restores the original orientation without a neutral modifier');
  const flipHorizontal = settingsRoot.querySelector('[data-action="flip-h"]');
  const flipVertical = settingsRoot.querySelector('[data-action="flip-v"]');
  flipHorizontal.click();
  flipVertical.click();
  assert(
    settingsEditor.readConfig().flip === 'hv'
    && flipHorizontal.getAttribute('aria-pressed') === 'true'
    && flipVertical.getAttribute('aria-pressed') === 'true',
    'Horizontal and vertical flip buttons combine and expose their selected states',
  );
  flipHorizontal.click();
  assert(settingsEditor.readConfig().flip === 'v', 'Turning off horizontal flip preserves vertical flip');
  flipVertical.click();
  assert(!settingsEditor.readConfig().flip, 'Turning off both flips restores the original image');
  const originalCrops = JSON.stringify(settingsEditor.read());
  const previewImage = settingsRoot.querySelector('.image-settings-preview img');
  await waitFor(() => previewImage.src && new URL(previewImage.src).searchParams.get('smartcrop') === 'Small');
  const fitInside = settingsRoot.querySelector('[data-container-fit="contain"]');
  const fillContainer = settingsRoot.querySelector('[data-container-fit="cover"]');
  const cropPreviewUrl = previewImage.src;
  fillContainer.click();
  assert(
    fillContainer.checked && !fitInside.checked && settingsEditor.readConfig().containerFit === 'cover',
    'Fit and Fill are native mutually exclusive choices, persisted separately from delivery fitting',
  );
  await waitFor(() => previewImage.style.objectFit === 'cover');
  assert(previewImage.src === cropPreviewUrl, 'Container fitting updates the shared preview without changing delivery dimensions');
  fitInside.click();
  await waitFor(() => previewImage.style.objectFit === 'contain');
  assert(fitInside.checked && !fillContainer.checked, 'Selecting Fit deselects Fill');
  const saturation = settingsRoot.querySelector('[data-image-setting="saturation"]');
  const monochrome = settingsRoot.querySelector('[data-action="monochrome"]');
  const toggleMonochrome = (checked) => {
    monochrome.checked = checked;
    monochrome.dispatchEvent(new Event('change'));
  };
  saturation.value = 25;
  saturation.dispatchEvent(new Event('input'));
  toggleMonochrome(true);
  assert(
    settingsEditor.readConfig().saturation === -100
    && saturation.value === -100 && monochrome.checked,
    'Black and white turns on and synchronizes the saturation slider',
  );
  toggleMonochrome(false);
  assert(
    settingsEditor.readConfig().saturation === 25 && saturation.value === 25 && !monochrome.checked,
    'Turning Black and white off restores the previous draft saturation',
  );
  toggleMonochrome(true);
  settingsRoot.querySelector('[data-reset-image-setting="saturation"]').click();
  assert(!monochrome.checked && !settingsEditor.readConfig().saturation, 'Resetting saturation turns Black and white off');
  saturation.value = -60;
  saturation.dispatchEvent(new Event('input'));
  saturation.value = -100;
  saturation.dispatchEvent(new Event('input'));
  assert(monochrome.checked, 'Setting saturation to -100 turns the toggle on');
  toggleMonochrome(false);
  assert(
    settingsEditor.readConfig().saturation === -60,
    'Turning off slider-selected monochrome restores its previous colored value',
  );
  settingsRoot.querySelector('[data-reset-image-setting="saturation"]').click();
  assert(
    JSON.stringify(settingsEditor.read()) === originalCrops
    && !settingsRoot.querySelector('#image-preview-screen')
    && settingsRoot.querySelector('.image-settings-preview-context').textContent === 'Previewing crop "Small".',
    'The shared preview uses the selected crop by its actual name without extra screen-size modes',
  );
  const settingsCropPicker = settingsRoot.querySelector('#image-crop-name');
  settingsCropPicker.value = 'Medium';
  settingsCropPicker.dispatchEvent(new Event('change'));
  await waitFor(() => new URL(previewImage.src).searchParams.get('smartcrop') === 'Medium');
  assert(
    JSON.stringify(settingsEditor.read()) === originalCrops
    && settingsRoot.querySelector('.image-settings-preview-context').textContent === 'Previewing crop "Medium".',
    'Changing the crop selection updates the adjustment preview without modifying saved crops',
  );
  assert(imageTabs.selected === 'image', 'Updating the crop preview does not force a tab change');
  settingsCropPicker.value = 'Small';
  settingsCropPicker.dispatchEvent(new Event('change'));
  assert(
    !settingsRoot.querySelector('[name="cropRatio"]')
    && !settingsRoot.querySelector('[name="lockAspectRatio"]')
    && !settingsRoot.querySelector('[name="cropZoom"]')
    && !settingsRoot.querySelector('[name="newCropShape"]')
    && !settingsRoot.querySelector('[data-action="edit-crop-shape"]')
    && !settingsRoot.querySelector('[data-image-view]'),
    'Restored cropping has no extra shape, lock, zoom or view-mode controls',
  );
  const setCoordinate = (name, value) => {
    const control = settingsRoot.querySelector(`[name="${name}"]`);
    control.value = value;
    control.dispatchEvent(new Event('input'));
    control.dispatchEvent(new Event('change'));
  };
  imageTabs.selected = 'crop';
  await imageTabs.updateComplete;
  setCoordinate('width', 160);
  assert(settingsEditor.read()[0].crop.height === 414, 'Width editing is freeform and does not change height');
  setCoordinate('height', 45);
  assert(settingsEditor.read()[0].crop.width === 160, 'Height editing does not change width');
  const brightness = settingsRoot.querySelector('[data-image-setting="brightness"]');
  brightness.value = 35;
  brightness.dispatchEvent(new Event('input'));
  toggleMonochrome(true);
  assert(imageTabs.selected === 'crop', 'Crop edits preserve the active tab');
  imageTabs.selected = 'image';
  await imageTabs.updateComplete;
  assert(
    settingsRoot.querySelector('sp-tab[value="image"]').label === 'Image'
    && settingsRoot.querySelector('sp-tab[value="crop"]').label === 'Crops'
    && getComputedStyle(cropPanel).display === 'none'
    && getComputedStyle(imagePanel).display !== 'none'
    && settingsRoot.querySelector('.image-settings-preview') === sharedPreview,
    'Tab switching changes only the controls and keeps the same shared preview',
  );
  assert(
    settingsEditor.readConfig().brightness === 35 && settingsEditor.readConfig().saturation === -100
    && settingsEditor.read()[0].crop.width === 160,
    'Switching tabs preserves both crop and adjustment drafts',
  );
  await waitFor(() => new URL(previewImage.src).searchParams.get('brightness') === '35');
  assert(
    new URL(previewImage.src).searchParams.get('crop') === '287,0,160,45'
    && !new URL(previewImage.src).searchParams.has('smartcrop'),
    'The shared preview combines the selected crop rectangle and draft image adjustments',
  );
  imageTabs.selected = 'crop';
  await imageTabs.updateComplete;
  assert(
    getComputedStyle(cropPanel).display !== 'none'
    && getComputedStyle(sharedPreview).display !== 'none'
    && sharedPreview.parentElement === imageTabs.parentElement
    && settingsRoot.querySelectorAll('.image-settings-preview').length === 1,
    'The same output preview remains visible above the original-image editor in Crops',
  );
  settingsRoot.querySelector('[data-action="reset-image-settings"]').click();
  assert(
    JSON.stringify(settingsEditor.readConfig()) === '{"containerFit":"contain"}'
    && !monochrome.checked && fitInside.checked && settingsEditor.read()[0].crop.width === 160,
    'Resetting global image settings omits neutral commands without discarding crop edits',
  );
  settingsRoot.querySelector('[data-action="revert-crop"]').click();
  const [restored] = settingsEditor.read();
  assert(
    !restored.crop && !restored.lockAspectRatio && restored.width === 400
    && restored.height === 400 && restored.aspectRatio.width / restored.aspectRatio.height === 1
    && settingsRoot.querySelector('[name="width"]').value === 414
    && settingsRoot.querySelector('[name="height"]').value === 414,
    'Restoring a Smart Crop restores target dimensions, ratio, unlocked state and delivered rectangle together',
  );
  await settingsEditor.load(base, [{
    ...restored, height: 533, aspectRatio: { width: 3, height: 4 }, lockAspectRatio: true,
  }]);
  const restore = settingsRoot.querySelector('[data-action="revert-crop"]');
  assert(!restore.disabled, 'Previously saved ratio-only overrides can still be restored without a custom rectangle');
  setCoordinate('height', 100);
  assert(
    settingsEditor.read()[0].crop.width === 414 && !settingsEditor.read()[0].lockAspectRatio,
    'Legacy locked crops remain freeform when edited, without silently resizing their other dimension',
  );
  restore.click();
  assert(
    settingsEditor.read()[0].height === 400 && !settingsEditor.read()[0].lockAspectRatio,
    'Restoring also repairs ratio-only state left by earlier crop resets',
  );
  await settingsEditor.load(`${base}?preset=Hero`, []);
  assert(
    !settingsEditor.ready && brightness.disabled && monochrome.disabled && fillContainer.disabled
    && settingsRoot.querySelector('[name="x"]').disabled,
    'Preset-driven images clearly disable conflicting manual controls',
  );
  await rejects(() => settingsEditor.readConfig(), 'Preset precedence cannot be bypassed through save');
  await settingsEditor.load(base.replace('aem:test', 'aem:next'), [], { blur: 4 });
  assert(
    settingsEditor.readConfig().blur === 4 && !settingsEditor.readConfig().brightness
    && !settingsEditor.read()[0].lockAspectRatio,
    'Changing sources clears prior settings and lock state',
  );
  await settingsEditor.load(base, [], { brightness: 25, fit: 'contain' });
  assert(
    settingsEditor.readConfig().fit === 'contain'
    && !settingsRoot.querySelector('.image-settings-legacy-fit').hidden
    && !settingsRoot.querySelector('[name="fit"]'),
    'Existing JSON fitting remains saved and explicitly identified without exposing new fitting controls',
  );
  brightness.value = 40;
  brightness.dispatchEvent(new Event('input'));
  assert(settingsEditor.readConfig().fit === 'contain', 'Changing image adjustments preserves saved fitting');
  fillContainer.click();
  settingsRoot.querySelector('[data-action="clear-legacy-fit"]').click();
  await waitFor(() => previewImage.src && new URL(previewImage.src).searchParams.get('brightness') === '40');
  assert(
    settingsEditor.readConfig().brightness === 40 && !settingsEditor.readConfig().fit
    && settingsEditor.readConfig().containerFit === 'cover'
    && settingsRoot.querySelector('.image-settings-legacy-fit').hidden
    && !new URL(previewImage.src).searchParams.has('fit')
    && !new URL(previewImage.src).searchParams.has('height'),
    'Explicitly removing saved fitting keeps adjustments and previews crop proportions without a forced frame',
  );
  const proportionalImage = new DOMParser().parseFromString(
    withCropMetadata(
      block(base, settingsEditor.read()),
      null,
      settingsEditor.read(),
      settingsEditor.readConfig(),
    ),
    'text/html',
  ).body.firstElementChild;
  decorateImage(proportionalImage);
  assert(
    [...proportionalImage.querySelectorAll('source, img')].every((element) => {
      const url = new URL(element.getAttribute('srcset') || element.src);
      return !url.searchParams.has('fit') && !url.searchParams.has('height')
        && !url.searchParams.has('containerFit');
    }),
    'Image adjustments without fitting preserve crop proportions in every responsive rendition',
  );
  await settingsEditor.load(`${base}?fit=crop&height=300`, []);
  assert(settingsEditor.readConfig().fit === 'crop', 'Previously authored URL fitting is retained too');
  settingsRoot.querySelector('[data-action="reset-image-settings"]').click();
  assert(
    !settingsEditor.readConfig().fit && settingsRoot.querySelector('.image-settings-legacy-fit').hidden,
    'Explicit reset removes saved fitting and its compatibility notice',
  );
  await settingsEditor.load(base, [], { saturation: -100, containerFit: 'cover' });
  assert(monochrome.checked && fillContainer.checked, 'Reopening restores the saved toggle and container fitting');
  toggleMonochrome(false);
  assert(!settingsEditor.readConfig().saturation, 'Reopening a monochrome image restores neutral saturation when toggled off');
  passed.push('Image/Crops tab order, persistent combined preview, freeform crops, draft retention, fitting compatibility, explicit reset and preset safety');

  let release;
  let call = 0;
  const raceRoot = document.createElement('div');
  fixture.append(raceRoot);
  const race = mountImageCropEditor(raceRoot, {
    fetchMetadata: () => {
      call += 1;
      if (call === 1) return new Promise((resolve) => { release = resolve; });
      return Promise.resolve(Response.json(metadata));
    },
  });
  const first = race.load(base, saved);
  assert(await race.load(base, []), 'New selection loads');
  release(Response.json(metadata));
  assert(await first === false && !race.read()[0].crop, 'Stale async source cannot replace latest crop state');
  raceRoot.querySelector('[data-action="add-crop"]').click();
  raceRoot.querySelector('[name="cropName"]').value = 'Old asset draft';
  await race.load(base.replace('aem:test', 'aem:next'), []);
  assert(
    raceRoot.querySelector('.image-crop-new').hidden && race.read().length === 3,
    'Switching assets cancels an unfinished crop addition instead of applying it to the next asset',
  );
  const failed = mountImageCropEditor(document.createElement('div'), {
    fetchMetadata: async () => new Response('', { status: 503 }),
  });
  assert(!await failed.load(base, saved), 'Unavailable metadata fails safely');
  await rejects(() => failed.read(), 'Unavailable metadata cannot erase saved crops');
  assert(saved[0].crop.x === 100, 'Input saved crop objects never mutated');
  const changedSource = mountImageCropEditor(document.createElement('div'), {
    fetchMetadata: async () => Response.json({
      ...metadata,
      assetMetadata: { 'tiff:ImageWidth': 1482, 'tiff:ImageLength': 828 },
    }),
  });
  assert(!await changedSource.load(base, saved), 'Changed original dimensions block mismatched saved coordinates');
  await rejects(() => changedSource.read(), 'Changed original dimensions cannot rewrite saved crop coordinates');
  passed.push('Stale async source protection, metadata failure safety, immutable saved overrides');

  const panelRoot = document.createElement('div');
  panelRoot.innerHTML = '<p id="status"></p><div id="selector"></div><footer><sp-button id="choose-asset" hidden>Choose another asset</sp-button><sp-button id="select" disabled>Select</sp-button></footer>';
  fixture.append(panelRoot);
  let subscriber;
  const replacements = [];
  let metadataUnavailable = false;
  let pendingMetadata;
  let deferMetadata = false;
  const snapshotFor = (href, entries) => {
    const destination = block(href, entries);
    destination.dataset.blockIndex = '42';
    return { editable: true, html: `<main>${destination.outerHTML}</main>`, selection: { blockIndex: 0 } };
  };
  const panel = mountPanel({
    root: panelRoot,
    fetchMetadata: () => {
      if (deferMetadata) {
        deferMetadata = false;
        return new Promise((resolve) => { pendingMetadata = resolve; });
      }
      return Promise.resolve(metadataUnavailable
        ? new Response('', { status: 503 }) : Response.json(metadata));
    },
    fetchCrops: async () => Response.json({
      items: saved.map(({
        name, width: targetWidth, height, aspectRatio,
      }) => ({
        name, dimensions: { width: targetWidth, height }, aspectRatio,
      })),
    }),
    resolveSelection: (asset) => {
      if (!asset.approved) throw new Error('This asset is not approved.');
      return { href: base, alt: 'Replacement', isImage: true };
    },
    actions: {
      subscribeLiveDocument(callback) { subscriber = callback; },
      sendHTML(html, options) {
        replacements.push({ html, options });
        return Promise.resolve({ ok: true });
      },
    },
  });
  const snapshot = snapshotFor(base, saved);
  subscriber(snapshot);
  await waitFor(() => !panelRoot.querySelector('#select').disabled);
  assert(panelRoot.querySelector('#selector').hidden && panelRoot.querySelector('#select').textContent === 'Save image settings', 'Layout image selection opens image settings instead of picker');
  const panelX = panelRoot.querySelector('[name="x"]');
  panelX.value = 180;
  panelX.dispatchEvent(new Event('input'));
  await panel.handleSelection([]);
  const updated = replacements[0];
  assert(updated.options.replace && updated.options.expected.html === snapshot.html
    && updated.options.expected.blockIndex === 0, 'Crop save uses guarded atomic replacement');
  const updatedBlock = new DOMParser().parseFromString(updated.html, 'text/html').body.firstElementChild;
  assert(readSmartCrops(updatedBlock)[0].crop.x === 180
    && updatedBlock.querySelector('a').dataset.imageId === 'retained', 'Crop save retains original image, variants, and instrumentation');
  subscriber({ ...snapshot, editable: false });
  await panel.handleSelection([]);
  assert(replacements.length === 1 && panelRoot.querySelector('#select').disabled, 'Loss of edit permission blocks crop save');
  subscriber(snapshot);
  panelRoot.querySelector('#choose-asset').click();
  assert(!panelRoot.querySelector('#selector').hidden, 'Choose another asset returns to approved picker');
  await panel.handleSelection([{ approved: false }]);
  assert(replacements.length === 1, 'Image crop editor cannot bypass new-asset approval gate');
  await panel.handleSelection([{ approved: true }]);
  const sameAssetBlock = new DOMParser().parseFromString(replacements[1].html, 'text/html').body.firstElementChild;
  assert(readSmartCrops(sameAssetBlock)[0].crop.x === 100, 'Selecting a rendition of the same asset retains saved overrides');
  panelRoot.querySelector('#choose-asset').click();
  await waitFor(() => !panelRoot.querySelector('#select').disabled);
  metadataUnavailable = true;
  subscriber(snapshotFor(base.replace('aem:test', 'aem:unavailable'), saved));
  await waitFor(() => panelRoot.querySelector('.image-crop-editor [role="alert"]'));
  await panel.handleSelection([]);
  assert(replacements.length === 2 && panelRoot.querySelector('#select').disabled, 'Unavailable metadata never saves an empty crop list');
  metadataUnavailable = false;
  deferMetadata = true;
  subscriber(snapshotFor(base.replace('aem:test', 'aem:slow'), saved));
  const different = saved.map((crop) => ({ ...crop }));
  different[0] = { ...different[0], crop: { ...custom, x: 210 } };
  const latest = snapshotFor(base.replace('aem:test', 'aem:latest'), different);
  subscriber(latest);
  await waitFor(() => !panelRoot.querySelector('#select').disabled);
  pendingMetadata(Response.json(metadata));
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  await panel.handleSelection([]);
  const latestBlock = new DOMParser().parseFromString(replacements[2].html, 'text/html').body.firstElementChild;
  assert(replacements[2].options.expected.html === latest.html
    && readSmartCrops(latestBlock)[0].crop.x === 210, 'Stale metadata response cannot save another selected source');
  passed.push('EW Layout image editor, atomic guarded save, picker return, approval and permission gates, same-source overrides, async source safety');

  const refreshRoot = document.createElement('div');
  refreshRoot.innerHTML = '<p id="status"></p><div id="selector"></div><footer><sp-button id="choose-asset" hidden>Choose another asset</sp-button><sp-button id="select" disabled>Select</sp-button></footer>';
  fixture.append(refreshRoot);
  const refreshBlock = block(base, saved);
  refreshBlock.dataset.blockIndex = '42';
  const authoredImage = document.createElement('img');
  authoredImage.src = base;
  authoredImage.dataset.imageIndex = '27';
  authoredImage.dataset.imageVersion = 'before';
  refreshBlock.querySelector('a').replaceWith(authoredImage);
  let hostSnapshot = { ...snapshot, html: `<main>${refreshBlock.outerHTML}</main>` };
  let subscriptions = 0;
  let metadataLoads = 0;
  const refreshedSaves = [];
  // eslint-disable-next-line import/no-unresolved -- Exercise EW's actual hosted SDK.
  const { createHostActions } = await import('https://da.live/nx/utils/sdk.js');
  const refreshChannel = new MessageChannel();
  refreshChannel.port1.onmessage = ({ data }) => {
    if (data.action === 'subscribeLiveDocument') {
      subscriptions += 1;
      refreshChannel.port1.postMessage({ action: 'liveDocument', ...hostSnapshot });
    }
    if (data.action === 'sendHTML') {
      const { html, ...options } = data.details;
      const ok = hostSnapshot.editable && options.expected.html === hostSnapshot.html
        && options.expected.blockIndex === hostSnapshot.selection.blockIndex;
      if (ok) refreshedSaves.push({ html, options });
      refreshChannel.port1.postMessage({
        action: 'sdkResponse',
        requestId: data.requestId,
        result: ok ? { ok: true, ...hostSnapshot } : { ok: false, error: 'STALE_LIVE' },
      });
    }
  };
  const refreshPanel = mountPanel({
    root: refreshRoot,
    fetchMetadata: async () => { metadataLoads += 1; return Response.json(metadata); },
    resolveSelection: () => { throw new Error('Existing images do not need reselection'); },
    actions: createHostActions({
      port: refreshChannel.port2, capabilities: { sendHTMLReplace: 1 },
    }),
  });
  await waitFor(() => !refreshRoot.querySelector('#select').disabled);
  const draftX = refreshRoot.querySelector('[name="x"]');
  draftX.value = 180;
  draftX.dispatchEvent(new Event('input'));
  const draftBrightness = refreshRoot.querySelector('[data-image-setting="brightness"]');
  draftBrightness.value = 25;
  draftBrightness.dispatchEvent(new Event('input'));
  refreshRoot.querySelector('[data-container-fit="cover"]').click();
  const draftMonochrome = refreshRoot.querySelector('[data-action="monochrome"]');
  draftMonochrome.checked = true;
  draftMonochrome.dispatchEvent(new Event('change'));
  refreshRoot.querySelector('[data-action="add-crop"]').click();
  assert(refreshRoot.querySelector('#select').disabled, 'Pending crop creation disables the panel save action');
  refreshRoot.querySelector('[name="cropName"]').value = 'Local Banner';
  refreshRoot.querySelector('[name="targetWidth"]').value = 960;
  refreshRoot.querySelector('[name="targetHeight"]').value = 540;
  refreshRoot.querySelector('[data-action="create-crop"]').click();
  authoredImage.classList.add('ProseMirror-selectednode');
  authoredImage.dataset.imageVersion = 'after';
  refreshBlock.dataset.blockIndex = '60';
  hostSnapshot = { ...hostSnapshot, html: `<main><p>Unrelated edit</p>${refreshBlock.outerHTML}</main>` };
  await refreshPanel.handleSelection([]);
  assert(
    subscriptions === 2 && refreshedSaves.length === 1 && metadataLoads === 1,
    'Saving refreshes the SDK snapshot without reloading the same image or discarding its draft',
  );
  const refreshedBlock = new DOMParser().parseFromString(refreshedSaves[0].html, 'text/html').body.firstElementChild;
  const refreshedCrops = readSmartCrops(refreshedBlock);
  const refreshedConfig = readImageConfig(refreshedBlock);
  assert(
    refreshedCrops[0].crop.x === 180
    && refreshedCrops[3].name === 'Local Banner' && refreshedCrops[3].crop.x === 180
    && refreshedConfig.brightness === 25
    && refreshedConfig.containerFit === 'cover'
    && refreshedConfig.saturation === -100
    && refreshedSaves[0].options.expected.html === hostSnapshot.html,
    'Fresh guarded saves retain edited rectangles and added crops across selection-only and unrelated changes',
  );
  authoredImage.alt = 'Changed by another editor';
  hostSnapshot = { ...hostSnapshot, html: `<main>${refreshBlock.outerHTML}</main>` };
  await refreshPanel.handleSelection([]);
  assert(
    refreshedSaves.length === 1 && refreshRoot.querySelector('#status').textContent.includes('changed'),
    'A real concurrent edit to the target image is rejected before replacement',
  );
  await waitFor(() => !refreshRoot.querySelector('#select').disabled);
  hostSnapshot = { ...hostSnapshot, editable: false };
  await refreshPanel.handleSelection([]);
  assert(
    refreshedSaves.length === 1 && refreshRoot.querySelector('#select').disabled,
    'Permission loss during snapshot refresh cannot save crop changes',
  );
  refreshChannel.port1.close();
  refreshChannel.port2.close();
  passed.push('Fresh SDK snapshots preserve crop drafts and concurrency/permission protections');

  const imageStyles = document.createElement('link');
  imageStyles.rel = 'stylesheet';
  imageStyles.href = '../blocks/dm-image/dm-image.css';
  await new Promise((resolve, reject) => {
    imageStyles.onload = resolve;
    imageStyles.onerror = reject;
    document.head.append(imageStyles);
  });
  const layoutImages = [];
  try {
    await Promise.all(['contain', 'cover'].map(async (containerFit) => {
      const layoutBlock = new DOMParser().parseFromString(withCropMetadata(block(base, saved), null, saved, { containerFit }), 'text/html').body.firstElementChild;
      decorateImage(layoutBlock);
      assert(
        layoutBlock.dataset.containerFit === containerFit
        && [...layoutBlock.querySelectorAll('source, img')].every((element) => {
          const url = new URL(element.getAttribute('srcset') || element.src);
          return !url.searchParams.has('containerFit') && !url.searchParams.has('fit')
            && !url.searchParams.has('height') && (url.searchParams.has('crop') || url.searchParams.has('smartcrop'));
        }),
        'Container fitting preserves responsive crop boundaries without introducing delivery frame commands',
      );
      layoutBlock.style.cssText = 'width:240px;height:120px';
      layoutImages.push(layoutBlock);
      fixture.append(layoutBlock);
      layoutBlock.querySelectorAll('source').forEach((source) => source.remove());
      const layoutImage = layoutBlock.querySelector('img');
      layoutImage.loading = 'eager';
      await new Promise((resolve, reject) => {
        layoutImage.onload = resolve;
        layoutImage.onerror = reject;
        layoutImage.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect width="100" height="100" fill="green"/%3E%3C/svg%3E';
      });
      assert(
        getComputedStyle(layoutImage).objectFit === containerFit
        && layoutImage.getBoundingClientRect().width === 240
        && layoutImage.getBoundingClientRect().height === 120,
        `Explicit ${containerFit} frame: ${getComputedStyle(layoutImage).objectFit}, ${layoutImage.getBoundingClientRect().width}x${layoutImage.getBoundingClientRect().height}`,
      );
      layoutBlock.style.height = '';
      layoutBlock.style.aspectRatio = '2';
      assert(
        layoutBlock.getBoundingClientRect().height === 120
        && layoutImage.getBoundingClientRect().height === 120,
        'An aspect-ratio layout also defines the fitting frame without authoring dimensions',
      );
      layoutBlock.style.aspectRatio = '';
      assert(
        layoutBlock.getBoundingClientRect().height === 240
        && layoutImage.getBoundingClientRect().height === 240,
        "Without a fixed frame, Fit and Fill preserve the crop's natural automatic height",
      );
    }));
  } finally {
    layoutImages.forEach((image) => image.remove());
  }
  passed.push('Exclusive container fitting, reversible monochrome, JSON saves/reopen, fixed/aspect-ratio frames and unchanged automatic height');
  const panelStyles = document.createElement('link');
  panelStyles.rel = 'stylesheet';
  panelStyles.href = '../tools/content-advisor/content-advisor.css';
  await new Promise((resolve, reject) => {
    panelStyles.onload = resolve;
    panelStyles.onerror = reject;
    document.head.append(panelStyles);
  });
  const layoutRoot = document.createElement('div');
  layoutRoot.className = 'content-advisor';
  layoutRoot.style.cssText = 'width:320px;height:900px';
  layoutRoot.innerHTML = '<section id="video-configurator" hidden></section>';
  fixture.append(layoutRoot);
  try {
    mountVideoConfigurator(layoutRoot);
    const fixedEditor = mountImageCropEditor(layoutRoot, { fetchMetadata });
    fixedEditor.show(true);
    await fixedEditor.load(base, saved);
    const fixedSection = layoutRoot.querySelector('.image-crop-editor');
    const fixedPreview = fixedSection.querySelector('.image-settings-preview');
    const scrollingTabs = fixedSection.querySelector('sp-tabs');
    const headingStyle = (selector) => {
      const style = getComputedStyle(layoutRoot.querySelector(selector));
      return ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'marginTop', 'marginBottom']
        .map((property) => style[property]).join(',');
    };
    assert(
      headingStyle('.image-crop-editor > h2') === headingStyle('#video-configurator > h2'),
      'Video and image configurator headings have matching typography and spacing',
    );
    const previewTop = fixedPreview.getBoundingClientRect().top;
    scrollingTabs.scrollTop = 200;
    assert(
      scrollingTabs.scrollTop > 0 && fixedSection.scrollTop === 0
      && fixedPreview.getBoundingClientRect().top === previewTop,
      'Only the controls scroll; the shared preview stays fixed above them',
    );
    layoutRoot.style.height = '400px';
    assert(
      getComputedStyle(fixedPreview).display === 'none' && scrollingTabs.clientHeight >= 120,
      'Short panels hide the preview and retain usable control space',
    );
    layoutRoot.style.height = '900px';
    assert(getComputedStyle(fixedPreview).display !== 'none', 'The same preview returns when panel height increases');
  } finally {
    layoutRoot.remove();
    panelStyles.remove();
  }
  passed.push('Matching configurator headings, fixed preview, independently scrolling controls and short-panel hiding/restoration');
  const hitTarget = document.createElement('div');
  hitTarget.className = 'dm-image';
  hitTarget.style.cssText = 'position:fixed;left:0;top:0;width:40px;height:40px;z-index:2147483647';
  hitTarget.innerHTML = '<picture><img width="40" height="40" style="height:40px" alt=""></picture>';
  document.body.append(hitTarget);
  try {
    assert(
      document.elementFromPoint(20, 20).closest('picture'),
      'Published DM Images retain ordinary image pointer interaction',
    );
    document.body.classList.add('quick-edit');
    assert(
      document.elementFromPoint(20, 20) === hitTarget,
      'EW Layout clicks target the DM Image block rather than an unresolvable plain-link image',
    );
    hitTarget.classList.remove('dm-image');
    assert(
      document.elementFromPoint(20, 20).closest('picture'),
      'Ordinary images outside DM Image retain inline selection in EW',
    );
  } finally {
    document.body.classList.remove('quick-edit');
    hitTarget.remove();
    imageStyles.remove();
  }
  passed.push('Layout block hit-testing without changing published or ordinary image interaction');
  document.body.dataset.result = 'passed';
  document.querySelector('#results').textContent = `Passed ${passed.length} image crop regression groups:\n${passed.join('\n')}`;
} catch (error) {
  document.body.dataset.result = 'failed';
  document.querySelector('#results').textContent = `${passed.join('\n')}\nFAIL: ${error.stack || error.message}`;
}
