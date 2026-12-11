import { validateCropRectangle, validateSmartCrops, readSmartCrops } from '../scripts/smart-crops.js';
import { discoverCropRectangles, withCropMetadata } from '../tools/content-advisor/smart-crops.js';
import mountImageCropEditor from '../tools/content-advisor/image-crops.js';
import decorateImage from '../blocks/dm-image/dm-image.js';
import mountPanel from '../tools/content-advisor/panel.js';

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
  root.querySelector('sp-button').click();
  assert(!editor.read()[0].crop, 'Revert removes override and restores delivered named crop');
  editor.clear();
  await rejects(() => editor.read(), 'Cleared editor cannot save stale crops');
  passed.push('Spectrum coordinate editing, invalid edits blocked, revert, stale editor cleared');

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
  assert(panelRoot.querySelector('#selector').hidden && panelRoot.querySelector('#select').textContent === 'Save image crops', 'Layout image selection opens crop editor instead of picker');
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
  document.body.dataset.result = 'passed';
  document.querySelector('#results').textContent = `Passed ${passed.length} image crop regression groups:\n${passed.join('\n')}`;
} catch (error) {
  document.body.dataset.result = 'failed';
  document.querySelector('#results').textContent = `${passed.join('\n')}\nFAIL: ${error.stack || error.message}`;
}
