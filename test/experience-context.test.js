import {
  environments, organizations, publishedSite, readExperienceContext, siteUrl,
} from '../tools/content-advisor/experience-context-client.js';
import mountExperienceContext, { renderResults } from '../tools/content-advisor/experience-context.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = async (run, message) => {
  try { await run(); } catch { return; }
  throw new Error(message);
};
const params = {
  token: 'test-token',
  imsOrg: 'test-org@AdobeOrg',
  url: 'https://example.com/?private=removed#fragment',
  verticals: ['brand_voice'],
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json' },
});
const passed = [];
const currentRepository = 'author-p123-e456.adobeaemcloud.com';
const otherRepository = 'author-p111-e222.adobeaemcloud.com';
const repository = (id, imsOrg) => ({
  _embedded: {
    'http://ns.adobe.com/adobecloud/rel/metadata/repository': {
      'repo:repositoryId': id,
      'repo:owner': { id: imsOrg },
      'repo:state': 'ACTIVE',
      'dc:title': { 'rdf:_1': { '@value': `<Test environment ${id}>` } },
    },
  },
});
const discoveryRoot = {
  children: [{
    'repo:name': 'Index.json',
    _links: { 'http://ns.adobe.com/adobecloud/rel/primary': { href: '/index' } },
  }],
};
const discoveryIndex = {
  children: [
    repository(otherRepository, 'other-org@AdobeOrg'),
    repository(currentRepository, params.imsOrg),
  ],
};

