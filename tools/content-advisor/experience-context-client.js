const API = 'https://experience-context.adobe.io';
// Public EW IMS client identifier, not an OAuth client secret.
const CLIENT_ID = 'darkalley';
const IMS = 'https://ims-na1.adobelogin.com';
export const VERTICALS = ['design_token', 'claim_guardrail', 'brand_voice', 'market_positioning'];

export function siteUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port
    || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)
    || /^\d+(?:\.\d+){3}$/.test(url.hostname)
    || /\.(?:localhost|local|internal)$/i.test(url.hostname)) {
    throw new Error('Enter a public HTTPS site URL without credentials or a port.');
  }
  url.search = '';
  url.hash = '';
  return url.href;
}

export function publishedSite(context) {
  const { org, site = context?.repo } = context || {};
  return [org, site].every((value) => typeof value === 'string' && /^[a-z0-9-]+$/i.test(value))
    ? `https://main--${site.toLowerCase()}--${org.toLowerCase()}.aem.live/` : '';
}

export function validOrg(value) {
  return typeof value === 'string' && /^[a-z0-9-]{1,128}@AdobeOrg$/i.test(value);
}

function validateToken(token) {
  if (typeof token !== 'string' || !token || token.length > 16384 || /\s/.test(token)) {
    throw new Error('Open this experiment from a signed-in EW document.');
  }
}

async function request(url, token, imsOrg, fetcher) {
  validateToken(token);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  if (imsOrg) {
    headers['x-api-key'] = CLIENT_ID;
    headers['x-gw-ims-org-id'] = imsOrg;
  }
  let status = 0;
  try {
    const response = await fetcher(url, {
      method: 'GET',
      headers,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
    });
    status = response.status;
    if (!response.ok) return { status, ok: false };
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Expected JSON.');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for (;;) {
      // eslint-disable-next-line no-await-in-loop -- Bound the streamed response before parsing it.
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) {
        controller.abort();
        throw new Error('Response too large.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return { status, ok: true, data: JSON.parse(text + decoder.decode()) };
  } catch {
    return { status, ok: false, error: 'Request unavailable, timed out, or returned invalid/oversized JSON.' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function organizations(token, fetcher = fetch) {
  const result = await request(`${IMS}/ims/organizations/v5?client_id=${CLIENT_ID}`, token, null, fetcher);
  if (!result.ok || !Array.isArray(result.data)) return { ...result, ok: false };
  return {
    ...result,
    data: result.data.filter((org) => validOrg(org?.orgRef?.ident))
      .map((org) => ({ id: org.orgRef.ident, label: String(org.orgName || org.orgRef.ident) })),
  };
}

export async function readExperienceContext({
  token, imsOrg, url, verticals = VERTICALS, fetcher = fetch,
}) {
  validateToken(token);
  if (!validOrg(imsOrg)) throw new Error('Choose an IMS organization, not the EW GitHub organization.');
  if (!Array.isArray(verticals) || !verticals.length || verticals.length > 10
    || verticals.some((value) => typeof value !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(value))
    || new Set(verticals).size !== verticals.length) {
    throw new Error('Enter one to ten unique vertical names, separated by commas.');
  }
  const results = [];
  const get = async (name, path) => {
    const result = await request(`${API}/api/v1/${path}`, token, imsOrg, fetcher);
    results.push({ name, ...result });
    return result;
  };
  const brand = await get('Brand lookup', `brands/from-url?url=${encodeURIComponent(siteUrl(url))}`);
  if (brand.status === 404) {
    await get('Organization brands (first page)', 'brands');
    return results;
  }
  if (!brand.ok) return results;
  const id = brand.data?.data?.id;
  if (typeof id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(id)) {
    results[0] = {
      name: 'Brand lookup', status: brand.status, ok: false, error: 'Missing or invalid brand ID.',
    };
    return results;
  }
  const prefix = `brands/${encodeURIComponent(id)}`;
  const segments = await get('Segments', `${prefix}/contexts/segments`);
  if (!segments.ok) return results;
  const profile = await get('Profile', `${prefix}/profile`);
  if ([401, 403, 429].includes(profile.status)) return results;
  const paths = verticals.flatMap((vertical) => [
    [`${vertical}: computed baseline`, `${prefix}/contexts/computed/${vertical}.json`],
    [`${vertical}: raw all segments`, `${prefix}/contexts/raw/${vertical}?match=all`],
  ]);
  for (let index = 0; index < paths.length; index += 1) {
    const [name, path] = paths[index];
    // eslint-disable-next-line no-await-in-loop -- Stop on auth failures or rate limits.
    const result = await get(name, path);
    if ([401, 403, 429].includes(result.status)) break;
  }
  return results;
}
