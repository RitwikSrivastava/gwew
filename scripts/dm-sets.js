export const setTypes = {
  imageset: {
    label: 'Image set', mime: 'Multipart/Related; type=application/x-ImageSet', viewer: 'ZoomViewer',
  },
  mixedmediaset: {
    label: 'Mixed-media set', mime: 'Multipart/Related; type=application/x-MixedMediaSet', viewer: 'MixedMediaViewer',
  },
  spinset: {
    label: 'Spin set', mime: 'Multipart/Related; type=application/x-SpinSet', viewer: 'SpinViewer',
  },
};

export function setTypeFromMime(value) {
  if (typeof value !== 'string') return null;
  const [mediaType, ...parameters] = value.split(';').map((part) => part.trim());
  if (mediaType.toLowerCase() !== 'multipart/related') return null;
  const types = parameters.filter((parameter) => /^type\s*=/i.test(parameter));
  if (types.length !== 1) return null;
  const match = types[0].match(/^type\s*=\s*(?:"application\/x-([a-z]+)"|application\/x-([a-z]+))$/i);
  const type = (match?.[1] || match?.[2] || '').toLowerCase();
  return Object.hasOwn(setTypes, type) ? type : null;
}

function scene7Url(value, allowSearch = false) {
  if (typeof value !== 'string') throw new Error('The selected set needs a Scene7 delivery domain and URL.');
  const url = new URL(value);
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:' || url.username || url.password || url.port
    || (!allowSearch && url.search) || url.hash || !/(?:^|\.)scene7\.com$/i.test(url.hostname)) {
    throw new Error('DM Set requires an HTTPS Scene7 URL without credentials, a port, or modifiers.');
  }
  return url;
}

function assetPath(value) {
  // eslint-disable-next-line no-control-regex -- Reject control characters in external asset names.
  const invalidCharacters = /[\u0000-\u001f\u007f?#\\]/;
  if (typeof value !== 'string' || !value.trim() || value.length > 2048
    || invalidCharacters.test(value)) {
    throw new Error('The selected set needs a valid Scene7 asset name.');
  }
  const parts = value.split('/');
  if (parts.length < 2 || parts.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('The selected set needs a Scene7 company and asset name.');
  }
  return parts;
}

export function scene7SetDeliveryUrl(domain, file) {
  const url = scene7Url(domain);
  if (url.pathname !== '/') throw new Error('The Scene7 domain must not include an asset path.');
  url.pathname = `/is/image/${assetPath(file).map(encodeURIComponent).join('/')}`;
  return url.href;
}

export function setViewerConfig(href, type) {
  if (!Object.hasOwn(setTypes, type)) throw new Error('DM Set has an unsupported set type.');
  const url = scene7Url(href, true);
  const { viewer } = setTypes[type];
  let asset;
  if (url.pathname.startsWith('/is/image/') && !url.search) {
    const file = url.pathname.slice('/is/image/'.length).split('/').map(decodeURIComponent);
    if (file.some((part) => part.includes('/'))) throw new Error('Invalid encoded Scene7 asset path.');
    asset = file.join('/');
  } else if (url.pathname === `/s7viewers/html5/${viewer}.html`) {
    const servers = {
      serverurl: `${url.origin}/is/image/`,
      contenturl: `${url.origin}/is/content/`,
      ...(type === 'mixedmediaset' ? { videoserverurl: `${url.origin}/is/content/` } : {}),
    };
    if ([...url.searchParams.keys()].some((name) => (name !== 'asset' && !Object.hasOwn(servers, name))
      || url.searchParams.getAll(name).length !== 1)
      || Object.entries(servers).some(([name, value]) => url.searchParams.has(name)
        && url.searchParams.get(name) !== value)) {
      throw new Error('DM Set requires unique viewer parameters and matching Scene7 servers.');
    }
    asset = url.searchParams.get('asset');
  } else {
    throw new Error('DM Set requires a matching Scene7 viewer URL or a legacy image-serving set URL.');
  }
  asset = assetPath(asset).join('/');
  const params = {
    asset,
    serverurl: `${url.origin}/is/image/`,
    contenturl: `${url.origin}/is/content/`,
  };
  if (type === 'mixedmediaset') params.videoserverurl = params.contenturl;
  return {
    viewer,
    scriptUrl: new URL(`/s7viewers/html5/js/${viewer}.js`, url.origin).href,
    params,
  };
}

export function setViewerUrl(href, type) {
  const { viewer, scriptUrl, params } = setViewerConfig(href, type);
  const url = new URL(`/s7viewers/html5/${viewer}.html`, scriptUrl);
  Object.entries(params).forEach(([name, value]) => url.searchParams.set(name, value));
  return url.href;
}

export function readSetType(block) {
  const rows = [...block.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'set type');
  if (rows.length !== 1) throw new Error('DM Set needs exactly one Set Type row.');
  const type = rows[0].lastElementChild.textContent.trim().toLowerCase();
  if (!Object.hasOwn(setTypes, type)) throw new Error('DM Set has an unsupported set type.');
  return type;
}
