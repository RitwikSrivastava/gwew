function rows(config) {
  const sheet = config?.[':type'] === 'multi-sheet'
    ? config[config[':names']?.[0]] : config;
  if (!Array.isArray(sheet?.data)) throw new Error('EW returned an invalid configuration sheet.');
  return sheet.data;
}

export default async function loadRepositoryConfig(context, daFetch) {
  const org = encodeURIComponent(context.org);
  const site = encodeURIComponent(context.site || context.repo);
  const configs = await Promise.all([`${org}/`, `${org}/${site}/`].map(async (path) => {
    const response = await daFetch(`https://admin.da.live/config/${path}`);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`Could not read EW configuration (${response.status}).`);
    return rows(await response.json());
  }));
  const values = new Map(configs.flat().map(({ key, value }) => [key, value]));
  const repositoryId = values.get('aem.repositoryId');
  if (!repositoryId) throw new Error('Configure aem.repositoryId in the EW site configuration first.');
  const tierType = repositoryId.startsWith('delivery-') ? 'delivery' : 'author';
  const isDmEnabled = tierType === 'delivery'
    || values.get('aem.asset.dm.delivery') === 'on'
    || values.get('aem.asset.smartcrop.select') === 'on'
    || values.get('aem.assets.prod.origin')?.startsWith('delivery-');
  if (!isDmEnabled) {
    throw new Error('Enable Dynamic Media delivery (aem.asset.dm.delivery = on) for this repository.');
  }
  return {
    repositoryId,
    tierType,
    isDmEnabled,
    approvedOnly: true,
    assetOrigin: values.get('aem.assets.prod.origin') || repositoryId.replace(/^author-/, 'delivery-'),
    assetBasePath: values.get('aem.assets.prod.basepath') || '/adobe/assets',
    // The CA rendition is authoritative; site defaults must not override it.
    siteImageModifiers: null,
    mimeRenditionOverrides: {},
  };
}