try {
  const calls = [];
  const results = await readExperienceContext({
    ...params,
    fetcher: async (url, options) => {
      calls.push({ url: new URL(url), options });
      return json({ data: { id: 'brand-1', content: '<script>unsafe()</script>' } });
    },
  });
  assert(results.length === 5 && results.every((result) => result.ok), 'Retrieve brand, segments, profile, computed, and raw');
  assert(calls[0].url.searchParams.get('url') === 'https://example.com/', 'Strip site query and fragment');
  assert(calls[3].url.pathname.endsWith('/contexts/computed/brand_voice.json') && !calls[3].url.search, 'Computed baseline has no segment');
  assert(calls[4].url.searchParams.get('match') === 'all', 'Raw fetch includes all segments');
  assert(calls.every(({ url, options }) => url.origin === 'https://experience-context.adobe.io'
    && options.method === 'GET' && options.credentials === 'omit' && options.redirect === 'error'
    && options.headers.Authorization === 'Bearer test-token'
    && options.headers['x-gw-ims-org-id'] === params.imsOrg
    && options.headers['x-api-key'] === 'darkalley'), 'Credentials confined to approved GET API requests');
  passed.push('Read-only authenticated discovery, baseline/raw paths, and credential boundaries');

  let count = 0;
  const noBrand = await readExperienceContext({
    ...params,
    fetcher: async () => { count += 1; return json({}, count === 1 ? 404 : 200); },
  });
  assert(noBrand.length === 2 && noBrand[1].name.includes('Organization brands'), '404 lists brands without choosing another brand');
  await Promise.all([401, 403, 429].map(async (status) => {
    const denied = await readExperienceContext({
      ...params, fetcher: async () => json({}, status),
    });
    assert(denied.length === 1 && !denied[0].ok, 'Stop on auth failure or rate limit');
  }));
  const missingId = await readExperienceContext({ ...params, fetcher: async () => json({ data: { id: '../bad' } }) });
  assert(missingId.length === 1 && !missingId[0].ok, 'Reject unsafe response brand ID');
  const invalidJson = await readExperienceContext({
    ...params, fetcher: async () => new Response('not JSON', { headers: { 'content-type': 'application/json' } }),
  });
  assert(!invalidJson[0].ok && invalidJson[0].status === 200, 'Do not count invalid JSON as successful retrieval');
  let profileCalls = 0;
  const expired = await readExperienceContext({
    ...params,
    fetcher: async () => {
      profileCalls += 1;
      return json({ data: { id: 'brand-1' } }, profileCalls === 3 ? 401 : 200);
    },
  });
  assert(expired.length === 3, 'Do not fetch context after profile authentication expires');
  const oversized = await readExperienceContext({
    ...params, fetcher: async () => json({ data: 'x'.repeat(1024 * 1024) }),
  });
  assert(!oversized[0].ok, 'Reject oversized context responses');
  passed.push('Unregistered brand, authorization/rate-limit gates, and malformed API responses');

  await rejects(() => readExperienceContext({ ...params, token: 'bad\nheader' }), 'Reject unsafe token');
  await rejects(() => readExperienceContext({ ...params, imsOrg: 'github-owner' }), 'GitHub organization is not an IMS organization');
  await rejects(() => readExperienceContext({ ...params, verticals: ['../profile'] }), 'Reject invalid vertical');
  await rejects(() => readExperienceContext({ ...params, verticals: ['brand_voice', 'brand_voice'] }), 'Reject duplicate vertical');
  await rejects(() => siteUrl('https://user:password@example.com'), 'Reject credentials in site URL');
  await rejects(() => siteUrl('https://127.0.0.1/'), 'Reject private local site URL');
  assert(publishedSite({ org: 'Owner', repo: 'Site' }) === 'https://main--site--owner.aem.live/', 'Use published site, not extension URL');
  assert(publishedSite({ org: 'invalid/owner', site: 'site' }) === '', 'Do not guess malformed host context');
  const orgs = await organizations('test-token', async () => json([
    { orgName: 'Test organization', orgRef: { ident: 'test-org@AdobeOrg' } },
    { orgName: 'Invalid', orgRef: { ident: 'github-owner' } },
  ]));
  assert(orgs.data.length === 1 && orgs.data[0].id === params.imsOrg, 'Only real IMS organization identifiers are offered');
  const fixture = document.querySelector('#fixture');
  renderResults(fixture, results);
  assert(!fixture.querySelector('script') && fixture.textContent.includes('<script>unsafe()</script>'), 'Render context as inert JSON text');
  passed.push('Input validation, IMS organization discovery, and safe response rendering');

  const discoveryCalls = [];
  const discovered = await environments('test-token', async (url, options) => {
    discoveryCalls.push({ url, options });
    let data = { children: [repository(currentRepository, params.imsOrg)] };
    if (url.endsWith('/')) data = discoveryRoot;
    else if (url.endsWith('/index')) {
      data = { ...discoveryIndex, _links: { next: { href: '/index?offset=2' } } };
    }
    return new Response(JSON.stringify(data), {
      headers: { 'content-type': 'application/vnd.adobecloud.directory+json' },
    });
  });
  assert(discovered.ok && discovered.data.length === 2 && discoveryCalls.length === 3, 'Follow discovery root, index, and pagination; deduplicate repositories');
  assert(discovered.data.find((repo) => repo.id === currentRepository).imsOrg === params.imsOrg, 'Read organization from repository owner metadata');
  assert(discoveryCalls.every(({ url, options }) => new URL(url).origin === 'https://aem-discovery.adobe.io'
    && options.headers['x-api-key'] === 'exc_app'
    && options.headers.Authorization === 'Bearer test-token'
    && !options.headers['x-gw-ims-org-id']
    && options.credentials === 'omit' && options.redirect === 'error'), 'Use the same discovery auth as CCA, without guessed organization or cookies');
  const assets = await environments('test-token', async (url) => json(url.endsWith('/') ? {
    children: [{ 'repo:name': 'Assets.json', _links: { 'http://ns.adobe.com/adobecloud/rel/page': { href: '/assets' } } }],
  } : discoveryIndex));
  assert(assets.ok && assets.data.length === 2, 'Support the SDK Assets.json discovery variant');
  let unsafeCalls = 0;
  const unsafe = await environments('test-token', async () => {
    unsafeCalls += 1;
    return json({ children: [{ 'repo:name': 'Index.json', _links: { 'http://ns.adobe.com/adobecloud/rel/primary': { href: 'https://untrusted.example/index' } } }] });
  });
  assert(!unsafe.ok && unsafeCalls === 1, 'Never forward the EW token to an untrusted discovery link');
  const conflicting = await environments('test-token', async () => json({
    children: [repository(currentRepository, params.imsOrg), repository(currentRepository, 'different@AdobeOrg')],
  }));
  assert(!conflicting.ok && !conflicting.data.length, 'Reject conflicting organization metadata for the same repository');
  const deniedDiscovery = await environments('test-token', async () => json({}, 403));
  assert(!deniedDiscovery.ok && deniedDiscovery.status === 403, 'Report discovery authorization failures');
  passed.push('CCA environment discovery, both root variants, pagination, owner identity, and credential boundaries');

  const host = document.createElement('div');
  host.className = 'content-advisor';
  const status = document.createElement('p');
  status.id = 'status';
  const selector = document.createElement('div');
  selector.id = 'selector';
  const footer = document.createElement('footer');
  host.append(status, selector, footer);
  fixture.replaceChildren(host);
  const originalFetch = window.fetch;
  try {
    window.fetch = async () => json({ data: { id: 'brand-1' } });
    await mountExperienceContext({ context: { org: 'owner', repo: 'site' }, token: 'test-token' }).ready;
    const form = fixture.querySelector('form');
    assert(footer.hidden, 'Probe does not expose document insertion controls');
    assert(!form.elements.environment.value && !form.elements.imsOrg.readOnly, 'Discovery failure leaves manual fallback available');
    form.elements.imsOrg.value = params.imsOrg;
    form.elements.verticals.value = 'brand_voice';
    form.requestSubmit();
    assert(form.elements.imsOrg.disabled, 'Keep organization fixed while requests are in flight');
    await new Promise(requestAnimationFrame);
    assert(status.textContent.startsWith('5/5 endpoints retrieved'), 'Real form action renders request outcomes');
    assert(!form.elements.imsOrg.disabled, 'Unlock form after completion');
    form.elements.imsOrg.dispatchEvent(new Event('input', { bubbles: true }));
    assert(!fixture.querySelector('#experience-context-results').childElementCount, 'Clear stale context after input changes');
    window.fetch = async (url) => json(new URL(url).pathname === '/' ? discoveryRoot : discoveryIndex);
    await mountExperienceContext({
      context: { org: 'owner', repo: 'site' },
      token: 'test-token',
      actions: {
        daFetch: async () => json({
          data: [
            { key: 'aem.repositoryId', value: 'author-p999-e999.adobeaemcloud.com' },
            { key: 'aem.asset.dm.delivery', value: 'on' },
          ],
        }),
      },
    }).ready;
    const unmatched = fixture.querySelector('form');
    assert(unmatched.elements.environment.options.length === 3
      && !unmatched.elements.environment.value && !unmatched.elements.imsOrg.value, 'Do not infer organization from the first accessible environment when CCA repository does not match');
  } finally {
    window.fetch = originalFetch;
  }
  passed.push('Probe form, read-only controls, request locking, and stale-result clearing');

  const frame = document.createElement('iframe');
  frame.src = '../tools/content-advisor.html';
  const ready = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });
  document.body.append(frame);
  await ready;
  const child = frame.contentWindow;
  const childDoc = frame.contentDocument;
  const actions = [];
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data }) => actions.push(data.action);
  child.fetch = async (url, options) => {
    const target = new URL(url);
    assert(options.headers.Authorization === 'Bearer mock-ew-token', 'Use token from official EW handshake');
    assert(['https://ims-na1.adobelogin.com', 'https://experience-context.adobe.io', 'https://aem-discovery.adobe.io', 'https://admin.da.live'].includes(target.origin), 'Read only approved configuration, discovery, and context services');
    if (target.origin === 'https://admin.da.live') {
      return json({
        data: [
          { key: 'aem.repositoryId', value: currentRepository },
          { key: 'aem.asset.dm.delivery', value: 'on' },
        ],
      });
    }
    if (target.origin === 'https://aem-discovery.adobe.io') {
      assert(options.headers['x-api-key'] === 'exc_app', 'Match CCA discovery client');
      return json(target.pathname === '/' ? discoveryRoot : discoveryIndex);
    }
    if (target.origin === 'https://experience-context.adobe.io') {
      assert(options.headers['x-gw-ims-org-id'] === params.imsOrg, 'Use the selected CCA environment organization for brand context');
    }
    return target.origin.includes('adobelogin')
      ? json([{ orgName: 'Test organization', orgRef: { ident: params.imsOrg } }])
      : json({ data: { id: 'brand-1' } });
  };
  try {
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    child.postMessage({
      ready: true, token: 'mock-ew-token', context: { org: 'owner', repo: 'site' },
    }, window.location.origin, [channel.port2]);
    const deadline = Date.now() + 15000;
    await new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        if (childDoc.querySelector('#experience-context-probe')
          && !childDoc.querySelector('select[name="environment"]').disabled) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          reject(new Error('Official EW probe startup timed out'));
        }
      }, 20);
    });
    const form = childDoc.querySelector('form');
    assert(child.getComputedStyle(childDoc.querySelector('footer')).display === 'none', 'Hide insertion controls before probe stylesheet finishes loading');
    assert(form.elements.siteUrl.value === publishedSite({ org: 'owner', repo: 'site' }), 'Derive site from host document context');
    assert(form.elements.environment.value === currentRepository
      && form.elements.imsOrg.value === params.imsOrg && form.elements.imsOrg.readOnly, 'Auto-match the configured CCA repository, not the first environment or GitHub organization');
    assert(form.elements.environment.options.length === 3 && !form.querySelector('img'), 'List environments and render their labels as inert text');
    assert(form.elements.environment.labels[0].textContent === 'AEM environment'
      && form.elements.environment.labels[0].control === form.elements.environment, 'Environment control has a dedicated accessible label without option text');
    form.elements.environment.value = otherRepository;
    form.elements.environment.dispatchEvent(new child.Event('change', { bubbles: true }));
    assert(form.elements.imsOrg.value === 'other-org@AdobeOrg', 'Explicit environment selection updates organization');
    form.elements.environment.value = currentRepository;
    form.elements.environment.dispatchEvent(new child.Event('change', { bubbles: true }));
    form.elements.verticals.value = 'brand_voice';
    form.requestSubmit();
    await new Promise(requestAnimationFrame);
    assert(childDoc.querySelector('#status').textContent.startsWith('5/5 endpoints retrieved'), 'Actual entry renders complete probe flow');
    assert(actions.join() === 'setTitle' && !childDoc.querySelector('#selector iframe'), 'Only the official SDK title handshake occurs; no document actions');
  } finally {
    channel.port1.close();
    frame.remove();
  }
  passed.push('Default official EW startup, configured environment discovery, organization synchronization, and no document actions');

  document.body.dataset.result = 'pass';
  document.querySelector('#results').textContent = `PASS (${passed.length} groups)\n${passed.join('\n')}`;
} catch (error) {
  document.body.dataset.result = 'fail';
  document.querySelector('#results').textContent = `FAIL\n${error.stack}`;
}
