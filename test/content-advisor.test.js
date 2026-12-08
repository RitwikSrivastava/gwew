import { imageHtml, resolveImageSelection, selectedDeliveryUrl } from '../tools/content-advisor/selection.js';
import mountPanel from '../tools/content-advisor/panel.js';
import loadRepositoryConfig from '../tools/content-advisor/config.js';
import { decorateDmImages } from '../scripts/dm-images.js';
import decorateImage from '../blocks/dm-image/dm-image.js';
import decorateCards from '../blocks/cards/cards.js';
import decorateColumns from '../blocks/columns/columns.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = async (run, message) => {
  try { await run(); } catch { return; }
  throw new Error(message);
};
const base = 'https://delivery-example.adobeaemcloud.com/adobe/assets/urn:aaid:aem:test/as/image.avif';
const select = (rendition) => selectedDeliveryUrl({ selectedMedia: [rendition] }, base);
const fixture = document.querySelector('#fixture');
const passed = [];

try {
  const crop = select({ apiStyle: 'openapi', smartcrop: 'Wide crop', modifiers: ['width=900', 'quality=82', 'foo=a%2Bb', 'foo=c'] });
  assert(new URL(crop).searchParams.get('smartcrop') === 'Wide crop', 'Named crop preserved');
  assert(crop.endsWith('&width=900&quality=82&foo=a%2Bb&foo=c'), 'Modifier encoding/order preserved');
  assert(select({ apiStyle: 'openapi', preset: 'Hero' }).endsWith('?preset=Hero'), 'OpenAPI preset');
  assert(select({ apiStyle: 'openapi', base: true, modifiers: ['flip=lr'] }).endsWith('?flip=lr'), 'Base with modifiers');
  assert(selectedDeliveryUrl({}, base) === base, 'No selected rendition');
  const scene7 = {
    'repo:scene7Domain': 'http://example.scene7.com/',
    'repo:scene7File': 'company/image',
  };
  const classic = (rendition) => selectedDeliveryUrl({
    ...scene7, selectedMedia: [{ apiStyle: 'scene7', ...rendition }],
  }, base);
  assert(classic({ preset: 'Hero', modifiers: ['wid=700'] }) === 'https://example.scene7.com/is/image/company/image?$Hero$&wid=700', 'Scene7 preset and modifiers');
  assert(classic({ smartcrop: 'Wide' }).endsWith('/company/image:Wide'), 'Scene7 crop');
  assert(classic({ base: 'company/other' }).endsWith('/company/other'), 'Scene7 base');
  await rejects(() => select({ apiStyle: 'unknown' }), 'Reject unknown style');
  await rejects(() => select({ apiStyle: 'openapi', preset: 'x', smartcrop: 'y' }), 'Reject conflicting selection');
  await rejects(() => select({ apiStyle: 'openapi', modifiers: 'width=5' }), 'Reject malformed modifiers');
  await rejects(() => select({ apiStyle: 'openapi', modifiers: ['width=5#lost'] }), 'Reject fragment');
  await rejects(() => selectedDeliveryUrl({ selectedMedia: [{}, {}] }, base), 'Reject multiple renditions');
  await rejects(() => selectedDeliveryUrl({}, 'http://example.com/image'), 'Reject HTTP delivery');
  await rejects(() => selectedDeliveryUrl({}, 'https://user:pass@example.com/image'), 'Reject credentials');
  passed.push('OpenAPI and Scene7 crops, presets, modifiers, base, and invalid payloads');

  const config = await loadRepositoryConfig({ org: 'org', site: 'site' }, async (url) => new Response(JSON.stringify({
    data: url.endsWith('/org/') ? [
      { key: 'aem.repositoryId', value: 'author-org.adobeaemcloud.com' },
      { key: 'aem.asset.dm.delivery', value: 'on' },
    ] : [{ key: 'aem.repositoryId', value: 'author-site.adobeaemcloud.com' }],
  })));
  assert(config.assetOrigin === 'delivery-site.adobeaemcloud.com' && config.approvedOnly, 'Site overrides org; force approved');
  const documentedAsset = {
    'repo:id': 'urn:aaid:aem:test',
    'repo:name': 'documented.jpg',
    'dc:format': 'image/jpeg',
  };
  assert(resolveImageSelection(documentedAsset, {
    ...config, tierType: 'delivery',
  }).href.endsWith('/urn:aaid:aem:test/as/documented.avif'), 'Documented schema does not need aem:formatName or repo:assetId');
  await rejects(() => resolveImageSelection(documentedAsset, config), 'Author approval metadata is required');
  await rejects(() => loadRepositoryConfig({ org: 'org', site: 'site' }, async () => new Response('', { status: 403 })), 'Config errors visible');
  passed.push('Authenticated configuration merge and errors');

  const alt = 'A "crop" <not markup> & mountains';
  fixture.innerHTML = imageHtml(crop, alt);
  const authored = fixture.querySelector('a');
  assert(authored.title === alt && !fixture.querySelector('not'), 'Safe HTML insertion');
  authored.setAttribute('data-image-id', 'image-9');
  decorateDmImages(fixture);
  assert(fixture.querySelector('img').getAttribute('src') === crop, 'Complete delivery URL preserved');
  assert(fixture.querySelector('img').alt === alt, 'Alt preserved');
  assert(fixture.querySelector('img').dataset.imageId === 'image-9', 'Instrumentation preserved');
  decorateImage(fixture);
  assert(fixture.querySelectorAll('picture').length === 1, 'DM Image accepts converted picture');
  fixture.innerHTML = `<p><a href="${base}">Download original</a></p>`;
  decorateDmImages(fixture);
  assert(fixture.querySelector('a'), 'Normal DM CTA remains a link');
  fixture.innerHTML = `<div><div><a href="${base}" title="Alt">Image</a></div></div>`;
  decorateImage(fixture);
  assert(fixture.querySelector('img').alt === 'Alt', 'Manual DM link remains supported');
  fixture.innerHTML = `<picture><img src="${base}"></picture>`;
  Object.defineProperties(fixture.querySelector('img'), {
    complete: { value: true },
    naturalWidth: { value: 0 },
  });
  decorateImage(fixture);
  assert(fixture.querySelector('[role="alert"]'), 'Image failure before block decoration is surfaced');
  fixture.querySelector('img').dispatchEvent(new Event('error'));
  assert(fixture.querySelectorAll('[role="alert"]').length === 1, 'Cached image error is only reported once');
  passed.push('Editable image links, alt escaping, instrumentation, CTAs, standalone DM Image');

  fixture.innerHTML = `<div><div>${imageHtml(crop, alt)}</div><div><p>Card body</p></div></div>`;
  decorateDmImages(fixture);
  decorateCards(fixture);
  assert(fixture.querySelector('img').getAttribute('src') === crop, 'Cards does not rewrite DM URL');
  assert(fixture.querySelector('.cards-card-image'), 'Cards image cell detected');
  const custom = 'https://images.example.com/custom/urn:aaid:aem:test/as/image.avif';
  const customCrop = selectedDeliveryUrl({ selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Wide' }] }, custom);
  fixture.innerHTML = `<div><div>${imageHtml(customCrop, alt)}</div><div>Custom origin</div></div>`;
  decorateDmImages(fixture);
  decorateCards(fixture);
  assert(fixture.querySelector('img').getAttribute('src') === customCrop, 'Marked delivery image supports custom base path and origin');
  fixture.innerHTML = '<div><div><picture><img src="/media_test.png" alt="Normal"></picture></div><div>Body</div></div>';
  decorateCards(fixture);
  assert(fixture.querySelector('source').srcset.includes('width=750'), 'Ordinary card stays optimized');
  fixture.innerHTML = `<div><div>${imageHtml(crop, alt)}</div><div>Column text</div></div>`;
  decorateDmImages(fixture);
  decorateColumns(fixture);
  assert(fixture.querySelector('.columns-img-col img').getAttribute('src') === crop, 'Columns supports delivery URL');
  fixture.innerHTML = `<picture><source srcset="/media_wrong.jpg"><img src="${base}" srcset="/media_wrong.jpg"></picture>`;
  decorateDmImages(fixture);
  assert(!fixture.querySelector('source, img[srcset]'), 'Stale generated responsive sources removed');
  passed.push('Cards/Columns integration, ordinary image compatibility, rendition precedence');

  fixture.innerHTML = '<p id="status"></p><div id="selection" hidden><textarea id="delivery-url"></textarea><input id="alt"><button id="insert">Insert</button></div>';
  let subscriber;
  let sent;
  const panel = mountPanel({
    root: fixture,
    actions: {
      subscribeLiveDocument(callback) { subscriber = callback; },
      sendHTML(html) { sent = html; },
    },
    resolveSelection: (asset) => (asset.approved
      ? { href: base, alt, isImage: true } : { error: 'Asset is not approved for delivery.' }),
  });
  subscriber({ editable: true });
  panel.handleSelection([{ approved: true, selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Wide' }] }]);
  assert(!sent, 'Confirmation does not insert until author chooses cursor and inserts');
  fixture.querySelector('#insert').click();
  assert(sent.includes('smartcrop=Wide') && sent.includes('data-edit-as="image"'), 'Insert contains selected rendition and editor image semantics');
  sent = undefined;
  panel.handleSelection([{ approved: false }]);
  assert(fixture.querySelector('#selection').hidden && fixture.querySelector('[role="alert"]'), 'Approval rejection visible');
  panel.handleSelection([{ approved: true }]);
  subscriber({ editable: false });
  assert(fixture.querySelector('#insert').disabled && !sent, 'Read-only disables insertion');
  panel.handleSelection([]);
  assert(fixture.querySelector('#selection').hidden, 'Empty selection clears stale image');
  passed.push('Mock CA confirmation, cursor insertion, approval error, read-only and stale selection');

  /* eslint-disable import/no-unresolved -- Exercise the same hosted modules as EW. */
  const [{ getSchema, aem2doc, doc2aem }, { DOMParser: ProseParser, Y }] = await Promise.all([
    import('https://da.live/deps/da-parser/dist/index.js'),
    import('https://da.live/deps/da-y-wrapper/dist/index.js'),
  ]);
  /* eslint-enable import/no-unresolved */
  const html = imageHtml(crop, alt);
  const parsed = ProseParser.fromSchema(getSchema()).parse(new DOMParser().parseFromString(html, 'text/html').body);
  const image = parsed.firstChild.firstChild;
  assert(image.type.name === 'image' && image.attrs.editAs === 'image' && image.attrs.src === crop, 'Official EW schema consumes editable image link');
  const doc = new Y.Doc();
  aem2doc(`<body><main><div>${html}</div></main></body>`, doc);
  const stored = new DOMParser().parseFromString(doc2aem(doc), 'text/html');
  assert(stored.querySelector('a[data-edit-as="image"]').getAttribute('href') === crop, 'Official DA serializer preserves crop and modifiers');
  assert(stored.querySelector('a').title === alt, 'Official DA serializer preserves alt');
  doc.destroy();
  passed.push('Official EW schema and DA serialization roundtrip (hosted dependencies)');

  const frame = document.createElement('iframe');
  frame.hidden = true;
  const ready = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });
  frame.src = '../tools/content-advisor.html';
  document.body.append(frame);
  await ready;
  const child = frame.contentWindow;
  const childDoc = frame.contentDocument;
  child.fetch = async (url) => {
    assert(String(url).startsWith('https://admin.da.live/config/'), 'Wrapper only reads DA config');
    return new Response(JSON.stringify({
      data: [
        { key: 'aem.repositoryId', value: 'author-example.adobeaemcloud.com' },
        { key: 'aem.asset.dm.delivery', value: 'on' },
      ],
    }));
  };
  let props;
  const rendered = new Promise((resolve) => {
    child.PureJSSelectors = {
      renderAssetSelector(container, options) { props = options; resolve(); },
    };
  });
  const append = childDoc.head.append.bind(childDoc.head);
  childDoc.head.append = (element) => {
    if (element.tagName === 'SCRIPT' && element.src.includes('CQ-assets-selectors')) {
      element.onload();
    } else {
      append(element);
    }
  };
  const channel = new MessageChannel();
  const inserted = new Promise((resolve) => {
    channel.port1.onmessage = ({ data }) => {
      if (data.action === 'subscribeLiveDocument') {
        channel.port1.postMessage({
          action: 'liveDocument', html: '<body></body>', selection: { blockIndex: null }, editable: true,
        });
      }
      if (data.action === 'sendHTML') resolve(data.details);
    };
  });
  // The host initializes a plugin after load; let its hosted SDK import finish first.
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  child.postMessage({
    ready: true, token: 'mock-token-not-a-credential', context: { org: 'org', site: 'site' },
  }, window.location.origin, [channel.port2]);
  await Promise.race([
    rendered,
    new Promise((resolve, reject) => { setTimeout(() => reject(new Error('Wrapper startup timed out')), 15000); }),
  ]);
  assert(props.featureSet.includes('advisor') && props.featureSet.includes('dynamic-media'), 'Advisor and DM enabled');
  assert(props.selectionType === 'single' && props.hideRepositorySwitcher, 'Controlled single selection');
  assert(props.filterSchema.some((group) => group.fields.some((field) => field.defaultValue?.includes('approved') && field.readOnly)), 'Approved-only filter enabled');
  const asset = {
    'repo:id': 'urn:aaid:aem:test',
    'repo:name': 'image.jpg',
    'dc:format': 'image/jpeg',
    _embedded: { 'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'rejected' } },
    selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Wide', modifiers: ['width=900'] }],
  };
  props.handleSelection([asset]);
  assert(childDoc.querySelector('#selection').hidden, 'EW approval metadata rejects unapproved asset');
  // eslint-disable-next-line no-underscore-dangle
  asset._embedded['http://ns.adobe.com/adobecloud/rel/metadata/asset']['dam:assetStatus'] = 'approved';
  props.handleSelection([asset]);
  assert(!childDoc.querySelector('#selection').hidden, 'EW approval metadata accepts approved asset');
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (!childDoc.querySelector('#insert').disabled) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error('EW editability update timed out'));
      }
    }, 20);
  });
  childDoc.querySelector('#insert').click();
  const insertedHtml = await inserted;
  assert(insertedHtml.includes('smartcrop=Wide') && insertedHtml.includes('width=900'), 'Entry + real SDK MessageChannel preserve selected rendition');
  channel.port1.close();
  frame.remove();
  passed.push('Full plugin startup with real EW SDK/helpers, mock CA and mock authenticated configuration');

  document.querySelector('#results').textContent = `PASS (${passed.length} groups)\n${passed.join('\n')}`;
  document.body.dataset.result = 'passed';
} catch (error) {
  document.querySelector('#results').textContent = `FAIL: ${error.stack}`;
  document.body.dataset.result = 'failed';
  throw error;
}
