import {
  imageHtml, resolveAssetSelection, resolveImageSelection, selectedDeliveryUrl,
} from '../tools/content-advisor/selection.js';
import mountPanel from '../tools/content-advisor/panel.js';
import loadRepositoryConfig from '../tools/content-advisor/config.js';
import { decorateDmImages } from '../scripts/dm-images.js';
import decorateImage from '../blocks/dm-image/dm-image.js';
import decorateCards from '../blocks/cards/cards.js';
import decorateColumns from '../blocks/columns/columns.js';
import { discoverSmartCrops, selectedDmImage, withCropMetadata } from '../tools/content-advisor/smart-crops.js';
import { readSmartCrops } from '../scripts/smart-crops.js';
import {
  readVideoConfig, resolveVideoSettings, validateVideoConfig, validateVideoSettings,
  videoConfigFromPreset, videoDefaults, videoViewerParams,
} from '../scripts/video-config.js';
import { selectedDmVideo, videoBlockHtml } from '../tools/content-advisor/video.js';
import loadVideoPreset, { videoPresetStyles } from '../scripts/video-preset-loader.js';
import loadVideoPresets from '../tools/content-advisor/video-presets.js';
import decorateVideo from '../blocks/dm-video/dm-video.js';
import checkVideoLayout from './dm-video-layout.test.js';
import {
  readSetType, scene7SetDeliveryUrl, setTypeFromMime, setTypes, setViewerConfig, setViewerUrl,
} from '../scripts/dm-sets.js';
import { selectedDmSet, setBlockHtml } from '../tools/content-advisor/sets.js';
import decorateSet from '../blocks/dm-set/dm-set.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = async (run, message) => {
  try { await run(); } catch { return; }
  throw new Error(message);
};
const baseVideoHtml = (href, title, overrides, block) => videoBlockHtml(href, title, {
  preset: null, overrides: overrides || {},
}, block);
const readVideoSettings = (block) => resolveVideoSettings(readVideoConfig(block));
const waitFor = (condition, message) => new Promise((resolve, reject) => {
  const deadline = Date.now() + 5000;
  const timer = setInterval(() => {
    if (condition()) {
      clearInterval(timer);
      resolve();
    } else if (Date.now() > deadline) {
      clearInterval(timer);
      reject(new Error(message));
    }
  }, 10);
});
const hasEditableVideoConfig = (block) => {
  const row = [...block.children].find((item) => item.children.length === 2
    && item.firstElementChild.textContent.trim().toLowerCase() === 'viewer config');
  return Object.keys(JSON.parse(row.lastElementChild.textContent)).sort().join(',')
    === 'overrides,preset';
};
const base = 'https://delivery-example.adobeaemcloud.com/adobe/assets/urn:aaid:aem:test/as/image.avif';
const select = (rendition) => selectedDeliveryUrl({ selectedMedia: [rendition] }, base);
const fixture = document.querySelector('#fixture');
const passed = [];
const cropResponse = {
  items: [
    { name: 'Small', aspectRatio: { width: 1, height: 1 }, dimensions: { width: 400, height: 400 } },
    { name: 'Medium', aspectRatio: { width: 4, height: 3 }, dimensions: { width: 700, height: 525 } },
    { name: 'Large', aspectRatio: { width: 7, height: 4 }, dimensions: { width: 1260, height: 720 } },
  ],
};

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

  const config = await loadRepositoryConfig({ org: 'org', site: 'site' }, async (url) => new Response(JSON.stringify(
    url.endsWith('/org/') ? {
      data: [
        { key: 'aem.repositoryId', value: 'author-org.adobeaemcloud.com' },
        { key: 'aem.asset.dm.delivery', value: 'on' },
      ],
    } : {
      ':type': 'multi-sheet',
      ':names': ['library', 'data'],
      library: { data: [{ title: 'CCA', path: '/tools/content-advisor.html' }] },
      data: {
        data: [
          { key: 'aem.repositoryId', value: 'author-site.adobeaemcloud.com' },
          { key: 'aem.assets.image.type', value: 'link' },
        ],
      },
    },
  )));
  assert(config.assetOrigin === 'delivery-site.adobeaemcloud.com' && config.approvedOnly, 'Site overrides org; force approved');
  assert(config.insertAsLink, 'Link site setting selects plain URL insertion');
  const siteSettings = {
    data: [
      { key: 'aem.repositoryId', value: 'author-site.adobeaemcloud.com' },
      { key: 'aem.asset.dm.delivery', value: 'on' },
      { key: 'aem.assets.image.type', value: 'link' },
    ],
  };
  const siteOnlyConfig = await loadRepositoryConfig({ org: 'org', site: 'site' }, async (url) => (
    url.endsWith('/org/') ? new Response('', { status: 403 }) : Response.json(siteSettings)
  ));
  assert(
    siteOnlyConfig.assetOrigin === 'delivery-site.adobeaemcloud.com'
      && siteOnlyConfig.insertAsLink && siteOnlyConfig.approvedOnly,
    'Denied optional organization configuration does not block authorized site settings',
  );
  await rejects(() => loadRepositoryConfig({ org: 'org', site: 'site' }, async (url) => (
    url.endsWith('/org/') ? Response.json(siteSettings) : new Response('', { status: 403 })
  )), 'Site configuration access denial remains fatal even when organization settings are readable');
  await Promise.all([401, 503].map((status) => rejects(
    () => loadRepositoryConfig({ org: 'org', site: 'site' }, async (url) => (
      url.endsWith('/org/') ? new Response('', { status }) : Response.json(siteSettings)
    )),
    'Organization authentication and service failures are not swallowed',
  )));
  const legacyConfig = await loadRepositoryConfig({ org: 'org', site: 'site' }, async () => new Response(JSON.stringify({
    ':type': 'multi-sheet',
    ':names': ['settings'],
    settings: { data: [{ key: 'aem.repositoryId', value: 'delivery-example.adobeaemcloud.com' }] },
  })));
  assert(legacyConfig.repositoryId === 'delivery-example.adobeaemcloud.com', 'Legacy first-sheet config remains supported without a data sheet');
  assert(!legacyConfig.insertAsLink, 'Absent link setting retains editable image insertion');
  await rejects(() => loadRepositoryConfig({ org: 'org', site: 'site' }, async () => new Response(JSON.stringify({
    ':type': 'multi-sheet',
    ':names': ['library', 'data'],
    library: { data: [] },
    data: { data: 'invalid' },
  }))), 'Malformed data sheet is rejected');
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

  const setAsset = (type, overrides = {}) => ({
    'repo:id': 'urn:aaid:aem:set-test/folder/set',
    'repo:name': 'Example set',
    'dc:format': setTypes[type].mime,
    'repo:scene7Domain': 'https://smartimaging.scene7.com/',
    'repo:scene7File': 'Scene7SharedAssets/Example set',
    'repo:scene7FileStatus': 'PublishComplete',
    ...overrides,
  });
  const setConfig = { ...config, tierType: 'delivery' };
  assert(resolveAssetSelection({
    ...documentedAsset, 'dc:format': 'application/octet-stream', mimetype: 'image/jpeg',
  }, setConfig).isImage, 'Non-set assets preserve the existing selector MIME fallback');
  const setHref = scene7SetDeliveryUrl('https://smartimaging.scene7.com/', 'Scene7SharedAssets/Example set');
  const setLink = setViewerUrl(setHref, 'spinset');
  Object.entries(setTypes).forEach(([type, { mime, viewer }]) => {
    const selected = resolveAssetSelection(setAsset(type, {
      mimetype: 'image/png',
      selectedMedia: [{ apiStyle: 'scene7', base: 'Scene7SharedAssets/thumbnail' }],
    }), setConfig);
    assert(selected.isSet && selected.setType === type && !selected.isImage && !selected.isVideo
      && selected.href === setViewerUrl(setHref, type), 'Primary set MIME and Scene7 identity produce the hosted viewer URL');
    const quoted = mime.replace('Multipart/Related; type=', ' MULTIPART/RELATED ; TYPE = "');
    assert(setTypeFromMime(`${quoted}" `) === type, 'Case, whitespace, and quoted multipart type are supported');
    assert(
      new URL(setViewerConfig(selected.href, type).scriptUrl).pathname.endsWith(`/js/${viewer}.js`),
      'Each supported MIME selects its Scene7 viewer',
    );
    assert(
      setViewerConfig(selected.href, type).params.asset === 'Scene7SharedAssets/Example set'
      && setViewerUrl(selected.href, type) === selected.href,
      'Every hosted viewer URL roundtrips to the same asset, SDK, and canonical link',
    );
  });
  assert(
    setTypeFromMime('Multipart/Related; type=application/x-ImageSet; type=application/x-SpinSet') === null,
    'Ambiguous MIME types are not guessed',
  );
  await rejects(() => resolveAssetSelection(setAsset('spinset', {
    'dc:format': 'Multipart/Related; type=application/x-UnknownSet', mimetype: 'image/png',
  }), setConfig), 'Unknown primary set MIME does not fall back to a thumbnail image');
  const embeddedSet = {
    _embedded: {
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'approved' },
      'http://ns.adobe.com/adobecloud/rel/metadata/repository': setAsset('spinset'),
    },
  };
  assert(
    resolveAssetSelection(embeddedSet, config).href === setLink,
    'Raw repository-query metadata supports a path-suffixed asset ID and published set selection',
  );
  const { _embedded: embeddedMetadata } = embeddedSet;
  const unapprovedPublishedSet = {
    ...embeddedSet,
    _embedded: {
      ...embeddedMetadata,
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': {
        'dam:assetStatus': 'rejected', 'dam:activationTarget': 'author',
      },
    },
  };
  assert(
    resolveAssetSelection(unapprovedPublishedSet, config).href === setLink,
    'Published sets do not require DAM approval or delivery activation',
  );
  Object.keys(setTypes).forEach((type) => {
    assert(
      resolveAssetSelection(setAsset(type), config).isSet,
      'Every set type can be selected without approval metadata',
    );
  });
  await Promise.all([config, setConfig].flatMap((tier) => [undefined, null, '', 'PublishIncomplete']
    .map((status) => rejects(() => resolveAssetSelection(setAsset('spinset', {
      'repo:scene7FileStatus': status,
    }), tier), 'Both tiers require explicit completed Scene7 publication'))));
  await rejects(() => resolveAssetSelection({
    ...documentedAsset, 'repo:scene7FileStatus': 'PublishComplete',
  }, config), 'Scene7 publication does not replace approval for images');
  await rejects(() => resolveAssetSelection(setAsset('spinset', {
    'repo:scene7FileStatus': 'PublishIncomplete', 'aem:published': false,
  }), setConfig), 'Unfinished Scene7 publication blocks insertion');
  await rejects(() => resolveAssetSelection(setAsset('spinset', {
    'repo:scene7File': undefined,
  }), setConfig), 'Missing Scene7 set identity is not replaced with an author thumbnail or UUID');
  await rejects(
    () => scene7SetDeliveryUrl('https://smartimaging.scene7.com.evil.example/', 'company/set'),
    'A lookalike Scene7 host is rejected',
  );
  await rejects(
    () => scene7SetDeliveryUrl('https://user:pass@smartimaging.scene7.com/', 'company/set'),
    'Scene7 credentials are rejected',
  );
  await rejects(
    () => scene7SetDeliveryUrl('https://smartimaging.scene7.com/', 'company/../set'),
    'Scene7 asset path traversal is rejected',
  );
  await rejects(
    () => setViewerConfig('https://smartimaging.scene7.com/is/image/company/a%2Fset', 'spinset'),
    'Encoded asset path separators are rejected',
  );
  await rejects(
    () => setViewerConfig(`${setHref}?asset=other`, 'spinset'),
    'Authored modifiers cannot override set viewer configuration',
  );
  const encodedSet = scene7SetDeliveryUrl('http://smartimaging.scene7.com/', 'company/A name & "quote"');
  assert(
    setViewerConfig(encodedSet, 'mixedmediaset').params.asset === 'company/A name & "quote"',
    'Asset names are safely encoded and HTTP Scene7 metadata is upgraded',
  );
  assert(setViewerConfig(setViewerUrl(encodedSet, 'mixedmediaset'), 'mixedmediaset').params.asset
    === 'company/A name & "quote"', 'Hosted viewer query encoding preserves special asset characters');
  const minimalViewer = new URL(setLink);
  minimalViewer.search = '';
  minimalViewer.searchParams.set('asset', 'Scene7SharedAssets/Example set');
  assert(
    setViewerUrl(minimalViewer.href, 'spinset') === setLink,
    'A hosted viewer with only the asset parameter receives matching server defaults',
  );
  await rejects(() => setViewerConfig(setLink, 'imageset'), 'Viewer and authored Set Type must agree');
  await Promise.all([
    ['asset', 'other/set'],
    ['serverurl', 'https://evil.example/is/image/'],
    ['config', 'other/preset'],
  ].map(([name, value]) => {
    const invalidViewer = new URL(setLink);
    if (name === 'asset') invalidViewer.searchParams.append(name, value);
    else invalidViewer.searchParams.set(name, value);
    return rejects(
      () => setViewerConfig(invalidViewer.href, 'spinset'),
      'Duplicate assets, foreign servers, and unsupported viewer overrides are rejected',
    );
  }));
  passed.push('Set MIME classification, embedded metadata, Scene7 identity, approval, publication, and URL validation');

  const setTitle = 'A "set" <not markup> & details';
  const setHtml = setBlockHtml(setHref, setTitle, 'spinset');
  fixture.innerHTML = setHtml;
  decorateDmImages(fixture);
  assert(
    fixture.querySelector('a') && !fixture.querySelector('img'),
    'Page image normalization preserves DM Set links',
  );
  assert(
    fixture.querySelector('a').title === setTitle && !fixture.querySelector('not'),
    'Set serialization uses safely escaped title text',
  );
  const singleCell = fixture.firstElementChild.cloneNode(true);
  singleCell.firstElementChild.firstElementChild.remove();
  const extra = document.createElement('div');
  extra.textContent = 'Extra author content';
  singleCell.append(extra);
  const singleCellHtml = setBlockHtml(setHref, setTitle, 'imageset', singleCell);
  assert(singleCellHtml.includes('Extra author content'), 'One-cell set replacement retains other author rows');
  const singleCellBlock = new DOMParser().parseFromString(singleCellHtml, 'text/html').querySelector('.dm-set');
  const appendSetHead = document.head.append.bind(document.head);
  const originalSetViewers = window.s7viewers;
  const setEmbeds = [];
  const setLoaders = [];
  let disposedSets = 0;
  let failSetLoader = false;
  let failSetInit = false;
  let holdSetLoader = false;
  let finishSetLoader;
  const mockSetViewers = Object.fromEntries(Object.values(setTypes).map(({ viewer }) => [
    viewer,
    function MockSetViewer(options) {
      setEmbeds.push({ ...options, viewer });
      const element = document.createElement('div');
      return {
        init() {
          if (failSetInit) throw new Error('Set initialization failed');
          element.className = 'mock-set-viewer';
          element.dataset.viewer = viewer;
          document.getElementById(options.containerId).replaceChildren(element);
        },
        dispose() { element.remove(); disposedSets += 1; },
      };
    },
  ]));
  document.head.append = (...elements) => {
    elements.forEach((element) => {
      if (element.tagName !== 'SCRIPT' || !element.src.includes('/s7viewers/html5/js/')) {
        appendSetHead(element);
        return;
      }
      setLoaders.push(element.src);
      window.s7viewers = mockSetViewers;
      if (holdSetLoader) finishSetLoader = element.onload;
      else queueMicrotask(() => (failSetLoader ? element.onerror() : element.onload()));
    });
  };
  try {
    await decorateSet(singleCellBlock);
    assert(singleCellBlock.querySelector('.dm-set-player') && !singleCellBlock.querySelector('iframe')
      && !setEmbeds.length, 'One-cell EW replacement decoration defers initialization until mounting');
    await decorateSet(fixture.firstElementChild);
    const secondSpin = new DOMParser().parseFromString(setHtml, 'text/html').querySelector('.dm-set');
    fixture.append(secondSpin);
    await decorateSet(secondSpin);
    const setContainers = [...fixture.querySelectorAll('.dm-set-player')];
    assert(
      !fixture.querySelector('iframe') && setContainers.length === 2
      && setContainers[0].id !== setContainers[1].id && setLoaders.length === 1
      && setLoaders[0] === 'https://smartimaging.scene7.com/s7viewers/html5/js/SpinViewer.js'
      && setContainers[0].getAttribute('aria-label') === setTitle
      && !fixture.querySelector('a') && !fixture.querySelector('.dm-set-link')
      && setEmbeds.every((embed) => embed.viewer === 'SpinViewer'
        && embed.params.asset === 'Scene7SharedAssets/Example set'
        && embed.params.serverurl === 'https://smartimaging.scene7.com/is/image/'
        && embed.params.contenturl === 'https://smartimaging.scene7.com/is/content/'),
      'Concurrent sets use unique, titled inline containers and one shared SDK script with the actual set identity',
    );
    fixture.append(singleCellBlock);
    await singleCellBlock.querySelector('.dm-set-player').ready;
    const mixedBlock = new DOMParser().parseFromString(setBlockHtml(setHref, setTitle, 'mixedmediaset'), 'text/html').querySelector('.dm-set');
    fixture.append(mixedBlock);
    await decorateSet(mixedBlock);
    assert(setEmbeds[2].viewer === 'ZoomViewer' && setEmbeds[3].viewer === 'MixedMediaViewer'
      && setEmbeds[3].params.videoserverurl === 'https://smartimaging.scene7.com/is/content/'
      && setLoaders.length === 3, 'All three set types initialize their SDK and mixed media receives its video server');
    fixture.replaceChildren();
    assert(disposedSets === 4, 'Removing inline sets disposes every viewer');
    fixture.append(singleCellBlock);
    await singleCellBlock.querySelector('.dm-set-player').ready;
    assert(setEmbeds.length === 5 && setLoaders.length === 3, 'Reconnecting a set initializes a fresh instance without reloading its SDK');
    const legacySet = new DOMParser().parseFromString(setHtml, 'text/html').querySelector('.dm-set');
    legacySet.querySelector('a').href = setHref;
    fixture.append(legacySet);
    await decorateSet(legacySet);
    assert(
      legacySet.querySelector('.mock-set-viewer')
      && !legacySet.querySelector('a'),
      'Legacy image-serving set links still render without extra click-throughs',
    );
    fixture.replaceChildren();

    const retrySetHtml = setBlockHtml(setHref.replace('smartimaging', 'retry'), setTitle, 'spinset');
    failSetLoader = true;
    fixture.innerHTML = retrySetHtml;
    await decorateSet(fixture.firstElementChild);
    assert(
      fixture.querySelector('[role="alert"]') && !fixture.querySelector('a'),
      'Set SDK failures show an error without adding a click-through link',
    );
    failSetLoader = false;
    fixture.innerHTML = retrySetHtml;
    await decorateSet(fixture.firstElementChild);
    assert(fixture.querySelector('.mock-set-viewer') && setLoaders.length === 5, 'A failed set SDK load can be retried');
    failSetInit = true;
    fixture.innerHTML = setHtml;
    await decorateSet(fixture.firstElementChild);
    assert(fixture.querySelector('[role="alert"]'), 'Set initialization failures are surfaced');
    failSetInit = false;

    holdSetLoader = true;
    fixture.innerHTML = setBlockHtml(setHref.replace('smartimaging', 'pending'), setTitle, 'spinset');
    const pendingSet = fixture.firstElementChild;
    const pendingInitialization = decorateSet(pendingSet);
    const embedsBeforeRemoval = setEmbeds.length;
    fixture.replaceChildren();
    finishSetLoader();
    await pendingInitialization;
    assert(setEmbeds.length === embedsBeforeRemoval, 'A set removed while loading its SDK does not initialize a stale viewer');
    fixture.append(pendingSet);
    await pendingSet.querySelector('.dm-set-player').ready;
    assert(setEmbeds.length === embedsBeforeRemoval + 1, 'Remounting after a delayed load initializes only the current container');
    fixture.replaceChildren();
  } finally {
    document.head.append = appendSetHead;
    window.s7viewers = originalSetViewers;
  }
  fixture.innerHTML = setHtml.replace('<div>Set Type</div><div>spinset</div>', '');
  await rejects(() => decorateSet(fixture.firstElementChild), 'Missing set type is not guessed');
  fixture.innerHTML = setHtml;
  const duplicateType = fixture.firstElementChild.lastElementChild.cloneNode(true);
  fixture.firstElementChild.append(duplicateType);
  await rejects(
    () => setBlockHtml(setHref, setTitle, 'imageset', fixture.firstElementChild),
    'Duplicate set type rows block replacement',
  );
  passed.push('DM Set authoring, inline SDK embedding, shared loaders, deferred mounting, disposal, failures, and malformed rows');

  fixture.innerHTML = '<p id="status"></p><button id="select" disabled>Select</button>';
  let setSubscriber;
  const setUpdates = [];
  let conflictSet = false;
  let nextSetResult = resolveAssetSelection(setAsset('imageset'), setConfig);
  const setPanel = mountPanel({
    root: fixture,
    resolveSelection: () => nextSetResult,
    actions: {
      subscribeLiveDocument(callback) { setSubscriber = callback; },
      sendHTML(htmlValue, options) {
        setUpdates.push({ html: htmlValue, ...options });
        return Promise.resolve(conflictSet ? { ok: false, error: 'conflict' } : { ok: true });
      },
    },
  });
  setSubscriber({ editable: true, html: '<body></body>', selection: { blockIndex: null } });
  setPanel.handleAssetSelection([setAsset('imageset')]);
  await setPanel.handleSelection([setAsset('imageset')]);
  assert(
    setUpdates.length === 1 && !setUpdates[0].replace && setUpdates[0].html.includes('imageset'),
    'New set selection sends a complete DM Set block',
  );
  const setSnapshot = {
    editable: true,
    selection: { blockIndex: 0 },
    html: setHtml.replace('class="dm-set"', 'class="dm-set wide" data-block-index="97"'),
  };
  assert(
    selectedDmSet(setSnapshot)?.getAttribute('data-block-index') === '97',
    'DM Set selection uses the EW ordinal, not the instrumented position',
  );
  setSubscriber(setSnapshot);
  await setPanel.handleSelection([setAsset('imageset')]);
  const updatedSet = new DOMParser().parseFromString(setUpdates[1].html, 'text/html').querySelector('.dm-set');
  assert(
    setUpdates[1].replace && setUpdates[1].expected.html === setSnapshot.html
    && setUpdates[1].expected.blockIndex === 0 && updatedSet.classList.contains('wide')
    && readSetType(updatedSet) === 'imageset' && !updatedSet.hasAttribute('data-block-index'),
    'Set replacement atomically updates the type, preserves variants, strips instrumentation, and guards the snapshot',
  );
  conflictSet = true;
  await setPanel.handleSelection([setAsset('imageset')]);
  assert(
    fixture.querySelector('#status').textContent.includes('could not confirm')
    && fixture.querySelector('#status').textContent.includes('conflict'),
    'A concurrent document conflict is not reported as a successful set update',
  );
  conflictSet = false;
  const setCount = setUpdates.length;
  setSubscriber({ ...setSnapshot, editable: false });
  await setPanel.handleSelection([setAsset('imageset')]);
  assert(setUpdates.length === setCount, 'Read-only set insertion and replacement are blocked');
  setSubscriber({
    ...setSnapshot,
    html: '<div class="dm-image" data-block-index="0"><div><div>Image</div></div></div>',
  });
  await setPanel.handleSelection([setAsset('imageset')]);
  assert(
    setUpdates.length === setCount && fixture.querySelector('#status').getAttribute('role') === 'alert',
    'A set cannot replace a selected DM Image',
  );
  setSubscriber({
    ...setSnapshot,
    html: '<div class="dm-video" data-block-index="0"><div><div>Video</div></div></div>',
  });
  await setPanel.handleSelection([setAsset('imageset')]);
  assert(setUpdates.length === setCount, 'A set cannot replace a selected DM Video');
  setSubscriber(setSnapshot);
  nextSetResult = { href: base, isImage: true };
  await setPanel.handleSelection([documentedAsset]);
  nextSetResult = { href: base, isVideo: true };
  await setPanel.handleSelection([documentedAsset]);
  assert(setUpdates.length === setCount, 'Images and videos cannot overwrite a selected DM Set');
  passed.push('Set insertion, guarded replacement, concurrency rejection, read-only protection, and cross-type destinations');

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

  fixture.innerHTML = '<p id="status"></p><button id="select" disabled>Select</button>';
  let subscriber;
  let sent;
  let sendCount = 0;
  const panel = mountPanel({
    root: fixture,
    actions: {
      subscribeLiveDocument(callback) { subscriber = callback; },
      sendHTML(html) { sent = html; sendCount += 1; },
    },
    resolveSelection: (asset) => (asset.approved
      ? { href: base, alt, isImage: true } : { error: 'Asset is not approved for delivery.' }),
  });
  subscriber({ editable: true });
  const selectButton = fixture.querySelector('#select');
  assert(selectButton.disabled, 'Select requires a pending asset');
  panel.handleAssetSelection([{ approved: true, selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Wide' }] }]);
  assert(!sent && !selectButton.disabled, 'Highlighting queues a selection without inserting');
  selectButton.click();
  assert(sendCount === 1 && sent.includes('smartcrop=Wide') && sent.includes('data-edit-as="image"'), 'CA Select directly inserts the selected rendition exactly once');
  sent = undefined;
  panel.handleSelection([{ approved: false }]);
  assert(!sent && fixture.querySelector('[role="alert"]'), 'Approval rejection is visible without insertion');
  subscriber({ editable: false });
  assert(selectButton.disabled, 'Read-only disables the Select button');
  panel.handleSelection([{ approved: true }]);
  assert(!sent && sendCount === 1 && fixture.querySelector('#status').textContent.includes('editable'), 'Read-only blocks direct insertion');
  subscriber({ editable: true });
  panel.handleAssetSelection([]);
  assert(selectButton.disabled, 'Clearing the selection disables Select');
  panel.handleSelection([]);
  assert(!sent && sendCount === 1, 'Empty selection does not insert a stale image');
  passed.push('Direct CA Select insertion, approval rejection, read-only protection, and empty selection');

  const crops = await discoverSmartCrops(`${base}?preset=Hero&width=900`, async (url, options) => {
    assert(url === base.replace('/as/image.avif', '/smartCrops'), 'Discovery uses asset endpoint without rendition modifiers');
    assert(options.credentials === 'omit' && options.signal, 'Public discovery omits credentials and has a timeout');
    return Response.json(cropResponse);
  });
  assert(crops.length === 3 && crops[2].aspectRatio.width === 7 && crops[1].height === 525, 'Names, dimensions and aspect ratios are retained');
  assert((await discoverSmartCrops(base, async () => Response.json({ items: [] }))).length === 0, 'No crops is a valid explicit empty list');
  await rejects(() => discoverSmartCrops(base, async () => new Response('', { status: 403 })), 'Discovery HTTP errors are not an empty list');
  await rejects(() => discoverSmartCrops(base, async () => Response.json({})), 'Missing crop list is invalid');
  await rejects(() => discoverSmartCrops(base, async () => Response.json({ items: [{ name: 'Broken' }] })), 'Missing dimensions are invalid');
  await rejects(() => discoverSmartCrops(base, async () => Response.json({ items: [cropResponse.items[0], cropResponse.items[0]] })), 'Duplicate crop names are invalid');
  await rejects(() => discoverSmartCrops('https://example.scene7.com/is/image/company/image'), 'Unsupported discovery fails explicitly');
  const snapshot = {
    editable: true,
    selection: { blockIndex: 0 },
    html: `<body><main><div><div class="dm-image wide" data-block-index="12"><div><div>${imageHtml(base, 'Old')}</div></div></div></div></main></body>`,
  };
  assert(selectedDmImage(snapshot), 'EW ordinal 0 selects a block instrumented at ProseMirror position 12');
  const multipleBlocks = {
    ...snapshot,
    selection: { blockIndex: 1 },
    html: '<body><main><div><div class="cards" data-block-index="0"><div><div>Card</div></div></div>'
      + '<div class="dm-image" data-block-index="97"><div><div>Image</div></div></div></div></main></body>',
  };
  assert(selectedDmImage(multipleBlocks)?.getAttribute('data-block-index') === '97', 'Second block is selected by ordinal, not matching another block position');
  assert(!selectedDmImage({ ...multipleBlocks, selection: { blockIndex: 0 } }), 'A selected Cards block does not resolve to DM Image');
  assert(!selectedDmImage({ ...multipleBlocks, selection: { blockIndex: 2 } }), 'Missing selected block is not guessed');
  const metadataHtml = withCropMetadata(selectedDmImage(snapshot), imageHtml(crop, alt), crops);
  fixture.innerHTML = metadataHtml;
  assert(!fixture.querySelector('[data-block-index]') && fixture.querySelector('.wide'), 'Replacement removes instrumentation but preserves block variants');
  decorateImage(fixture.firstElementChild);
  assert(!fixture.textContent.includes('Smart Crops') && JSON.parse(fixture.querySelector('img').dataset.smartCrops)[2].name === 'Large', 'Block consumes authored crop row without rendering JSON');
  assert(new URL(fixture.querySelector('img').src).searchParams.get('smartcrop') === 'Small', 'Mobile fallback uses the crop closest to square');
  fixture.innerHTML = metadataHtml;
  const refreshed = withCropMetadata(fixture.firstElementChild, imageHtml(base, alt), []);
  fixture.innerHTML = refreshed;
  assert(fixture.querySelector('.dm-image').children.length === 2
    && readSmartCrops(fixture.firstElementChild).length === 0, 'Reselection replaces metadata rather than appending stale crops');
  fixture.innerHTML = '<div class="dm-image"><div><div>Image</div><div>Old URL</div></div></div>';
  fixture.innerHTML = withCropMetadata(fixture.firstElementChild, imageHtml(base, alt), crops);
  assert(fixture.querySelector('.dm-image > div > div').textContent === 'Image'
    && fixture.querySelector('a').getAttribute('href') === base, 'Labeled image rows retain their label while updating the image');
  fixture.innerHTML = '<div><div><div>Smart Crops</div><div>invalid JSON</div></div></div>';
  await rejects(() => readSmartCrops(fixture.firstElementChild), 'Malformed authored metadata fails visibly');

  fixture.innerHTML = '<p id="status"></p><button id="select" disabled>Select</button>';
  let liveSubscriber;
  let replacement;
  let replacementOptions;
  let finishDiscovery;
  let fetchCount = 0;
  let replaceResult = { ok: true };
  let discoveryStatus = 200;
  const cropPanel = mountPanel({
    root: fixture,
    resolveSelection: () => ({ href: base, alt, isImage: true }),
    fetchCrops: () => {
      fetchCount += 1;
      return new Promise((resolve) => {
        finishDiscovery = () => resolve(Response.json(cropResponse, { status: discoveryStatus }));
      });
    },
    actions: {
      subscribeLiveDocument(callback) { liveSubscriber = callback; },
      sendHTML(value, options) {
        replacement = value;
        replacementOptions = options;
        return Promise.resolve(replaceResult);
      },
    },
  });
  liveSubscriber(snapshot);
  cropPanel.handleAssetSelection([{ 'dc:format': 'image/jpeg' }]);
  const pending = cropPanel.handleSelection([{}]);
  await cropPanel.handleSelection([{}]);
  assert(fetchCount === 1 && fixture.querySelector('#select').disabled, 'Repeated Select is blocked during discovery');
  finishDiscovery();
  await pending;
  assert(replacement.includes('Smart Crops') && replacementOptions.replace
    && replacementOptions.expected.html === snapshot.html
    && replacementOptions.expected.blockIndex === 0, 'Image and metadata are replaced atomically with document and selection guards');
  replacement = undefined;
  const stale = cropPanel.handleSelection([{}]);
  liveSubscriber({ ...snapshot, html: `${snapshot.html} ` });
  finishDiscovery();
  await stale;
  assert(!replacement && fixture.querySelector('#status').textContent.includes('changed'), 'Edits during discovery prevent stale replacement');
  liveSubscriber(snapshot);
  const moved = cropPanel.handleSelection([{}]);
  liveSubscriber({ ...snapshot, selection: { blockIndex: 42 } });
  finishDiscovery();
  await moved;
  assert(!replacement && fixture.querySelector('#status').textContent.includes('changed'), 'Changing destination during discovery prevents insertion');
  liveSubscriber(snapshot);
  const readOnly = cropPanel.handleSelection([{}]);
  liveSubscriber({ ...snapshot, editable: false });
  finishDiscovery();
  await readOnly;
  assert(!replacement, 'Losing edit access during discovery prevents insertion');
  liveSubscriber(snapshot);
  replaceResult = { ok: false, error: 'unsupported' };
  const unsupported = cropPanel.handleSelection([{}]);
  finishDiscovery();
  await unsupported;
  assert(fixture.querySelector('[role="alert"]').textContent.includes('unsupported'), 'Host replacement rejection does not fall back to link-only insertion');
  replacement = undefined;
  discoveryStatus = 503;
  const unavailable = cropPanel.handleSelection([{}]);
  finishDiscovery();
  await unavailable;
  assert(!replacement && fixture.querySelector('[role="alert"]').textContent.includes('503'), 'Discovery failure leaves the existing image and metadata untouched');
  passed.push('Crop discovery, authored metadata, atomic replacement, concurrent edits and selection guards');

  fixture.innerHTML = metadataHtml;
  decorateImage(fixture.firstElementChild);
  const responsivePicture = fixture.querySelector('picture');
  const responsiveSources = [...responsivePicture.querySelectorAll('source')];
  assert(responsiveSources.length === 2
    && responsiveSources[0].media === '(min-width: 900px)'
    && responsiveSources[1].media === '(min-width: 600px)', 'Art direction orders desktop before tablet');
  const desktopUrl = new URL(responsiveSources[0].srcset);
  const tabletUrl = new URL(responsiveSources[1].srcset);
  const mobileUrl = new URL(responsivePicture.querySelector('img').src);
  assert(desktopUrl.searchParams.get('smartcrop') === 'Large'
    && tabletUrl.searchParams.get('smartcrop') === 'Medium'
    && mobileUrl.searchParams.get('smartcrop') === 'Small', 'Aspect ratio targets select the 7:4, 4:3 and square crops');
  assert(desktopUrl.searchParams.get('width') === '1260'
    && tabletUrl.searchParams.get('width') === '700'
    && mobileUrl.searchParams.get('width') === '400', 'Responsive widths do not upscale the saved crop dimensions');
  [desktopUrl, tabletUrl, mobileUrl].forEach((url) => {
    assert(url.searchParams.getAll('smartcrop').length === 1
      && url.searchParams.getAll('width').length === 1, 'Responsive commands replace existing crop and width commands');
    assert(url.search.includes('quality=82&foo=a%2Bb&foo=c'), 'Other modifier encoding, order and duplicates survive art direction');
  });
  const responsiveHtml = responsivePicture.outerHTML;
  decorateDmImages(fixture);
  assert(fixture.querySelector('picture').outerHTML === responsiveHtml, 'Shared normalization preserves intentional responsive sources');
  const viewport = document.createElement('iframe');
  document.body.append(viewport);
  [599, 600, 899, 900].forEach((width) => {
    viewport.style.width = `${width}px`;
    viewport.getBoundingClientRect();
    const active = responsiveSources.find(
      (source) => viewport.contentWindow.matchMedia(source.media).matches,
    );
    const chosen = new URL(active?.srcset || mobileUrl);
    const expected = width < 600 ? 'Small' : 'Medium';
    assert(chosen.searchParams.get('smartcrop') === (width >= 900 ? 'Large' : expected), `Correct crop at the exact ${width}px boundary`);
  });
  viewport.remove();

  const decorateWithCrops = (href, available) => {
    const authoredImage = imageHtml(href, alt);
    fixture.innerHTML = withCropMetadata(selectedDmImage(snapshot), authoredImage, available);
    decorateImage(fixture.firstElementChild);
    return fixture.querySelector('picture');
  };
  const renamed = crops.map((item, index) => ({ ...item, name: ['Desktop', 'Arbitrary', 'Mobile'][index] }));
  const renamedPicture = decorateWithCrops(base, renamed.reverse());
  assert(new URL(renamedPicture.querySelector('img').src).searchParams.get('smartcrop') === 'Desktop'
    && new URL(renamedPicture.querySelector('source').srcset).searchParams.get('smartcrop') === 'Mobile', 'Crop names and response order do not imply viewports');
  const tied = decorateWithCrops(base, [
    { name: 'Low resolution', width: 200, height: 200 },
    { name: 'High resolution', width: 800, height: 800 },
  ]);
  assert(new URL(tied.querySelector('img').src).searchParams.get('smartcrop') === 'High resolution', 'Equal ratios prefer the higher-resolution crop');
  const singleCrop = decorateWithCrops(base, [{ name: 'Only crop', width: 400, height: 400 }]);
  assert([...singleCrop.querySelectorAll('source')].every((source) => new URL(source.srcset).searchParams.get('smartcrop') === 'Only crop'), 'A single available crop can serve all target ratios');
  [[], undefined].forEach((available) => {
    let picture;
    if (available) picture = decorateWithCrops(crop, available);
    else {
      fixture.innerHTML = imageHtml(crop, alt);
      decorateImage(fixture);
      picture = fixture.querySelector('picture');
    }
    assert(picture.querySelectorAll('source').length === 1
      && new URL(picture.querySelector('source').srcset).searchParams.get('width') === '2000'
      && new URL(picture.querySelector('img').src).searchParams.get('width') === '750', 'Absent and empty metadata use default responsive widths');
    assert(new URL(picture.querySelector('source').srcset).searchParams.get('smartcrop') === 'Wide crop', 'Width-only fallback keeps an authored crop');
  });
  const presetPicture = decorateWithCrops(`${base}?preset=Hero%20banner&quality=80&width=123`, crops);
  assert(presetPicture.querySelectorAll('source').length === 1
    && !new URL(presetPicture.querySelector('img').src).searchParams.has('smartcrop')
    && presetPicture.querySelector('source').srcset.endsWith('preset=Hero%20banner&quality=80&width=2000'), 'OpenAPI preset overrides crop matching and retains its encoding');
  const scene7Picture = decorateWithCrops('https://example.scene7.com/is/image/company/shoe:Old?wid=123&qlt=82', crops);
  assert(scene7Picture.querySelector('source').srcset === 'https://example.scene7.com/is/image/company/shoe:Large?qlt=82&wid=1260'
    && scene7Picture.querySelector('img').src.endsWith('/shoe:Small?qlt=82&wid=400'), 'Scene7 uses crop suffix and wid instead of OpenAPI commands');
  const scene7Preset = decorateWithCrops('https://example.scene7.com/is/image/company/shoe?$Hero$&wid=123&qlt=82', crops);
  assert(scene7Preset.querySelector('source').srcset.endsWith('/shoe?$Hero$&qlt=82&wid=2000')
    && !scene7Preset.querySelector('img').src.includes(':Small'), 'Scene7 preset token is preserved verbatim in width-only mode');
  const genericHref = 'https://images.example.com/photo.jpg?quality=80';
  const genericPicture = decorateWithCrops(genericHref, []);
  assert(!genericPicture.querySelector('source') && genericPicture.querySelector('img').src === genericHref, 'Unknown delivery services are not assigned unsupported width commands');
  passed.push('Responsive ratio matching, exact viewport boundaries, width-only fallback, presets and API-specific URL commands');

  const videoHref = 'https://delivery-example.adobeaemcloud.com/adobe/assets/urn:aaid:aem:video-test/play';
  const videoAsset = {
    'repo:id': 'urn:aaid:aem:video-test',
    'repo:name': 'sample.mp4',
    'dc:format': 'video/mp4',
  };
  const resolvedVideo = resolveAssetSelection(videoAsset, { ...config, tierType: 'delivery' });
  assert(resolvedVideo.isVideo && !resolvedVideo.isImage && resolvedVideo.href === videoHref.replace('delivery-example', 'delivery-site'), 'Video selection uses the configured delivery host and /play, not an image URL');
  const baseVideoMedia = { apiStyle: 'openapi', base: 'Base rendition', modifiers: [] };
  const baseVideoAsset = { ...videoAsset, selectedMedia: [baseVideoMedia] };
  assert(
    resolveAssetSelection(baseVideoAsset, { ...config, tierType: 'delivery' }).href === resolvedVideo.href,
    'An explicit base rendition inserts the normal video URL without requiring a viewer preset',
  );
  await Promise.all([
    { ...baseVideoMedia, base: '' },
    { ...baseVideoMedia, base: true },
    { ...baseVideoMedia, apiStyle: 'scene7' },
    { ...baseVideoMedia, viewerPreset: 'Unexpected', settings: {} },
    { ...baseVideoMedia, settings: {} },
    { ...baseVideoMedia, preset: 'Image-preset' },
    { ...baseVideoMedia, smartcrop: 'Image-crop' },
    { ...baseVideoMedia, modifiers: ['autoplay=true'] },
    { ...baseVideoMedia, modifiers: '' },
  ].map((media) => rejects(() => resolveAssetSelection({
    ...videoAsset, selectedMedia: [media],
  }, { ...config, tierType: 'delivery' }), 'Malformed or modified base renditions cannot silently discard settings')));
  const presetStyle = '/adobe/assets/urn:aaid:aem:theme-test/original/as/Video-theme.1234.css';
  const presetSettings = {
    description: null,
    modifiers: [
      { key: 'controls', value: '0' },
      { key: 'autoplay', value: '1' },
      { key: 'muted', value: '1' },
      { key: 'loop', value: '1' },
      { key: 'mode', value: 'smartCrop' },
      { key: 'transition', value: 'fade,1,2' },
      { key: 'playbackrates', value: '0.5,1,1.5' },
      { key: 'initialbitrate', value: '500' },
      { key: 'progressivebitrate', value: '0' },
      { key: 'playback', value: 'auto' },
      { key: 'isletterboxed', value: '1' },
      { key: 'themescopeid', value: 'dm-preset-test' },
      { key: 'style', value: presetStyle },
    ],
  };
  const presetMedia = { apiStyle: 'openapi', viewerPreset: 'Video-theme', settings: presetSettings };
  const presetAsset = { ...videoAsset, selectedMedia: [presetMedia] };
  const presetConfig = { preset: 'Video-theme', overrides: {} };
  const presetBaseline = videoConfigFromPreset({ name: 'Video-theme', settings: presetSettings });
  const resolvedPreset = resolveAssetSelection(presetAsset, { ...config, tierType: 'delivery' });
  assert(
    resolvedPreset.href === `${resolvedVideo.href}?viewerPreset=Video-theme`
    && presetBaseline.autoplay && !presetBaseline.controls
    && presetBaseline.muted && presetBaseline.loop
    && presetBaseline.transition === 'fade,1,2' && presetBaseline.mode === 'smartcrop',
    'Viewer preset playback settings hydrate typed controls',
  );
  const presetParams = videoViewerParams(`${videoHref}?viewerPreset=Video-theme`, {
    ...presetConfig, overrides: { autoplay: false },
  });
  assert(
    !presetParams.autoplay && presetParams.config === 'Video-theme'
    && ['controls', 'muted', 'loop', 'transition', 'mode', 'playbackrates', 'initialbitrate',
      'progressivebitrate', 'playback', 'isletterboxed', 'themescopeid', 'customcss',
      'viewerpreset', 'viewerPreset', 'settings', 'language', 'captions']
      .every((key) => !Object.hasOwn(presetParams, key))
    && !presetParams.sources.DASH.includes('?') && !presetParams.sources.HLS.includes('?'),
    'Named presets forward only the preset reference, explicit override, and required media metadata',
  );
  const untouchedParams = videoViewerParams(videoHref, presetConfig);
  assert(
    Object.keys(untouchedParams).sort().join(',') === 'config,solution,sources',
    'An untouched named preset does not freeze playback, layout, captions, or appearance defaults',
  );
  const presetCss = `
    .unrelated .video-js { --dm-accent-color: red; }
    .dm-preset-test .video-js {
      --dm-accent-color: #ffffff; --dm-icon-color: #abcdef !important;
      --dm-control-bar-scale: 0.8em; --dm-big-play-aspect-ratio: 3/1.63332;
      --dm-big-play-border-radius: 0.4em; --unknown: ignored;
    }
    .dm-preset-test .video-js { --dm-icon-color: red; --dm-control-bar-bg: #0066ff; }
    .dm-preset-test .video-js:hover { --dm-accent-color: green; }
    @media (max-width: 1px) { .dm-preset-test .video-js { --dm-accent-color: blue; } }
    .dm-preset-test .vjs-playback-rate { display: block !important; }
  `;
  const presetRequests = [];
  let deliveredPresetSettings = presetSettings;
  let deliveredPresetCss = presetCss;
  const fetchPreset = async (url, options) => {
    presetRequests.push({ url, options });
    if (new URL(url).pathname === '/adobe/assets/viewerPresets') {
      return Response.json({ items: [{ name: 'Video-theme' }, { name: 'Other-theme' }] });
    }
    const data = url.endsWith('.css') ? deliveredPresetCss
      : JSON.stringify(url.endsWith('/Other-theme')
        ? { modifiers: [{ key: 'muted', value: '1' }] } : deliveredPresetSettings);
    return new Response(data, {
      headers: { 'Content-Type': url.endsWith('.css') ? 'text/css' : 'application/json' },
    });
  };
  const loadedPreset = await loadVideoPreset(videoHref, 'Video-theme', { fetchPreset, loadStyles: true });
  assert(
    loadedPreset.styles['--dm-accent-color'] === '#ffffff'
    && loadedPreset.styles['--dm-control-bar-bg'] === '#0066ff'
    && loadedPreset.styles['--dm-icon-color'] === '#abcdef'
    && loadedPreset.styles['--dm-big-play-aspect-ratio'] === '3/1.63332'
    && !Object.hasOwn(loadedPreset.styles, '--unknown')
    && loadedPreset.transition === 'fade,1,2'
    && presetRequests[0].url === 'https://delivery-example.adobeaemcloud.com/adobe/assets/viewerPresets/Video-theme'
    && presetRequests[1].url === `https://delivery-example.adobeaemcloud.com${presetStyle}`
    && presetRequests.every(({ options }) => options.credentials === 'omit'
      && options.redirect === 'error' && options.signal instanceof AbortSignal)
    && !fixture.querySelector('.dm-preset-test'),
    'Preset hydration fetches anonymously on delivery and parses only safe scoped CSS with cascade priority',
  );
  await rejects(() => videoPresetStyles('.dm-preset-test .video-js { --dm-icon-color: url(https://evil.example/x); }', 'dm-preset-test'), 'Fetched CSS values cannot inject URLs');
  await rejects(() => loadVideoPreset(videoHref, 'Video-theme', {
    fetchPreset: async () => new Response(' '.repeat(256 * 1024 + 1), {
      headers: { 'Content-Type': 'application/json' },
    }),
  }), 'Oversized delivery responses are rejected');
  await rejects(() => loadVideoPreset(videoHref, 'Video-theme', {
    loadStyles: true,
    fetchPreset: (url, options) => (url.endsWith('.css')
      ? new Response('<html>Not a stylesheet</html>', { headers: { 'Content-Type': 'text/html' } })
      : fetchPreset(url, options)),
  }), 'A CSS endpoint returning an HTML error cannot silently hydrate an empty theme');
  await rejects(() => loadVideoPreset(videoHref, '..', { fetchPreset }), 'Preset names cannot traverse the endpoint path');
  const listRequests = [];
  const listedPresets = await loadVideoPresets(videoHref, {
    fetchPreset: async (url, options) => {
      listRequests.push({ url, options });
      return Response.json(new URL(url).searchParams.has('cursor')
        ? { items: [{ name: 'Other-theme' }, { name: 'Video-theme' }] }
        : { items: [{ name: 'Video-theme' }], cursor: 'a+b/=' });
    },
  });
  assert(
    listedPresets.join(',') === 'Other-theme,Video-theme'
      && new URL(listRequests[1].url).searchParams.get('cursor') === 'a+b/='
      && listRequests.every(({ url, options }) => new URL(url).origin === new URL(videoHref).origin
        && options.credentials === 'omit' && options.redirect === 'error'
        && !options.headers.Authorization && !options.headers['x-adobe-routing']),
    'Preset lists follow encoded cursors, deduplicate names, and stay anonymous on the correct delivery origin',
  );
  await Promise.all([
    {}, { items: [{ name: '../bad' }] }, { items: [], cursor: '' },
  ].map((value) => rejects(() => loadVideoPresets(videoHref, {
    fetchPreset: async () => Response.json(value),
  }), 'Malformed list pages cannot supply dropdown options')));
  await rejects(() => loadVideoPresets(videoHref, {
    fetchPreset: async () => Response.json({ items: [], cursor: 'repeated' }),
  }), 'A repeated list cursor cannot create an endless fetch loop');
  await rejects(() => loadVideoPresets('https://untrusted.example/play', {
    fetchPreset: async () => Response.json({ items: [] }),
  }), 'Preset discovery validates its delivery origin');
  const invalidPreset = (settings) => resolveAssetSelection({
    ...videoAsset, selectedMedia: [{ ...presetMedia, settings }],
  }, { ...config, tierType: 'delivery' });
  await Promise.all([
    null, {}, [{ ...presetMedia }, { ...presetMedia }],
    [{ ...presetMedia, apiStyle: 'scene7' }],
    [{ ...presetMedia, viewerPreset: 'bad&name' }],
    [{ ...presetMedia, settings: null }],
  ].map((selectedMedia) => rejects(() => resolveAssetSelection({
    ...videoAsset, selectedMedia,
  }, { ...config, tierType: 'delivery' }), 'Malformed or multiple video presets cannot silently insert the base video')));
  await rejects(() => invalidPreset({ modifiers: [{ key: 'autoplay', value: 'not-a-boolean' }] }), 'Preset booleans are validated before saving');
  await rejects(() => invalidPreset({ modifiers: [{ key: 'playbackrates', value: '1,0,-1' }] }), 'Invalid playback rates fail explicitly');
  await rejects(() => invalidPreset({ modifiers: [{ key: 'initialbitrate', value: '-1' }] }), 'Invalid bitrates fail explicitly');
  await rejects(() => invalidPreset({ modifiers: [{ key: 'mode', value: 'unsupported' }] }), 'Unsupported preset crop modes fail explicitly');
  assert(videoConfigFromPreset({
    name: 'Smart-crop', settings: { modifiers: [{ key: 'mode', value: 'smartCrop' }] },
  }).mode === 'smartcrop', 'Preset smart-crop modes normalize to the saved lowercase viewer parameter');
  await rejects(() => invalidPreset({ modifiers: [{ key: 'unknown-option', value: '1' }] }), 'Unsupported preset options are reported instead of discarded');
  await rejects(() => invalidPreset({ modifiers: [{ key: 'themescopeid', value: 'class another' }] }), 'Theme class injection is rejected');
  await Promise.all([
    'https://untrusted.example/theme.css',
    '//untrusted.example/theme.css',
    'http://localhost:8080/theme.css',
    '/adobe/assets/urn:aaid:aem:theme-test/original/as/theme.css?auth=secret',
    '/adobe/assets/urn:aaid:aem:theme-test/original/as/theme.js',
  ].map((style) => rejects(() => invalidPreset({ style }), 'Preset styles must be credential-free CSS assets on the video delivery origin')));
  await rejects(() => videoViewerParams(`${videoHref}?viewerPreset=Other`, presetConfig), 'The URL and JSON preset identity must agree');
  await Promise.all([
    {}, { preset: 'Video-theme' }, { preset: null, overrides: null },
    { preset: 'Video-theme', overrides: { viewerPreset: {} } },
    { preset: 'Video-theme', overrides: {}, settings: presetSettings },
  ].map((value) => rejects(() => validateVideoConfig(value), 'Malformed config envelopes are rejected')));
  await rejects(() => videoViewerParams(`${videoHref}?viewerPreset=Video-theme&viewerPreset=Other`, presetConfig), 'Duplicate preset query parameters are rejected');
  await rejects(() => videoViewerParams(`${videoHref}?viewerPreset=Video-theme&autoplay=true`, presetConfig), 'Other video query parameters remain forbidden');
  passed.push('Live video preset references, sparse overrides, scoped CSS hydration, and input validation');
  await rejects(() => resolveAssetSelection(videoAsset, config), 'Video also requires author-tier delivery approval');
  await rejects(() => resolveImageSelection(videoAsset, { ...config, tierType: 'delivery' }), 'Image-only resolver stays image-only');
  const viewerConfig = validateVideoSettings({
    autoplay: true,
    muted: true,
    loop: true,
    controls: false,
    transition: 'slide,-1,0.3',
    captionsLang: 'en',
    captions: [{
      src: 'https://captions.example.com/english.vtt?version=2',
      label: 'English <not markup>',
      language: 'en',
      kind: 'captions',
      default: true,
    }],
    styles: {
      '--dm-control-bar-bg': 'rgba(20, 30, 40, 0.8)',
      '--dm-accent-color': '#ff6600',
      '--dm-icon-color': 'white',
      '--dm-big-play-bg': 'transparent',
      '--dm-progress-rail-bg': 'hsl(220, 20%, 30%)',
      '--dm-control-bar-scale': '1.2em',
      '--dm-border-color': '#fff',
      '--dm-big-play-border-radius': '0',
      '--dm-big-play-aspect-ratio': '16/9',
      '--dm-big-play-scale': '1.5rem',
      '--a11y-slider-track-color': '#7e96ab',
    },
  });
  const viewerParams = videoViewerParams(videoHref, { preset: null, overrides: viewerConfig });
  assert(viewerParams.autoplay && !viewerParams.controls
    && viewerParams.language === 'en'
    && viewerParams.sources.DASH === videoHref.replace('/play', '/manifest.mpd')
    && viewerParams.sources.HLS === videoHref.replace('/play', '/manifest.m3u8')
    && !Object.hasOwn(viewerParams, 'posterimage')
    && Array.isArray(viewerParams.captions), 'Embed API receives normalized playback/layout keys, caption objects, language, and asset manifests');
  assert(
    !Object.hasOwn(videoViewerParams(videoHref), 'posterimage')
    && !Object.hasOwn(presetParams, 'posterimage')
    && videoViewerParams(videoHref, { preset: null, overrides: { ...viewerConfig, mode: '' } }).posterimage
      === videoHref.replace('/play', '/as/thumbnail.jpeg?preferwebp=true'),
    'Default and preset Smart Crop omit the poster parameter; disabling Smart Crop restores the thumbnail',
  );
  assert(
    !('styles' in viewerParams) && !('isletterboxed' in viewerParams),
    'CSS styles are not forwarded as viewer parameters',
  );
  await Promise.all([
    null, [], 'color:red', { '--unknown': 'red' }, { color: 'red' },
    { '--dm-accent-color': 'url(https://example.com/a.svg)' },
    { '--dm-accent-color': 'red; background: url(https://example.com)' },
    { '--dm-accent-color': 'var(--site-color)' },
    { '--dm-icon-color': 123 }, { '--dm-icon-color': 'not-a-color' },
    { '--dm-control-bar-scale': '-1em' }, { '--dm-big-play-scale': '0px' },
    { '--dm-big-play-border-radius': 'calc(1px + 2px)' },
    { '--dm-big-play-aspect-ratio': '16/0' },
  ].map((styles) => rejects(() => validateVideoSettings({ styles }), 'Invalid CSS names, values, and declarations are rejected')));
  await rejects(() => validateVideoSettings({ controls: 'false' }), 'String booleans are rejected');
  await Promise.all([true, null, 'unsupported'].map(
    (mode) => rejects(() => validateVideoSettings({ mode }), 'Smart-crop mode rejects invalid types and values'),
  ));
  await rejects(() => validateVideoSettings({ transition: 'slide,-2,0.3' }), 'Invalid transition delays are rejected');
  await rejects(() => validateVideoSettings({ customcss: 'https://example.com/style.css' }), 'Unconfigured viewer options cannot bypass the UI');
  await rejects(() => validateVideoSettings({
    // eslint-disable-next-line no-script-url -- Rejected regression payload.
    captions: [{ ...viewerConfig.captions[0], src: 'javascript:alert(1)' }],
  }), 'Unsafe caption URL rejected');
  await rejects(() => validateVideoSettings({
    captions: [viewerConfig.captions[0], viewerConfig.captions[0]],
  }), 'Multiple default tracks are rejected');
  await rejects(() => videoViewerParams('https://untrusted.example/adobe/assets/urn:aaid:aem:test/play', {}), 'Untrusted viewer hosts rejected');
  await rejects(() => videoViewerParams(`${videoHref}?controls=false`, {}), 'Query parameters cannot silently override JSON configuration');
  const videoHtml = baseVideoHtml(videoHref, alt, viewerConfig);
  await checkVideoLayout();
  passed.push('Cross-browser normal/Smart Crop sizing, fluid layouts, centered controls, and fullscreen isolation');
  fixture.innerHTML = videoHtml;
  assert(readVideoSettings(fixture.firstElementChild).captions[0].label.includes('<not markup>')
    && !fixture.querySelector('not'), 'Viewer Config is ordinary escaped JSON text');
  decorateDmImages(fixture);
  assert(fixture.querySelector('a') && !fixture.querySelector('img'), 'Shared image normalization leaves video URLs alone');
  const appendHead = document.head.append.bind(document.head);
  const originalFetch = window.fetch;
  const originalViewers = window.dmviewers;
  const embeds = [];
  const loaderRequests = [];
  let failedLoader = false;
  let failedInit = false;
  let pauseInit = false;
  let finishInit;
  let disposedPlayers = 0;
  const cropResizes = [];
  class MockVideoViewer {
    constructor(options) {
      this.options = options;
      embeds.push(options);
    }

    async init() {
      if (failedInit) throw new Error('Viewer initialization failed');
      const { params } = this.options;
      const inherited = params.config ? videoConfigFromPreset({
        name: params.config, settings: deliveredPresetSettings,
      }) : videoDefaults;
      const effective = { ...inherited, ...params };
      if (!effective.controls) {
        throw new TypeError("Cannot read properties of undefined (reading 'progressControl')");
      }
      const video = document.createElement('video');
      video.className = 'video-js';
      video.controls = effective.controls;
      video.autoplay = effective.autoplay;
      video.muted = effective.muted;
      const container = document.getElementById(this.options.containerId);
      container.replaceChildren(video);
      if (params.config) {
        container.classList.add('dm-preset-test');
        const theme = document.createElement('style');
        theme.textContent = presetCss;
        container.append(theme);
      }
      if (pauseInit) await new Promise((resolve) => { finishInit = resolve; });
      return {
        player: { controls(value) { video.controls = value; } },
        smartCropManager: {
          handleResize() { cropResizes.push(container.id); },
        },
        dispose() { video.remove(); disposedPlayers += 1; },
      };
    }
  }
  document.head.append = (...elements) => {
    elements.forEach((element) => {
      if (element.tagName !== 'SCRIPT' || !element.src.endsWith('/DMVideoViewer.js')) {
        appendHead(element);
        return;
      }
      loaderRequests.push(element.src);
      window.dmviewers = { VideoViewer: MockVideoViewer };
      queueMicrotask(() => (failedLoader ? element.onerror() : element.onload()));
    });
  };
  window.fetch = fetchPreset;
  try {
    const firstVideoBlock = fixture.firstElementChild;
    const secondVideoBlock = new DOMParser().parseFromString(baseVideoHtml(videoHref, alt, {
      ...viewerConfig, controls: true, mode: '', styles: { '--dm-accent-color': '#00ff00' },
    }), 'text/html').body.firstElementChild;
    fixture.append(secondVideoBlock);
    await Promise.all([decorateVideo(firstVideoBlock), decorateVideo(secondVideoBlock)]);
    const viewerStyles = document.createElement('style');
    viewerStyles.textContent = '.video-js { --dm-accent-color: #fff; --dm-control-bar-scale: 1em; }';
    fixture.append(viewerStyles);
    const containers = [...fixture.querySelectorAll('.dm-video-player')];
    assert(
      !fixture.querySelector('iframe') && fixture.querySelectorAll('video').length === 2
      && containers[0].id !== containers[1].id
      && embeds.every((embed) => document.getElementById(embed.containerId)),
      'Concurrent videos use the direct embed constructor with distinct inline containers, not iframes',
    );
    assert(loaderRequests.length === 1
      && loaderRequests[0] === 'https://delivery-example.adobeaemcloud.com/adobe/assets/urn:aaid:aem:dmviewers-html5/as/DMVideoViewer.js'
      && embeds[0].params.sources.DASH === viewerParams.sources.DASH
      && !Object.hasOwn(embeds[0].params, 'posterimage')
      && embeds[1].params.posterimage === videoHref.replace('/play', '/as/thumbnail.jpeg?preferwebp=true')
      && embeds[0].params.captions[0].language === 'en'
      && embeds[0].params.muted && embeds[0].params.controls
      && containers[0].getAttribute('aria-label') === alt
      && JSON.parse(containers[0].dataset.viewerConfig).overrides.muted
      && !fixture.textContent.includes('Viewer Config'), 'One shared delivery loader receives media URLs derived from /play and options from saved JSON');
    assert(
      !containers[0].querySelector('video').controls
      && containers[1].querySelector('video').controls
      && embeds[0].params.mode === 'smartcrop' && embeds[1].params.mode === ''
      && !JSON.parse(containers[0].dataset.viewerConfig).overrides.controls,
      'Controls initialize before saved visibility applies, and each player receives its own saved smart-crop mode',
    );
    assert(
      getComputedStyle(containers[0].querySelector('.video-js')).getPropertyValue('--dm-accent-color').trim() === '#ff6600'
      && getComputedStyle(containers[1].querySelector('.video-js')).getPropertyValue('--dm-accent-color').trim() === '#00ff00'
      && getComputedStyle(containers[1].querySelector('.video-js')).getPropertyValue('--dm-control-bar-scale').trim() === '1em'
      && getComputedStyle(containers[0].querySelector('.video-js')).getPropertyValue('--dm-big-play-aspect-ratio').trim() === '16/9',
      'Saved theme overrides reach the actual player and remain isolated between concurrent videos',
    );
    const laterPlayerElement = document.createElement('div');
    laterPlayerElement.className = 'video-js';
    containers[0].append(laterPlayerElement);
    assert(
      getComputedStyle(laterPlayerElement).getPropertyValue('--dm-accent-color').trim() === '#ff6600',
      'Instance-scoped styles also apply to viewer elements created after initialization',
    );
    laterPlayerElement.remove();
    fixture.hidden = false;
    const settleSize = async () => {
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    };
    const playerVideo = containers[0].querySelector('.video-js');
    playerVideo.classList.add('vjs-fluid');
    viewerStyles.textContent += ' .video-js.vjs-fluid { height: 0; padding-top: 56.25%; }';
    const authoredConfig = containers[0].dataset.viewerConfig;
    const sizes = [
      [480, 1], [599, 1], [600, 4 / 3], [899, 4 / 3], [900, 16 / 9], [1100, 16 / 9],
    ];
    await sizes.reduce(async (previous, [width, ratio]) => {
      await previous;
      fixture.style.width = `${width}px`;
      await settleSize();
      const bounds = containers[0].getBoundingClientRect();
      const normalBounds = containers[1].getBoundingClientRect();
      assert(
        Math.abs(bounds.width - width) < 1
        && Math.abs(bounds.height - width / ratio) < 1,
        `Smart Crop frame follows its container at the ${width}px breakpoint`,
      );
      assert(
        Math.abs(normalBounds.height - (width * 9) / 16) < 1,
        'Smart Crop disabled keeps the original 16:9 frame',
      );
      assert(
        Math.abs(playerVideo.getBoundingClientRect().height - bounds.height) < 1
        && getComputedStyle(playerVideo).paddingTop === '0px',
        'Fluid viewer styling cannot leave a mismatched frame inside Smart Crop mode',
      );
    }, Promise.resolve());
    assert(
      cropResizes.filter((id) => id === containers[0].id).length >= 6
      && !cropResizes.includes(containers[1].id)
      && containers[0].dataset.viewerConfig === authoredConfig,
      'Parent-only resizing refreshes the crop, stays instance-scoped, and preserves saved settings',
    );
    fixture.hidden = true;
    fixture.style.removeProperty('width');
    fixture.replaceChildren();
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    assert(disposedPlayers === 2, 'Removing inline players disposes viewer resources');
    const resizesAfterRemoval = cropResizes.length;
    await settleSize();
    assert(cropResizes.length === resizesAfterRemoval, 'Removing players stops Smart Crop resize callbacks');
    passed.push('Container-width Smart Crop video frames, exact breakpoints, fluid sizing, and resize cleanup');

    const detachedVideo = new DOMParser().parseFromString(videoHtml, 'text/html').body.firstElementChild;
    detachedVideo.remove();
    const embedsBeforeMount = embeds.length;
    await decorateVideo(detachedVideo);
    assert(embeds.length === embedsBeforeMount, 'Detached EW decoration does not initialize before mounting or block replacement');
    fixture.append(detachedVideo);
    await detachedVideo.querySelector('.dm-video-player').ready;
    assert(
      detachedVideo.querySelector('video') && !detachedVideo.querySelector('video').controls
      && getComputedStyle(detachedVideo.querySelector('.video-js')).getPropertyValue('--dm-accent-color').trim() === '#ff6600',
      'Mounting an EW-decorated replacement initializes the viewer with its saved configuration',
    );
    fixture.replaceChildren();
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    assert(disposedPlayers === 3, 'Removing a deferred replacement disposes its player');

    deliveredPresetSettings = {
      modifiers: [{ key: 'muted', value: '1' }, { key: 'mode', value: 'smartcrop' }],
    };
    fixture.innerHTML = videoBlockHtml(videoHref, alt, presetConfig);
    await decorateVideo(fixture.firstElementChild);
    assert(
      fixture.querySelector('video') && !fixture.querySelector('[role="alert"]')
      && embeds.at(-1).params.config === 'Video-theme'
      && Object.keys(embeds.at(-1).params).sort().join(',') === 'config,solution,sources'
      && fixture.firstElementChild.dataset.mode === 'smartcrop'
      && fixture.querySelector('video').muted,
      'An untouched named preset renders without explicit settings and uses its effective Smart Crop mode',
    );
    deliveredPresetSettings = presetSettings;
    fixture.replaceChildren();
    await new Promise((resolve) => { setTimeout(resolve, 0); });

    const retryHtml = baseVideoHtml(videoHref.replace('delivery-example', 'delivery-retry'), alt, {});
    failedLoader = true;
    fixture.innerHTML = retryHtml;
    await decorateVideo(fixture.firstElementChild);
    assert(fixture.querySelector('[role="alert"]'), 'Delivery loader failures are visible');
    failedLoader = false;
    fixture.innerHTML = retryHtml;
    await decorateVideo(fixture.firstElementChild);
    assert(fixture.querySelector('video') && loaderRequests.length === 3, 'A failed loader is retried rather than cached permanently');
    failedInit = true;
    fixture.innerHTML = videoHtml;
    await decorateVideo(fixture.firstElementChild);
    assert(fixture.querySelector('[role="alert"]'), 'Embed initialization failures are visible');
    failedInit = false;
    pauseInit = true;
    fixture.innerHTML = videoHtml;
    const lateInitialization = decorateVideo(fixture.firstElementChild);
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    assert(
      getComputedStyle(fixture.querySelector('.video-js')).getPropertyValue('--dm-accent-color').trim() === '#ff6600',
      'Appearance applies while viewer initialization is still pending',
    );
    const disposedBeforeRemoval = disposedPlayers;
    fixture.replaceChildren();
    finishInit();
    await lateInitialization;
    assert(disposedPlayers === disposedBeforeRemoval + 1, 'A viewer removed during initialization is disposed when initialization finishes');
    pauseInit = false;
    fixture.innerHTML = videoBlockHtml(videoHref, alt, {
      ...presetConfig, overrides: { autoplay: false, styles: { '--dm-accent-color': '#123456' } },
    });
    assert(hasEditableVideoConfig(fixture.firstElementChild), 'Preset blocks serialize exactly the same envelope as Base');
    await decorateVideo(fixture.firstElementChild);
    const editableEmbed = embeds[embeds.length - 1];
    assert(
      fixture.querySelector('video') && !fixture.querySelector('video').controls
      && !editableEmbed.params.autoplay && editableEmbed.params.config === 'Video-theme'
      && !('loop' in editableEmbed.params) && !('mode' in editableEmbed.params)
      && !('playbackrates' in editableEmbed.params) && !('themescopeid' in editableEmbed.params)
      && !fixture.querySelector('link[rel="stylesheet"]')
      && getComputedStyle(fixture.querySelector('.video-js')).getPropertyValue('--dm-accent-color').trim() === '#123456'
      && getComputedStyle(fixture.querySelector('.video-js')).getPropertyValue('--dm-icon-color').trim() === '#abcdef',
      'Named preset playback and CSS inherit live while only explicit per-instance deltas override them',
    );
    const savedLiveVideo = videoBlockHtml(videoHref, alt, {
      ...presetConfig, overrides: { autoplay: false },
    });
    deliveredPresetSettings = {
      modifiers: [{ key: 'autoplay', value: '1' }, { key: 'muted', value: '1' }],
    };
    fixture.innerHTML = savedLiveVideo;
    await decorateVideo(fixture.firstElementChild);
    assert(
      !fixture.querySelector('video').autoplay && fixture.querySelector('video').muted
      && fixture.firstElementChild.dataset.mode === ''
      && !('mode' in embeds.at(-1).params) && !('muted' in embeds.at(-1).params),
      'Backend preset changes reach untouched playback/layout values without replacing explicit author edits',
    );
    deliveredPresetSettings = presetSettings;
  } finally {
    document.head.append = appendHead;
    window.fetch = originalFetch;
    window.dmviewers = originalViewers;
  }
  fixture.innerHTML = '<div class="dm-video wide" data-block-index="97">'
    + '<div><div>Video</div><div>Old</div></div></div>';
  const videoSnapshot = {
    editable: true,
    selection: { blockIndex: 0 },
    html: fixture.innerHTML,
  };
  assert(selectedDmVideo(videoSnapshot)?.classList.contains('wide'), 'Video destination uses EW block ordinal');
  const authoredVideoBlock = selectedDmVideo(videoSnapshot);
  const replacementVideo = baseVideoHtml(videoHref, alt, viewerConfig, authoredVideoBlock);
  fixture.innerHTML = replacementVideo;
  const clearedVideo = baseVideoHtml(videoHref, alt, {}, fixture.firstElementChild);
  fixture.innerHTML = clearedVideo;
  assert(!fixture.querySelector('[data-block-index]') && fixture.querySelector('.wide')
    && fixture.firstElementChild.children.length === 2
    && readVideoSettings(fixture.firstElementChild).captions.length === 0, 'Replacing a video retains variants and clears old configuration without duplicate rows');

  fixture.innerHTML = '<p id="status"></p><div id="video-configurator" hidden></div><button id="select" disabled>Select</button>';
  let videoSubscriber;
  let videoInsertion;
  let videoOptions;
  const videoPanel = mountPanel({
    root: fixture,
    fetchPreset,
    resolveSelection: (asset) => ({ href: videoHref, alt, isVideo: asset === videoAsset }),
    actions: {
      subscribeLiveDocument(callback) { videoSubscriber = callback; },
      sendHTML(value, options) {
        videoInsertion = value;
        videoOptions = options;
        return Promise.resolve({ ok: true });
      },
    },
  });
  videoSubscriber({ editable: true, html: '<body></body>', selection: { blockIndex: null } });
  videoPanel.handleAssetSelection([videoAsset]);
  assert(!fixture.querySelector('#video-configurator').hidden && !videoInsertion
    && fixture.querySelector('[name="mode"]').checked, 'Choosing a video reveals its configurator with smart crop on by default without inserting');
  fixture.querySelector('[name="loop"]').checked = true;
  fixture.querySelector('#video-configurator .configurator-close').click();
  assert(
    fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#select').disabled && !videoInsertion,
    'Closing a newly selected video clears the pending selection without inserting',
  );
  videoPanel.handleAssetSelection([videoAsset]);
  assert(
    !fixture.querySelector('#video-configurator').hidden
    && !fixture.querySelector('[name="loop"]').checked,
    'Reselecting a video after closing starts from saved settings, not the cancelled draft',
  );
  assert(!fixture.querySelector('[name="isLetterBoxed"]'), 'Letterbox is no longer an authoring option');
  const viewerTabs = fixture.querySelector('sp-tabs');
  await viewerTabs.updateComplete;
  const appearanceTab = viewerTabs.querySelector('sp-tab[value="appearance"]');
  const behaviorTab = viewerTabs.querySelector('sp-tab[value="behavior"]');
  assert(
    viewerTabs.selected === 'appearance'
    && viewerTabs.querySelector('sp-tab-panel[value="appearance"]').selected
    && !viewerTabs.querySelector('sp-tab-panel[value="behavior"]').selected,
    'Viewer settings initially show Appearance and hide Behavior',
  );
  behaviorTab.click();
  await viewerTabs.updateComplete;
  const autoplayControl = fixture.querySelector('[name="autoplay"]');
  await autoplayControl.updateComplete;
  autoplayControl.shadowRoot.querySelector('input').click();
  assert(autoplayControl.checked, 'Spectrum switch interaction updates its checked value');
  fixture.querySelector('[name="muted"]').checked = true;
  appearanceTab.click();
  await viewerTabs.updateComplete;
  const accentControl = fixture.querySelector('[name="--dm-accent-color"]');
  await accentControl.updateComplete;
  const accentInput = accentControl.shadowRoot.querySelector('input');
  accentInput.value = '#123456';
  accentInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  assert(
    accentControl.closest('.video-color-field').querySelector('sp-swatch').color === '#123456',
    'Color input changes update the Spectrum swatch',
  );
  const controlSizeSlider = fixture.querySelector('sp-slider[data-style="--dm-control-bar-scale"]');
  const playSizeSlider = fixture.querySelector('sp-slider[data-style="--dm-big-play-scale"]');
  const radiusSlider = fixture.querySelector('sp-slider[data-style="--dm-big-play-border-radius"]');
  const shapeSlider = fixture.querySelector('sp-slider[data-style="--dm-big-play-aspect-ratio"]');
  assert(
    !fixture.querySelector('sp-textfield[name="--dm-control-bar-scale"], sp-textfield[name="--dm-big-play-scale"], sp-textfield[name="--dm-big-play-aspect-ratio"], sp-textfield[name="--dm-big-play-border-radius"]')
    && !fixture.querySelector('.video-shape-preview, .video-play-shape'),
    'Sizes, corner radius, and shape use sliders without raw text fields or a button preview',
  );
  const changeSlider = async (slider, value) => {
    await slider.updateComplete;
    const range = slider.shadowRoot.querySelector('input[type="range"]');
    range.value = value;
    range.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  };
  await shapeSlider.updateComplete;
  const shapeRange = shapeSlider.shadowRoot.querySelector('input[type="range"]');
  shapeRange.value = '0.25';
  shapeRange.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  assert(
    fixture.querySelector('.video-shape-ratio').textContent === '1:4',
    'Shape ratio readout follows native slider input immediately, before the change event',
  );
  await shapeSlider.updateComplete;
  assert(
    shapeRange.value === '0.25',
    'Ratio readout updates do not overwrite the native slider position during keyboard or drag input',
  );
  const accentSwatch = accentControl.closest('.video-color-field').querySelector('sp-swatch');
  await accentSwatch.updateComplete;
  accentSwatch.click();
  const accentPicker = document.getElementById(accentSwatch.getAttribute('aria-controls'));
  assert(
    !accentPicker.hidden && accentSwatch.getAttribute('aria-expanded') === 'true',
    'The color swatch opens an accessible interactive picker',
  );
  await changeSlider(accentPicker.querySelector('sp-slider'), '25');
  assert(
    accentControl.value === 'rgba(18, 52, 86, 0.25)',
    'Opacity-only changes preserve exact authored RGB channels',
  );
  const colorArea = accentPicker.querySelector('sp-color-area');
  colorArea.color = 'rgb(255, 0, 0)';
  colorArea.dispatchEvent(new Event('change', { bubbles: true }));
  await changeSlider(accentPicker.querySelector('sp-slider'), '25');
  assert(
    accentControl.value === 'rgba(255, 0, 0, 0.25)'
    && accentSwatch.color === accentControl.value,
    'Visual color selection and opacity synchronize the saved CSS value and swatch',
  );
  accentPicker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert(
    accentPicker.hidden && accentSwatch.getAttribute('aria-expanded') === 'false',
    'Escape closes the picker without discarding the chosen color',
  );
  await changeSlider(controlSizeSlider, '1.5');
  await changeSlider(playSizeSlider, '2');
  await changeSlider(shapeSlider, '1.25');
  assert(
    fixture.querySelector('.video-shape-ratio').textContent === '5:4'
    && shapeSlider.getAriaHandleText(1.25) === '5 to 4',
    'Changing the shape slider updates its visible and accessible ratio readouts',
  );
  await changeSlider(radiusSlider, '1.5');
  behaviorTab.click();
  await viewerTabs.updateComplete;
  assert(
    autoplayControl.checked && fixture.querySelector('[name="muted"]').checked
    && accentControl.value === 'rgba(255, 0, 0, 0.25)'
    && controlSizeSlider.value === 1.5 && shapeSlider.value === 1.25,
    'Switching settings tabs preserves playback, colors, and slider drafts',
  );
  accentControl.value = 'not-a-color';
  await videoPanel.handleSelection([videoAsset]);
  assert(
    !videoInsertion && viewerTabs.selected === 'appearance',
    'Invalid appearance settings reveal their tab and prevent saving from Behavior',
  );
  accentControl.value = 'rgba(255, 0, 0, 0.25)';
  fixture.querySelector('[name="effect"]').value = 'slide';
  fixture.querySelector('[data-action="add-caption"]').click();
  await videoPanel.handleSelection([videoAsset]);
  assert(
    !videoInsertion && viewerTabs.selected === 'behavior'
    && fixture.querySelector('[name="src"]').invalid,
    'Missing caption settings reveal Behavior instead of focusing an invisible control',
  );
  fixture.querySelector('[name="src"]').value = viewerConfig.captions[0].src;
  fixture.querySelector('[name="language"]').value = 'en';
  fixture.querySelector('[name="label"]').value = 'English';
  appearanceTab.click();
  await viewerTabs.updateComplete;
  await videoPanel.handleSelection([videoAsset]);
  const insertedVideo = new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video');
  assert(
    !Object.hasOwn(readVideoConfig(insertedVideo).overrides, 'mode')
      && readVideoConfig(insertedVideo).preset === null,
    'Untouched Base Smart Crop inherits the block default instead of saving a redundant override',
  );
  assert(!videoOptions && readVideoSettings(insertedVideo).autoplay
    && readVideoSettings(insertedVideo).styles['--dm-accent-color'] === 'rgba(255, 0, 0, 0.25)'
    && readVideoSettings(insertedVideo).styles['--dm-big-play-border-radius'] === '1.5em'
    && readVideoSettings(insertedVideo).styles['--dm-control-bar-scale'] === '1.5em'
    && readVideoSettings(insertedVideo).styles['--dm-big-play-scale'] === '2em'
    && readVideoSettings(insertedVideo).styles['--dm-big-play-aspect-ratio'] === '1.25/1'
    && !('--dm-icon-color' in readVideoSettings(insertedVideo).styles)
    && readVideoSettings(insertedVideo).transition.startsWith('slide,')
    && readVideoSettings(insertedVideo).captions[0].language === 'en'
    && insertedVideo.querySelector('a').href === videoHref, 'New video insertion saves /play and UI-configured JSON together');
  videoSubscriber({ ...videoSnapshot, html: replacementVideo.replace('class="dm-video wide"', 'class="dm-video wide" data-block-index="97"') });
  videoPanel.handleAssetSelection([]);
  videoPanel.handleAssetSelection([videoAsset]);
  assert(fixture.querySelector('[name="loop"]').checked
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#ff6600'
    && controlSizeSlider.value === 1.2 && playSizeSlider.value === 1.5 && radiusSlider.value === 0
    && fixture.querySelector('[name="src"]').value === viewerConfig.captions[0].src, 'Reselecting the existing asset restores its saved configuration');
  const preciseStyles = {
    ...viewerConfig.styles,
    '--dm-control-bar-scale': '96px',
    '--dm-big-play-scale': '1.234567rem',
    '--dm-big-play-aspect-ratio': '3/1.63332',
    '--dm-big-play-border-radius': '50%',
  };
  videoSubscriber({
    ...videoSnapshot,
    html: baseVideoHtml(videoHref, alt, { ...viewerConfig, styles: preciseStyles })
      .replace('class="dm-video"', 'class="dm-video" data-block-index="97"'),
  });
  await videoPanel.handleSelection([videoAsset]);
  const preciseVideo = new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video');
  assert(
    readVideoSettings(preciseVideo).styles['--dm-control-bar-scale'] === '96px'
    && readVideoSettings(preciseVideo).styles['--dm-big-play-scale'] === '1.234567rem'
    && readVideoSettings(preciseVideo).styles['--dm-big-play-aspect-ratio'] === '3/1.63332'
    && readVideoSettings(preciseVideo).styles['--dm-big-play-border-radius'] === '50%'
    && controlSizeSlider.max >= 96,
    'Untouched sliders preserve exact saved units, ratios, precision, and values outside the default range',
  );
  await changeSlider(controlSizeSlider, '25');
  await changeSlider(radiusSlider, '75');
  fixture.querySelector('[name="loop"]').checked = false;
  fixture.querySelector('[name="--dm-accent-color"]').value = '';
  await videoPanel.handleSelection([videoAsset]);
  assert(
    videoOptions.replace && videoOptions.expected.blockIndex === 0
    && !readVideoSettings(new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video')).loop
    && readVideoSettings(new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video')).styles['--dm-control-bar-scale'] === '25px'
    && readVideoSettings(new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video')).styles['--dm-big-play-border-radius'] === '75%'
    && !('--dm-accent-color' in readVideoSettings(new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video')).styles),
    'Existing DM Video replacement is guarded, saves edited options, and clears blank style overrides',
  );
  fixture.querySelector('[data-reset-style="--dm-control-bar-scale"]').click();
  fixture.querySelector('[data-reset-style="--dm-big-play-aspect-ratio"]').click();
  fixture.querySelector('[data-reset-style="--dm-big-play-border-radius"]').click();
  await videoPanel.handleSelection([videoAsset]);
  const resetVideo = new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video');
  assert(
    !('--dm-control-bar-scale' in readVideoSettings(resetVideo).styles)
    && !('--dm-big-play-aspect-ratio' in readVideoSettings(resetVideo).styles)
    && !('--dm-big-play-border-radius' in readVideoSettings(resetVideo).styles)
    && readVideoSettings(resetVideo).styles['--dm-big-play-scale'] === '1.234567rem'
    && controlSizeSlider.value === 1,
    'Reset restores viewer defaults by removing only the selected slider overrides',
  );
  videoSubscriber({
    ...videoSnapshot,
    html: baseVideoHtml(videoHref, alt, {
      styles: { '--dm-big-play-aspect-ratio': '8/1' },
    }).replace('class="dm-video"', 'class="dm-video" data-block-index="97"'),
  });
  await videoPanel.handleSelection([videoAsset]);
  const customShape = new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video');
  assert(
    readVideoSettings(customShape).styles['--dm-big-play-aspect-ratio'] === '8/1',
    'An untouched legacy shape outside the new slider range is not overwritten',
  );
  await changeSlider(shapeSlider, '3.75');
  await videoPanel.handleSelection([videoAsset]);
  const boundedShape = new DOMParser().parseFromString(videoInsertion, 'text/html').querySelector('.dm-video');
  assert(
    readVideoSettings(boundedShape).styles['--dm-big-play-aspect-ratio'] === '3.75/1'
    && shapeSlider.min === 0.25 && shapeSlider.max === 4,
    'Editing a legacy shape still uses the fixed 1:4 to 4:1 quarter-step slider range',
  );
  videoInsertion = undefined;
  videoSubscriber({ ...videoSnapshot, editable: false });
  await videoPanel.handleSelection([videoAsset]);
  assert(!videoInsertion && fixture.querySelector('[role="alert"]'), 'Read-only documents reject video insertion');
  videoSubscriber({ editable: true, html: '<body></body>', selection: { blockIndex: null } });
  videoPanel.handleAssetSelection([documentedAsset]);
  assert(fixture.querySelector('#video-configurator').hidden, 'Image selection hides the video configurator');
  passed.push('Video URL resolution, configuration UI, captions, validation, new insertion, guarded reconfiguration and rendering');

  fixture.innerHTML = '<p id="status"></p><div id="selector"></div>'
    + '<section id="video-configurator" hidden></section>'
    + '<button id="choose-asset" hidden>Choose another asset</button><button id="select" disabled>Select</button>';
  const firstLayoutVideo = replacementVideo.replace('class="dm-video wide"', 'class="dm-video wide" data-block-index="97"');
  const otherVideoHref = videoHref.replace('video-test', 'other-video');
  const otherLayoutVideo = baseVideoHtml(otherVideoHref, 'Other video', {
    muted: true, styles: { '--dm-accent-color': '#123456' },
  }).replace('class="dm-video"', 'class="dm-video" data-block-index="98"');
  const layoutSnapshot = {
    html: firstLayoutVideo + otherLayoutVideo,
    editable: true,
    selection: { blockIndex: 0 },
  };
  let layoutSubscriber;
  let assetResolutions = 0;
  let rejectVideoUpdate = false;
  const layoutUpdates = [];
  const layoutPanel = mountPanel({
    root: fixture,
    fetchPreset,
    resolveSelection: () => {
      assetResolutions += 1;
      return { href: videoHref, alt, isVideo: true };
    },
    actions: {
      subscribeLiveDocument(callback) { layoutSubscriber = callback; },
      sendHTML(htmlValue, options) {
        layoutUpdates.push({ html: htmlValue, ...options });
        return Promise.resolve(rejectVideoUpdate ? { ok: false, error: 'conflict' } : { ok: true });
      },
    },
  });
  layoutSubscriber({ ...layoutSnapshot, selection: { blockIndex: null } });
  layoutPanel.handleAssetSelection([documentedAsset]);
  layoutSubscriber(layoutSnapshot);
  assert(
    fixture.querySelector('#selector').hidden && !fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#video-configurator').classList.contains('editing')
    && fixture.querySelector('#select').textContent === 'Update video'
    && !fixture.querySelector('#select').disabled
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#ff6600',
    'Layout selection replaces the asset browser with saved video settings without selecting an asset',
  );
  layoutPanel.handleAssetSelection([]);
  fixture.querySelector('[name="--dm-accent-color"]').value = '#abcdef';
  fixture.querySelector('#video-configurator .configurator-close').click();
  assert(
    !fixture.querySelector('#selector').hidden && fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#select').disabled && !layoutUpdates.length,
    'Closing Layout video settings returns to the picker without saving',
  );
  fixture.querySelector('#choose-asset').click();
  assert(
    fixture.querySelector('#selector').hidden
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#ff6600',
    'Back to settings reloads the saved video configuration after closing',
  );
  fixture.querySelector('[name="loop"]').checked = false;
  fixture.querySelector('[name="--dm-accent-color"]').value = '#654321';
  const updatedLayoutSnapshot = { ...layoutSnapshot, html: `${layoutSnapshot.html}<p>Unrelated edit</p>` };
  layoutSubscriber(updatedLayoutSnapshot);
  assert(
    !fixture.querySelector('[name="loop"]').checked
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#654321',
    'Repeated selection and unrelated document updates preserve unsaved configurator edits',
  );
  await layoutPanel.handleSelection([]);
  const savedLayoutVideo = new DOMParser().parseFromString(layoutUpdates[0].html, 'text/html').querySelector('.dm-video');
  assert(
    assetResolutions === 0 && layoutUpdates.length === 1 && layoutUpdates[0].replace
    && layoutUpdates[0].expected.html === updatedLayoutSnapshot.html
    && layoutUpdates[0].expected.blockIndex === 0
    && savedLayoutVideo.querySelector('a').href === videoHref
    && readVideoSettings(savedLayoutVideo).styles['--dm-accent-color'] === '#654321',
    'Updating a selected Layout video preserves its asset and uses guarded replacement, not CA resolution',
  );
  const secondLayoutSnapshot = { ...layoutSnapshot, selection: { blockIndex: 1 } };
  layoutSubscriber(secondLayoutSnapshot);
  assert(fixture.querySelector('[name="--dm-accent-color"]').value === '#123456'
    && !fixture.querySelector('[name="loop"]').checked, 'Selecting another video loads that block rather than the previous draft');
  layoutSubscriber({ ...secondLayoutSnapshot, editable: false });
  await layoutPanel.handleSelection([]);
  assert(
    fixture.querySelector('#select').disabled && layoutUpdates.length === 1,
    'Read-only Layout selection cannot update an existing video',
  );
  layoutSubscriber(secondLayoutSnapshot);
  fixture.querySelector('#choose-asset').click();
  assert(!fixture.querySelector('#selector').hidden && fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#select').disabled, 'Choose another asset opens the picker and clears stale asset selections');
  layoutPanel.handleAssetSelection([videoAsset]);
  fixture.querySelector('#choose-asset').click();
  assert(
    fixture.querySelector('#selector').hidden
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#123456',
    'Back to video settings restores the selected block without replacing its asset',
  );
  fixture.querySelector('#choose-asset').click();
  const resolutionsBeforeReplacement = assetResolutions;
  layoutPanel.handleAssetSelection([videoAsset]);
  await layoutPanel.handleSelection([videoAsset]);
  assert(
    assetResolutions === resolutionsBeforeReplacement + 2
      && layoutUpdates[1].expected.blockIndex === 1
    && new DOMParser().parseFromString(layoutUpdates[1].html, 'text/html').querySelector('a').href === videoHref,
    'Choosing a different asset resolves delivery for preset discovery and rechecks approval before replacement',
  );
  layoutSubscriber({ ...layoutSnapshot, selection: { blockIndex: null } });
  assert(
    !fixture.querySelector('#selector').hidden && fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#choose-asset').hidden && fixture.querySelector('#select').disabled,
    'Leaving a video block restores the picker without leaving a stale update action enabled',
  );
  layoutSubscriber({ ...layoutSnapshot, html: firstLayoutVideo.replace(videoHref, 'https://untrusted.example/play') });
  assert(fixture.querySelector('#status').getAttribute('role') === 'alert'
    && fixture.querySelector('#select').disabled, 'Invalid saved video URLs do not enable direct updates');
  layoutSubscriber(layoutSnapshot);
  rejectVideoUpdate = true;
  await layoutPanel.handleSelection([]);
  assert(
    fixture.querySelector('#status').textContent.includes('could not confirm')
    && fixture.querySelector('#status').textContent.includes('conflict'),
    'A rejected guarded video update is reported rather than silently treated as a save',
  );
  passed.push('Layout-selected video editing, draft preservation, block switching, picker navigation, and guarded updates');

  fixture.innerHTML = '<p id="status"></p><div id="video-configurator" hidden></div>'
    + '<button id="select" disabled>Select</button>';
  let presetSubscriber;
  const presetInsertions = [];
  let presetFetch = fetchPreset;
  let releasePreset;
  presetFetch = async (url, options) => {
    if (url.endsWith('/Video-theme')) await new Promise((resolve) => { releasePreset = resolve; });
    return fetchPreset(url, options);
  };
  const presetPanel = mountPanel({
    root: fixture,
    fetchPreset: (url, options) => presetFetch(url, options),
    resolveSelection: (asset) => resolveAssetSelection(asset, { ...config, tierType: 'delivery' }),
    actions: {
      subscribeLiveDocument(callback) { presetSubscriber = callback; },
      sendHTML(value, options) {
        presetInsertions.push({ html: value, options });
        return Promise.resolve({ ok: true });
      },
    },
  });
  const presetReady = () => waitFor(
    () => !fixture.querySelector('#video-configurator form').hidden,
    'Video preset hydration timed out',
  );
  presetSubscriber({ editable: true, html: '', selection: { blockIndex: null } });
  presetPanel.handleAssetSelection([presetAsset]);
  assert(fixture.querySelector('#select').disabled, 'Confirmation waits for preset and CSS hydration');
  await presetPanel.handleSelection([presetAsset]);
  assert(!presetInsertions.length, 'Premature SDK completion cannot save unhydrated defaults');
  releasePreset();
  presetFetch = fetchPreset;
  await presetReady();
  assert(
    presetInsertions.length === 0
    && fixture.querySelector('[name="mode"]').checked
    && fixture.querySelector('[name="autoplay"]').checked
    && !fixture.querySelector('[name="controls"]').checked
    && fixture.querySelector('[name="delay"]').value === 1
    && fixture.querySelector('[name="duration"]').value === 2
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#ffffff'
    && fixture.querySelector('[data-style="--dm-control-bar-scale"]').value === 0.8,
    'Selecting a preset hydrates playback, transitions, colors, and sizes without inserting anything',
  );
  await presetPanel.handleSelection([presetAsset]);
  const untouchedBlock = new DOMParser().parseFromString(presetInsertions.pop().html, 'text/html').querySelector('.dm-video');
  assert(
    JSON.stringify(readVideoConfig(untouchedBlock)) === JSON.stringify(presetConfig),
    'Confirming an untouched preset saves its name and an empty overrides object',
  );
  fixture.querySelector('[name="autoplay"]').checked = false;
  fixture.querySelector('#video-configurator .configurator-close').click();
  assert(
    fixture.querySelector('#video-configurator').hidden
    && fixture.querySelector('#select').disabled && !presetInsertions.length,
    'Closing preset settings clears the pending selection without saving',
  );
  presetPanel.handleAssetSelection([presetAsset]);
  await presetReady();
  assert(
    fixture.querySelector('[name="autoplay"]').checked,
    'Reselecting a preset after closing discards the cancelled draft and restores preset settings',
  );
  fixture.querySelector('[name="autoplay"]').checked = false;
  const smartCropSwitch = fixture.querySelector('[name="mode"]');
  await smartCropSwitch.updateComplete;
  smartCropSwitch.shadowRoot.querySelector('input').click();
  presetPanel.handleAssetSelection([presetAsset]);
  assert(
    !fixture.querySelector('[name="autoplay"]').checked,
    'Repeated callbacks for the same video and preset preserve draft edits',
  );
  assert(!smartCropSwitch.checked, 'The smart-crop switch can be turned off and repeated preset callbacks preserve its draft');
  const anotherPreset = {
    ...presetAsset,
    selectedMedia: [{ ...presetMedia, viewerPreset: 'Other-theme', settings: { modifiers: [{ key: 'muted', value: '1' }] } }],
  };
  presetPanel.handleAssetSelection([anotherPreset]);
  await presetReady();
  assert(
    !fixture.querySelector('[name="autoplay"]').checked
    && fixture.querySelector('[name="controls"]').checked
    && fixture.querySelector('[name="muted"]').checked
    && fixture.querySelector('[name="delay"]').value === 2,
    'A different preset on the same video resets to the new preset rather than keeping stale settings',
  );
  assert(!smartCropSwitch.checked, 'A preset without a crop mode inherits native Smart Crop off');
  const confirmBaseVideo = async (baseAsset) => {
    presetPanel.handleAssetSelection([anotherPreset]);
    presetPanel.handleAssetSelection([baseAsset]);
    await presetPanel.handleSelection([baseAsset]);
    const baseVideo = new DOMParser().parseFromString(presetInsertions.pop().html, 'text/html').querySelector('.dm-video');
    const baseConfig = readVideoSettings(baseVideo);
    assert(
      readVideoConfig(baseVideo).preset === null && !baseConfig.muted && baseConfig.controls
      && baseConfig.mode === 'smartcrop'
      && !Object.keys(readVideoConfig(baseVideo).overrides).length
      && baseVideo.querySelector('a').href === resolvedVideo.href,
      'Choosing the implicit or explicit base video clears preset metadata, URL reference, and settings',
    );
  };
  await confirmBaseVideo(videoAsset);
  await confirmBaseVideo(baseVideoAsset);
  presetPanel.handleAssetSelection([presetAsset]);
  await presetReady();
  fixture.querySelector('[name="autoplay"]').checked = false;
  smartCropSwitch.checked = false;
  fixture.querySelector('[name="--dm-accent-color"]').value = '#123456';
  await presetPanel.handleSelection([presetAsset]);
  const savedPresetHtml = presetInsertions[0].html;
  const savedPreset = new DOMParser().parseFromString(savedPresetHtml, 'text/html').querySelector('.dm-video');
  assert(
    savedPreset.querySelector('a').href === resolvedPreset.href
    && readVideoConfig(savedPreset).preset === 'Video-theme'
    && !readVideoConfig(savedPreset).overrides.autoplay
    && readVideoConfig(savedPreset).overrides.mode === ''
    && videoViewerParams(savedPreset.querySelector('a').href, readVideoConfig(savedPreset)).mode === ''
    && readVideoConfig(savedPreset).overrides.styles['--dm-accent-color'] === '#123456'
    && Object.keys(readVideoConfig(savedPreset).overrides).sort().join(',') === 'autoplay,mode,styles'
    && hasEditableVideoConfig(savedPreset),
    'CCA Select saves the preset reference and only edited fields atomically',
  );
  deliveredPresetSettings = {
    ...presetSettings,
    modifiers: presetSettings.modifiers.map((item) => {
      if (item.key === 'loop') return { ...item, value: '0' };
      if (item.key === 'transition') return { ...item, value: 'fade,3,0.75' };
      return item;
    }),
  };
  deliveredPresetCss = presetCss.replace('0.8em', '1.1em').replace('#ffffff', '#eeeeee');
  presetSubscriber({
    editable: true,
    selection: { blockIndex: 0 },
    html: savedPresetHtml.replace('class="dm-video"', 'class="dm-video" data-block-index="0"'),
  });
  await presetReady();
  assert(
    !fixture.querySelector('[name="autoplay"]').checked
    && !fixture.querySelector('[name="mode"]').checked
    && !fixture.querySelector('[name="controls"]').checked
    && !fixture.querySelector('[name="loop"]').checked
    && fixture.querySelector('[name="delay"]').value === 3
    && fixture.querySelector('[data-style="--dm-control-bar-scale"]').value === 1.1
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#123456',
    'Reopening imports current backend playback and CSS while preserving explicit overrides',
  );
  fixture.querySelector('[name="muted"]').checked = false;
  await presetPanel.handleSelection([]);
  const updatedPreset = new DOMParser().parseFromString(presetInsertions[1].html, 'text/html').querySelector('.dm-video');
  assert(
    presetInsertions[1].options.replace
    && updatedPreset.querySelector('a').href === resolvedPreset.href
    && readVideoConfig(updatedPreset).overrides.muted === false
    && readVideoConfig(updatedPreset).overrides.mode === ''
    && !Object.hasOwn(readVideoConfig(updatedPreset).overrides, 'transition')
    && !Object.hasOwn(readVideoConfig(updatedPreset).overrides, 'loop')
    && hasEditableVideoConfig(updatedPreset),
    'Guarded updates preserve inheritance and add only newly edited fields',
  );
  fixture.querySelector('[name="autoplay"]').checked = true;
  fixture.querySelector('[name="--dm-accent-color"]').value = '';
  fixture.querySelector('[name="--dm-accent-color"]').dispatchEvent(new Event('change'));
  await changeSlider(fixture.querySelector('[data-style="--dm-control-bar-scale"]'), '2');
  fixture.querySelector('[data-reset-style="--dm-control-bar-scale"]').click();
  await presetPanel.handleSelection([]);
  const revertedPreset = new DOMParser().parseFromString(presetInsertions.at(-1).html, 'text/html').querySelector('.dm-video');
  assert(
    !Object.hasOwn(readVideoConfig(revertedPreset).overrides, 'autoplay')
    && !Object.hasOwn(readVideoConfig(revertedPreset).overrides, 'styles')
    && fixture.querySelector('[name="--dm-accent-color"]').value === '#eeeeee'
    && fixture.querySelector('[data-style="--dm-control-bar-scale"]').value === 1.1,
    'Reverting edits or resetting appearance removes overrides and restores current inherited values',
  );
  fixture.querySelector('[data-action="reset-video-overrides"]').click();
  await presetPanel.handleSelection([]);
  const resetPreset = new DOMParser().parseFromString(presetInsertions.at(-1).html, 'text/html').querySelector('.dm-video');
  assert(
    JSON.stringify(readVideoConfig(resetPreset)) === JSON.stringify(presetConfig)
    && fixture.querySelector('[name="mode"]').checked,
    'Reset to preset releases all explicit overrides without dropping the preset reference',
  );
  presetSubscriber({
    editable: true,
    selection: { blockIndex: 0 },
    html: videoBlockHtml(resolvedPreset.href, alt, {
      preset: 'Video-theme', overrides: { muted: true },
    }).replace('class="dm-video"', 'class="dm-video" data-block-index="0"'),
  });
  await presetReady();
  await presetPanel.handleSelection([]);
  const explicitMatchingPreset = new DOMParser().parseFromString(presetInsertions.at(-1).html, 'text/html').querySelector('.dm-video');
  assert(
    readVideoConfig(explicitMatchingPreset).overrides.muted === true,
    'An existing explicit override survives when a backend update happens to match its value',
  );
  presetSubscriber({ editable: true, html: '', selection: { blockIndex: null } });
  presetFetch = async (url, options) => {
    if (url.endsWith('/Video-theme')) await new Promise((resolve) => { releasePreset = resolve; });
    return fetchPreset(url, options);
  };
  presetPanel.handleAssetSelection([presetAsset]);
  presetPanel.handleAssetSelection([anotherPreset]);
  await presetReady();
  releasePreset();
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  assert(
    fixture.querySelector('[name="viewerPreset"]').value === 'Other-theme'
    && !fixture.querySelector('[name="autoplay"]').checked,
    'A late result from a previous preset cannot overwrite the current selection',
  );
  presetFetch = async () => new Response('', { status: 503 });
  presetPanel.handleAssetSelection([presetAsset]);
  await waitFor(() => fixture.querySelector('#video-configurator [role="alert"]'), 'Preset failure was not shown');
  const beforeFailedSave = presetInsertions.length;
  await presetPanel.handleSelection([presetAsset]);
  assert(
    fixture.querySelector('#select').disabled && presetInsertions.length === beforeFailedSave,
    'Failed preset loading cannot save fallback values or reuse an earlier draft',
  );
  presetFetch = fetchPreset;
  fixture.querySelector('[data-action="retry-video-preset"]').click();
  await presetReady();
  assert(!fixture.querySelector('#select').disabled, 'Failed preset loading can be retried safely');
  deliveredPresetSettings = presetSettings;
  deliveredPresetCss = presetCss;
  const invalidPresetAsset = {
    ...presetAsset, selectedMedia: [{ ...presetMedia, settings: null }],
  };
  presetPanel.handleAssetSelection([invalidPresetAsset]);
  const insertionCount = presetInsertions.length;
  await presetPanel.handleSelection([invalidPresetAsset]);
  assert(
    fixture.querySelector('#status').getAttribute('role') === 'alert'
    && fixture.querySelector('#select').disabled && presetInsertions.length === insertionCount,
    'Invalid presets disable pending confirmation and cannot reuse a previous valid draft',
  );
  presetPanel.handleAssetSelection([presetAsset]);
  await presetReady();
  const presetPicker = fixture.querySelector('[name="viewerPreset"]');
  await waitFor(
    () => [...presetPicker.querySelectorAll('sp-menu-item')].some((item) => item.value === 'Other-theme'),
    'Preset list options did not load',
  );
  assert(
    presetPicker.value === 'Video-theme'
      && fixture.querySelector('.video-preset-settings sp-field-label').textContent === 'Viewer preset',
    'The prominently labeled picker shows the selected preset and API-provided alternatives',
  );
  const choosePreset = async (name) => {
    presetPicker.value = name || ':base';
    presetPicker.dispatchEvent(new Event('change', { bubbles: true }));
    await presetReady();
  };
  fixture.querySelector('[name="--dm-accent-color"]').value = '#123456';
  await choosePreset('Other-theme');
  await presetPanel.handleSelection([presetAsset]);
  const switchedPreset = new DOMParser().parseFromString(presetInsertions.at(-1).html, 'text/html').querySelector('.dm-video');
  assert(
    readVideoConfig(switchedPreset).preset === 'Other-theme'
      && !Object.keys(readVideoConfig(switchedPreset).overrides).length
      && new URL(switchedPreset.querySelector('a').href).searchParams.get('viewerPreset') === 'Other-theme'
      && fixture.querySelector('[name="muted"]').checked,
    'Changing the dropdown loads the chosen preset, clears previous edits, and saves a consistent URL and reference',
  );
  await choosePreset(null);
  await presetPanel.handleSelection([presetAsset]);
  const noPreset = new DOMParser().parseFromString(presetInsertions.at(-1).html, 'text/html').querySelector('.dm-video');
  assert(
    readVideoConfig(noPreset).preset === null
      && !Object.keys(readVideoConfig(noPreset).overrides).length
      && !new URL(noPreset.querySelector('a').href).search
      && fixture.querySelector('[name="mode"]').checked,
    'No preset restores block defaults and clears the old preset URL even when the asset picker still holds it',
  );
  presetFetch = (url, options) => (new URL(url).pathname === '/adobe/assets/viewerPresets'
    ? new Response('', { status: 503 }) : fetchPreset(url, options));
  await choosePreset('Other-theme');
  const retryList = fixture.querySelector('[data-action="retry-video-preset-list"]');
  await waitFor(() => !retryList.hidden, 'Failed list discovery did not expose a retry');
  assert(
    !fixture.querySelector('#select').disabled && presetPicker.value === 'Other-theme',
    'A list failure does not block valid preset settings or silently replace the selected preset',
  );
  fixture.querySelector('[name="--dm-accent-color"]').value = '#123456';
  presetFetch = fetchPreset;
  retryList.click();
  await waitFor(
    () => !fixture.querySelector('.video-preset-list-status').textContent,
    'Preset list retry did not recover',
  );
  assert(
    retryList.hidden && fixture.querySelector('[name="--dm-accent-color"]').value === '#123456',
    'Successful list recovery hides its retry without changing the draft',
  );
  passed.push('CCA live preset dropdown, list pagination/retry, CSS hydration, sparse saves, resets, stale loads, and guarded updates');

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
  const linkHtml = imageHtml(crop, alt, { asLink: config.insertAsLink });
  const linkDocument = new DOMParser().parseFromString(linkHtml, 'text/html');
  const link = linkDocument.querySelector('a');
  assert(!link.hasAttribute('data-edit-as') && link.textContent === crop, 'Link mode produces a visible URL without image-edit semantics');
  const parsedLink = ProseParser.fromSchema(getSchema()).parse(linkDocument.body);
  const textNode = parsedLink.firstChild.firstChild;
  assert(textNode.isText && textNode.marks.some((mark) => mark.type.name === 'link' && mark.attrs.href === crop), 'Official EW schema renders link mode as linked text, not an image');
  const linkDoc = new Y.Doc();
  aem2doc(`<body><main><div>${linkHtml}</div></main></body>`, linkDoc);
  const storedLink = new DOMParser().parseFromString(doc2aem(linkDoc), 'text/html');
  assert(!storedLink.querySelector('[data-edit-as], img')
    && storedLink.querySelector('a').getAttribute('href') === crop, 'Link mode survives serialization with complete rendition URL');
  decorateDmImages(storedLink.body);
  assert(storedLink.querySelector('img').getAttribute('src') === crop, 'Plain delivery link still renders as an image on the site');
  linkDoc.destroy();
  const cropDoc = new Y.Doc();
  aem2doc(`<body><main><div>${metadataHtml}</div></main></body>`, cropDoc);
  const storedCrops = new DOMParser().parseFromString(doc2aem(cropDoc), 'text/html');
  const storedBlock = storedCrops.querySelector('.dm-image');
  assert(storedBlock && readSmartCrops(storedBlock)[1].aspectRatio.width === 4, 'Crop metadata survives official EW save/load serialization');
  assert(storedBlock.querySelector('a').getAttribute('href') === crop, 'Image URL stays associated with its crop list after serialization');
  cropDoc.destroy();
  const manualCropDoc = new Y.Doc();
  const manualCropHtml = withCropMetadata(selectedDmImage(snapshot), html, [{
    ...crops[0],
    crop: {
      x: 100, y: 50, width: 300, height: 300, sourceWidth: 741, sourceHeight: 414,
    },
  }]);
  aem2doc(`<body><main><div>${manualCropHtml}</div></main></body>`, manualCropDoc);
  const manualCropBlock = new DOMParser().parseFromString(doc2aem(manualCropDoc), 'text/html').querySelector('.dm-image');
  const storedRectangle = readSmartCrops(manualCropBlock)[0].crop;
  assert(
    storedRectangle.x === 100 && storedRectangle.y === 50
    && storedRectangle.width === 300 && storedRectangle.sourceWidth === 741,
    'Edited crop coordinates and source dimensions survive the official EW/DA serialization roundtrip',
  );
  manualCropDoc.destroy();
  const cropLinkDoc = new Y.Doc();
  const linkMetadataHtml = withCropMetadata(selectedDmImage(snapshot), linkHtml, crops);
  aem2doc(`<body><main><div>${linkMetadataHtml}</div></main></body>`, cropLinkDoc);
  const storedCropLink = new DOMParser().parseFromString(doc2aem(cropLinkDoc), 'text/html');
  assert(readSmartCrops(storedCropLink.querySelector('.dm-image')).length === 3
    && !storedCropLink.querySelector('[data-edit-as]'), 'Link mode also preserves per-image metadata without forcing image semantics');
  cropLinkDoc.destroy();
  const videoDoc = new Y.Doc();
  aem2doc(`<body><main><div>${videoHtml}</div></main></body>`, videoDoc);
  const storedVideo = new DOMParser().parseFromString(doc2aem(videoDoc), 'text/html').querySelector('.dm-video');
  assert(storedVideo.querySelector('a').getAttribute('href') === videoHref
    && readVideoSettings(storedVideo).styles['--dm-accent-color'] === '#ff6600'
    && readVideoSettings(storedVideo).captions[0].label === viewerConfig.captions[0].label
    && readVideoSettings(storedVideo).transition === viewerConfig.transition, 'Video URL and viewer/caption JSON survive the official EW/DA serialization roundtrip');
  videoDoc.destroy();
  const presetDoc = new Y.Doc();
  aem2doc(`<body><main><div>${savedPresetHtml}</div></main></body>`, presetDoc);
  const storedPreset = new DOMParser().parseFromString(doc2aem(presetDoc), 'text/html').querySelector('.dm-video');
  assert(
    storedPreset.querySelector('a').getAttribute('href') === resolvedPreset.href
    && !readVideoConfig(storedPreset).overrides.autoplay
    && hasEditableVideoConfig(storedPreset)
    && readVideoConfig(storedPreset).overrides.mode === ''
    && readVideoConfig(storedPreset).overrides.styles['--dm-accent-color'] === '#123456',
    'Named URL and sparse overrides survive official EW/DA serialization without a snapshot',
  );
  presetDoc.destroy();
  await Promise.all(Object.keys(setTypes).map(async (type) => {
    const setDoc = new Y.Doc();
    aem2doc(`<body><main><div>${setBlockHtml(setHref, setTitle, type)}</div></main></body>`, setDoc);
    const storedSet = new DOMParser().parseFromString(doc2aem(setDoc), 'text/html').querySelector('.dm-set');
    assert(
      readSetType(storedSet) === type
      && storedSet.querySelector('a').getAttribute('href') === setViewerUrl(setHref, type)
      && storedSet.querySelector('a').title === setTitle,
      'Every set type, delivery link, and title survives the official EW/DA serialization roundtrip',
    );
    decorateDmImages(storedSet);
    await decorateSet(storedSet);
    assert(
      storedSet.querySelector('.dm-set-player') && !storedSet.querySelector('iframe'),
      'Serialized sets retain their asset URL and render an inline player after page image normalization',
    );
    setDoc.destroy();
  }));
  passed.push('Official EW schema and DA serialization roundtrip (hosted dependencies)');

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width: 640px; height: 900px; border: 0';
  const ready = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });
  frame.src = '../tools/content-advisor.html';
  document.body.append(frame);
  await ready;
  const child = frame.contentWindow;
  const childDoc = frame.contentDocument;
  let failPluginPreset = false;
  child.fetch = async (url, options) => {
    if (String(url).endsWith('/smartCrops')) return Response.json(cropResponse);
    if (String(url).includes('/adobe/assets/viewerPresets') || String(url).endsWith('.css')) {
      if (failPluginPreset) return new Response('', { status: 503 });
      return fetchPreset(String(url), options);
    }
    assert(String(url).startsWith('https://admin.da.live/config/'), 'Wrapper only reads DA config');
    return new Response(JSON.stringify({
      data: [
        { key: 'aem.repositoryId', value: 'author-example.adobeaemcloud.com' },
        { key: 'aem.asset.dm.delivery', value: 'on' },
        { key: 'aem.assets.image.type', value: 'link' },
      ],
    }));
  };
  let props;
  const pickerRenders = [];
  const rendered = new Promise((resolve) => {
    child.PureJSSelectors = {
      renderAssetSelector(container, options) {
        container.innerHTML = '<div><iframe title="Mock Content Advisor"></iframe></div>';
        props = options;
        pickerRenders.push(options);
        resolve();
      },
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
  const insertions = [];
  let closeRequests = 0;
  let resolveSecondInsertion;
  const secondInserted = new Promise((resolve) => { resolveSecondInsertion = resolve; });
  const inserted = new Promise((resolve) => {
    channel.port1.onmessage = ({ data }) => {
      if (data.action === 'subscribeLiveDocument') {
        channel.port1.postMessage({
          action: 'liveDocument', html: '<body></body>', selection: { blockIndex: null }, editable: true,
        });
      }
      if (data.action === 'sendHTML') {
        insertions.push(data.details);
        if (data.details?.replace) {
          channel.port1.postMessage({
            action: 'sdkResponse',
            requestId: data.requestId,
            result: {
              ok: true, html: data.details.html, selection: { blockIndex: 0 }, editable: true,
            },
          });
        }
        resolve(data.details);
        if (insertions.length === 2) resolveSecondInsertion(data.details);
      }
      if (data.action === 'closeLibrary') {
        closeRequests += 1;
        frame.hidden = true;
      }
    };
  });
  // The host initializes a plugin after load; let its hosted SDK import finish first.
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  child.postMessage({
    ready: true,
    token: 'mock-token-not-a-credential',
    context: { org: 'org', site: 'site' },
    capabilities: { sendHTMLReplace: 1 },
  }, window.location.origin, [channel.port2]);
  await Promise.race([
    rendered,
    new Promise((resolve, reject) => { setTimeout(() => reject(new Error('Wrapper startup timed out')), 15000); }),
  ]);
  assert(props.featureSet.includes('advisor') && props.featureSet.includes('dynamic-media'), 'Advisor and DM enabled');
  assert(
    props.version === 'PR-2345-6e685181ab1a5dc5e6152be977a0ae5ff7c1add1',
    'CCA pins the selector build containing video viewer presets',
  );
  assert(props.selectionType === 'single' && props.hideRepositorySwitcher, 'Controlled single selection');
  assert(props.noWrap === true && props.rail === false, 'CA uses the non-dialog renderer instead of the SDK focus-containing dialog');
  const hasApprovalFilter = () => props.filterSchema.some((group) => group.fields
    .some((field) => field.name === 'property=dam:assetStatus='
      && field.defaultValue?.includes('approved')));
  const hasPublicationFilter = () => props.filterSchema.some((group) => group.fields
    .some((field) => field.name === 'scene7PublishStatus'
      && field.defaultValue?.join() === 'PublishComplete'));
  const filtersEditable = () => props.filterSchema.every((group) => group.fields.every(
    (field) => !field.readOnly && (field.options || []).every((option) => !option.readOnly),
  ));
  assert(filtersEditable(), 'Mixed-context filter fields and options are editable');
  assert(
    !hasApprovalFilter() && !hasPublicationFilter(),
    'The mixed picker does not exclude published sets through a global approval requirement',
  );
  assert(props.filterSchema.some((group) => group.fields.some((field) => field.defaultValue?.includes('video/*'))), 'Selector includes videos alongside images');
  Object.values(setTypes).forEach(({ mime }) => {
    assert(
      props.filterSchema.some((group) => group.fields.some((field) => (
        field.defaultValue?.includes(mime) && field.options.some((option) => option.value === mime)
      ))),
      'Selector discovers all three set MIME types',
    );
  });
  const asset = {
    'repo:id': 'urn:aaid:aem:test',
    'repo:name': 'image.jpg',
    'dc:format': 'image/jpeg',
    _embedded: { 'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'rejected' } },
    selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Wide', modifiers: ['width=900'] }],
  };
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      props.handleSelection([asset]);
      if (childDoc.querySelector('#status').textContent.includes('not approved')) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error('EW editability update timed out'));
      }
    }, 20);
  });
  assert(childDoc.querySelector('[role="alert"]'), 'EW approval metadata rejects unapproved asset');
  assert(!childDoc.querySelector('#selection, #delivery-url, #insert, textarea'), 'No URL preview or second insertion form');
  [600, 900].forEach((height) => {
    frame.style.height = `${height}px`;
    frame.getBoundingClientRect();
    const selector = childDoc.querySelector('#selector').getBoundingClientRect();
    const footer = childDoc.querySelector('footer').getBoundingClientRect();
    assert(Math.abs(selector.bottom - footer.top) < 2
      && Math.abs(footer.bottom - child.innerHeight) < 2
      && selector.height > height * 0.7, 'Selector fills the panel above a single compact Select footer at different viewport sizes');
    assert(Math.abs(childDoc.querySelector('#selector iframe').getBoundingClientRect().height - selector.height) < 2, 'Embedded CA fills its container');
  });
  props.handleAssetSelection([asset]);
  assert(insertions.length === 0, 'Highlighting an asset does not insert before Select');
  // eslint-disable-next-line no-underscore-dangle
  asset._embedded['http://ns.adobe.com/adobecloud/rel/metadata/asset']['dam:assetStatus'] = 'approved';
  props.handleAssetSelection([asset]);
  const editor = document.createElement('div');
  editor.contentEditable = 'true';
  editor.textContent = 'Editable EW stand-in';
  document.body.prepend(editor);
  childDoc.querySelector('#select').focus();
  editor.focus();
  assert(document.activeElement === editor, 'Focus can move from the open panel to the editor');
  childDoc.querySelector('#select').click();
  props.onClose?.();
  const insertedHtml = await inserted;
  assert(insertedHtml.includes('smartcrop=Wide') && insertedHtml.includes('width=900'), 'Entry + real SDK MessageChannel preserve selected rendition');
  assert(!insertedHtml.includes('data-edit-as'), 'Configured link mode reaches SDK insertion without forcing an image');
  assert(childDoc.querySelector('#status').textContent.startsWith('Link sent'), 'CA Select sends a link directly without a second click');
  const allTypesPicker = props;
  props.handleAssetSelection([{
    ...asset,
    selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Tall', modifiers: ['width=450'] }],
  }]);
  childDoc.querySelector('#select').click();
  props.onClose?.();
  const secondHtml = await secondInserted;
  assert(insertions.length === 2 && secondHtml.includes('smartcrop=Tall'), 'The same open panel can insert a second selected rendition');
  assert(closeRequests === 0 && !frame.hidden, 'CA completion does not close the EW panel');
  channel.port1.postMessage({
    action: 'liveDocument', ...snapshot,
  });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const fileTypes = () => props.filterSchema.find((group) => group.groupKey === 'FileTypeGroup').fields[0];
  assert(
    props.key === 'image' && filtersEditable() && fileTypes().defaultValue.join() === 'image/*'
    && fileTypes().options.length === 5 && childDoc.querySelector('#selector').hidden
    && childDoc.querySelector('#select').textContent === 'Save image settings',
    'Selecting DM Image defaults to images but leaves all supported types editable without replacing the editor',
  );
  assert(hasApprovalFilter() && !hasPublicationFilter(), 'DM Image defaults to an editable approval filter, not Scene7 publication');
  const imagePicker = props;
  const imageRenderCount = pickerRenders.length;
  await imagePicker.handleSelection([asset]);
  await allTypesPicker.handleSelection([embeddedSet]);
  allTypesPicker.handleAssetSelection([asset]);
  assert(insertions.length === 2, 'Hidden picker completion and old-context callbacks cannot save image settings');
  channel.port1.postMessage({ action: 'liveDocument', ...snapshot, html: `${snapshot.html}<p>Other edit</p>` });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert(pickerRenders.length === imageRenderCount, 'Same-context notifications do not rerender the picker or clear configuration drafts');
  channel.port1.postMessage({ action: 'liveDocument', ...snapshot });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  [320, 900].forEach((width) => {
    frame.style.width = `${width}px`;
    const imageSettings = childDoc.querySelector('.image-crop-editor');
    const close = imageSettings.querySelector('.configurator-close').getBoundingClientRect();
    assert(
      imageSettings.scrollWidth <= imageSettings.clientWidth
      && close.left >= 0 && close.right <= child.innerWidth
      && close.top >= 0 && close.bottom <= child.innerHeight,
      'Image settings and Close fit narrow and wide panels',
    );
  });
  frame.style.width = '640px';
  childDoc.querySelector('.image-crop-editor .configurator-close').click();
  assert(
    childDoc.querySelector('.image-crop-editor').hidden
    && childDoc.querySelector('#select').disabled && insertions.length === 2,
    'Closing image settings returns to the picker without saving or retaining a pending selection',
  );
  assert(
    !childDoc.querySelector('#selector').hidden && fileTypes().defaultValue.join() === 'image/*',
    'Closing image settings opens the picker with editable image defaults',
  );
  props.handleAssetSelection([embeddedSet]);
  assert(childDoc.querySelector('#select').disabled, 'An incompatible selection cannot enable the image replacement action');
  props.handleAssetSelection([{
    ...asset,
    selectedMedia: [{ apiStyle: 'openapi', smartcrop: 'Tall', modifiers: ['width=450'] }],
  }]);
  childDoc.querySelector('#select').click();
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (childDoc.querySelector('#status').textContent.includes('updated with 3 Smart Crops')) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`Guarded plugin insertion failed: ${childDoc.querySelector('#status').textContent}`));
      }
    }, 20);
  });
  assert(insertions.length === 3 && insertions[2].replace
    && insertions[2].html.includes('Smart Crops') && insertions[2].html.includes('smartcrop=Tall')
    && insertions[2].expected.html === snapshot.html, 'Full plugin and real SDK save selected rendition plus discovered metadata in one guarded replacement');
  channel.port1.postMessage({
    action: 'liveDocument',
    editable: true,
    selection: { blockIndex: null },
    html: replacementVideo.replace('class="dm-video wide"', 'class="dm-video wide" data-block-index="97"'),
  });
  channel.port1.postMessage({ action: 'liveSelection', selection: { blockIndex: 0 } });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert(props.key === 'video' && filtersEditable() && fileTypes().defaultValue.join() === 'video/*'
    && fileTypes().options.length === 5, 'DM Video defaults to videos with all supported types editable while opening saved configuration');
  assert(hasApprovalFilter() && !hasPublicationFilter(), 'DM Video defaults to an editable approval filter, not Scene7 publication');
  assert(
    !childDoc.querySelector('#video-configurator').hidden && childDoc.querySelector('#selector').hidden
    && childDoc.querySelector('[name="autoplay"]').checked
    && childDoc.querySelector('#select').textContent === 'Update video'
    && childDoc.querySelector('#video-configurator').getBoundingClientRect().height > child.innerHeight * 0.8,
    'Real EW SDK live selection opens the full-height configurator without any CA asset selection',
  );
  const liveViewerTabs = childDoc.querySelector('sp-tabs');
  const checkViewerLayout = async (width, tab) => {
    frame.style.width = `${width}px`;
    frame.getBoundingClientRect();
    childDoc.querySelector(`sp-tab[value="${tab}"]`).click();
    await liveViewerTabs.updateComplete;
    const activePanel = childDoc.querySelector(`sp-tab-panel[value="${tab}"]`);
    const cards = [...activePanel.children].map((card) => card.getBoundingClientRect());
    assert(
      cards.every((card, index) => !index
      || (Math.abs(card.left - cards[index - 1].left) < 1
        && card.top >= cards[index - 1].bottom)),
      'Settings groups stack vertically rather than sharing a horizontal flex row',
    );
    const scrollingPanel = childDoc.querySelector('#video-configurator form');
    assert(
      scrollingPanel.scrollWidth <= scrollingPanel.clientWidth
      && cards.every((card) => card.right <= child.innerWidth),
      'Both settings tabs fit narrow and wide panels without horizontal scrolling',
    );
    scrollingPanel.scrollTop = scrollingPanel.scrollHeight;
    const header = childDoc.querySelector('#video-configurator .configurator-header')
      .getBoundingClientRect();
    const close = childDoc.querySelector('#video-configurator .configurator-close')
      .getBoundingClientRect();
    assert(
      close.top >= header.top && close.bottom <= header.bottom
      && close.top >= 0 && close.bottom <= child.innerHeight,
      'Close remains visible above the scrolling video settings',
    );
  };
  await checkViewerLayout(320, 'behavior');
  await checkViewerLayout(320, 'appearance');
  await checkViewerLayout(900, 'behavior');
  await checkViewerLayout(900, 'appearance');
  childDoc.querySelector('[name="loop"]').checked = false;
  const videoRenderCount = pickerRenders.length;
  const videoPicker = props;
  await videoPicker.handleSelection([videoAsset]);
  assert(
    insertions.length === 3 && !childDoc.querySelector('[name="loop"]').checked,
    'Hidden video picker callbacks cannot trigger a configuration save',
  );
  childDoc.querySelector('#choose-asset').click();
  assert(
    !childDoc.querySelector('#selector').hidden && fileTypes().defaultValue.join() === 'video/*',
    'Choose another video preserves the block-based video filter',
  );
  childDoc.querySelector('#choose-asset').click();
  assert(
    childDoc.querySelector('#selector').hidden && pickerRenders.length === videoRenderCount,
    'Returning to video configuration does not remount the picker',
  );
  childDoc.querySelector('[name="loop"]').checked = false;
  childDoc.querySelector('#select').click();
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (childDoc.querySelector('#status').textContent.startsWith('DM Video updated')) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`Video plugin insertion failed: ${childDoc.querySelector('#status').textContent}`));
      }
    }, 20);
  });
  const savedVideo = new DOMParser().parseFromString(insertions[3].html, 'text/html').querySelector('.dm-video');
  assert(
    insertions.length === 4 && insertions[3].replace
      && !readVideoSettings(savedVideo).loop && readVideoSettings(savedVideo).captions.length === 1,
    'Full plugin and real EW SDK save the configured video URL and caption JSON together',
  );
  channel.port1.postMessage({
    action: 'liveSelection', selection: { blockIndex: null },
  });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert(!childDoc.querySelector('#selector').hidden && childDoc.querySelector('#video-configurator').hidden
    && childDoc.querySelector('#select').disabled, 'Real EW SDK deselection returns to the picker without a stale insert');
  assert(
    props.key === 'all' && filtersEditable() && fileTypes().defaultValue.length === 5,
    'Leaving a supported DM block restores all supported types',
  );
  assert(!hasApprovalFilter() && !hasPublicationFilter(), 'Mixed context removes type-specific status constraints');
  props.handleAssetSelection([asset]);
  assert(!childDoc.querySelector('#select').disabled, 'An outside-block selection can be queued');
  const deselectedPicker = props;
  const setLayout = setHtml.replace('class="dm-set"', 'class="dm-set" data-block-index="97"');
  channel.port1.postMessage({
    action: 'liveDocument', editable: true, html: setLayout, selection: { blockIndex: 0 },
  });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert(props.key === 'set' && filtersEditable() && fileTypes().defaultValue.length === 5
    && fileTypes().defaultValue.join() === fileTypes().options.map(({ value }) => value).join()
    && fileTypes().options.length === 5
    && childDoc.querySelector('#select').disabled, 'DM Set defaults to images, videos, and all three set types with editable filters and clears the previous pending image');
  const publicationField = props.filterSchema.find((group) => group.groupKey === 'DynamicMediaGroup').fields[0];
  assert(
    !hasApprovalFilter() && !hasPublicationFilter()
    && publicationField.defaultValue.length === 0
    && publicationField.options[0].value === 'PublishComplete',
    'DM Set has no default status filter but keeps Published available as an editable option',
  );
  await props.handleSelection([{
    _embedded: {
      ...embeddedMetadata,
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'rejected' },
      'http://ns.adobe.com/adobecloud/rel/metadata/repository': setAsset('spinset', {
        'repo:scene7FileStatus': undefined,
      }),
    },
  }]);
  assert(
    insertions.length === 4 && childDoc.querySelector('#status').textContent.includes('not finished publishing'),
    'The real plugin rejects a set without completed publication instead of demanding approval',
  );
  await deselectedPicker.handleSelection([asset]);
  imagePicker.handleAssetSelection([asset]);
  assert(
    insertions.length === 4 && childDoc.querySelector('#select').disabled,
    'Delayed completion and highlight callbacks from prior contexts are ignored',
  );
  const renderCount = pickerRenders.length;
  channel.port1.postMessage({
    action: 'liveDocument', editable: false, html: setLayout, selection: { blockIndex: 0 },
  });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  props.handleAssetSelection([unapprovedPublishedSet]);
  assert(
    childDoc.querySelector('#select').disabled && pickerRenders.length === renderCount,
    'Read-only changes retain the context filter and disable insertion without rerendering',
  );
  channel.port1.postMessage({
    action: 'liveDocument', editable: true, html: '<body></body>', selection: { blockIndex: null },
  });
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  props.handleAssetSelection([unapprovedPublishedSet]);
  childDoc.querySelector('#select').click();
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (insertions.length === 5 && childDoc.querySelector('#status').textContent.startsWith('DM Set sent')) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`Set plugin insertion failed: ${childDoc.querySelector('#status').textContent}`));
      }
    }, 20);
  });
  const pluginSet = new DOMParser().parseFromString(insertions[4], 'text/html').querySelector('.dm-set');
  assert(
    readSetType(pluginSet) === 'spinset' && pluginSet.querySelector('a').getAttribute('href') === setLink,
    'Full plugin and real EW SDK insert a published, unapproved set without thumbnail conversion',
  );
  props.handleAssetSelection([{
    ...presetAsset,
    _embedded: {
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'approved' },
    },
  }]);
  await waitFor(() => !childDoc.querySelector('#video-configurator form').hidden, 'Plugin preset hydration timed out');
  assert(
    insertions.length === 5 && childDoc.querySelector('[name="autoplay"]').checked
    && !childDoc.querySelector('[name="controls"]').checked
    && childDoc.querySelector('[data-action="retry-video-preset"]').getClientRects().length === 0,
    'Successful preset hydration hides Retry and does not send content through the real EW SDK',
  );
  childDoc.querySelector('[name="autoplay"]').checked = false;
  childDoc.querySelector('#select').click();
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (insertions.length === 6) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`Preset plugin insertion failed: ${childDoc.querySelector('#status').textContent}`));
      }
    }, 20);
  });
  const pluginPreset = new DOMParser().parseFromString(insertions[5], 'text/html').querySelector('.dm-video');
  assert(
    pluginPreset.querySelector('a').href === `${videoHref}?viewerPreset=Video-theme`
    && !readVideoConfig(pluginPreset).overrides.autoplay
    && hasEditableVideoConfig(pluginPreset)
    && readVideoConfig(pluginPreset).preset === 'Video-theme'
    && Object.keys(readVideoConfig(pluginPreset).overrides).join(',') === 'autoplay'
    && closeRequests === 0,
    'Full CCA entry, selector callback, Select footer, and EW SDK save the preset reference and only the changed value',
  );
  props.handleAssetSelection([{
    ...baseVideoAsset,
    _embedded: {
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'approved' },
    },
  }]);
  assert(
    childDoc.querySelector('[name="controls"]').checked
    && !childDoc.querySelector('[name="autoplay"]').checked
    && !childDoc.querySelector('[name="muted"]').checked,
    'The real plugin resets preset playback settings when the selector emits a base rendition',
  );
  childDoc.querySelector('#select').click();
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (insertions.length === 7) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`Base video plugin insertion failed: ${childDoc.querySelector('#status').textContent}`));
      }
    }, 20);
  });
  const pluginBase = new DOMParser().parseFromString(insertions[6], 'text/html').querySelector('.dm-video');
  assert(
    pluginBase.querySelector('a').href === videoHref
    && readVideoConfig(pluginBase).preset === null
    && !Object.keys(readVideoConfig(pluginBase).overrides).length && closeRequests === 0,
    'Full CCA entry and EW MessageChannel insert Base with the same envelope and no stale preset overrides',
  );
  failPluginPreset = true;
  props.handleAssetSelection([{
    ...presetAsset,
    _embedded: {
      'http://ns.adobe.com/adobecloud/rel/metadata/asset': { 'dam:assetStatus': 'approved' },
    },
  }]);
  await waitFor(() => childDoc.querySelector('#video-configurator [role="alert"]'), 'Plugin preset load failure was not shown');
  const retryPreset = childDoc.querySelector('[data-action="retry-video-preset"]');
  assert(
    retryPreset.getBoundingClientRect().width > 0 && childDoc.querySelector('#select').disabled,
    'Retry is rendered after a real preset loading failure while confirmation stays disabled',
  );
  failPluginPreset = false;
  retryPreset.click();
  await waitFor(() => !childDoc.querySelector('#video-configurator form').hidden, 'Plugin preset retry timed out');
  assert(
    retryPreset.getClientRects().length === 0 && !childDoc.querySelector('#select').disabled
      && insertions.length === 7,
    'Successful retry removes the recovery button from layout without saving or changing selection',
  );
  channel.port1.close();
  editor.remove();
  frame.remove();
  passed.push('Full plugin startup, repeated direct insertion without closing EW, and full-height responsive layout');
  passed.push('Context-filtered picker, configuration routing, unchanged-context stability, stale callbacks, and read-only transitions');
  passed.push('Full plugin selector version, preset hydration, edited settings, base reset, and Select-to-EW SDK insertion');

  document.querySelector('#results').textContent = `PASS (${passed.length} groups)\n${passed.join('\n')}`;
  document.body.dataset.result = 'passed';
} catch (error) {
  document.querySelector('#results').textContent = `FAIL: ${error.stack}`;
  document.body.dataset.result = 'failed';
  throw error;
}
