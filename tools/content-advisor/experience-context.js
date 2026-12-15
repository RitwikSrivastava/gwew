import {
  organizations, publishedSite, readExperienceContext, VERTICALS,
} from './experience-context-client.js';

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function field(form, name, text, value = '') {
  const label = element('label', text);
  const input = element('input');
  input.name = name;
  input.value = value;
  input.required = true;
  input.autocomplete = 'off';
  label.append(input);
  form.append(label);
  return input;
}

export function renderResults(container, results) {
  container.replaceChildren();
  results.forEach((result) => {
    const details = element('details');
    const status = result.ok ? 'retrieved' : 'not retrieved';
    details.append(element('summary', `${result.name}: HTTP ${result.status || 'unavailable'} (${status})`));
    details.append(element('pre', result.ok
      ? JSON.stringify(result.data, null, 2)
      : result.error || '404: not configured/matched; 401: sign in again; 403: access denied; 429: retry later.'));
    container.append(details);
  });
}

export default function mountExperienceContext({ context, token }) {
  const root = document.querySelector('#selector');
  const status = document.querySelector('#status');
  const footer = document.querySelector('.content-advisor footer');
  if (!token) throw new Error('Open this experiment from a signed-in EW document.');
  const stylesheet = element('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('./experience-context.css', import.meta.url).href;
  document.head.append(stylesheet);
  root.classList.add('experience-context-mode');
  footer.hidden = true;
  footer.classList.add('experience-context-hidden');
  const form = element('form');
  form.id = 'experience-context-probe';
  form.append(element('h2', 'Experience Context experiment'));
  form.append(element('p', 'Read-only. No brand data or credentials are saved or inserted into the document.'));
  const url = field(form, 'siteUrl', 'Registered site URL', publishedSite(context));
  url.type = 'url';
  form.append(element('p', 'Defaults to the published main URL. Use the registered custom domain if applicable.'));
  const org = field(form, 'imsOrg', 'IMS organization ID');
  org.placeholder = 'Organization ID ending in @AdobeOrg';
  org.setAttribute('list', 'experience-context-orgs');
  const orgList = element('datalist');
  orgList.id = 'experience-context-orgs';
  const findOrgs = element('button', 'Load my IMS organizations');
  findOrgs.type = 'button';
  form.append(findOrgs, orgList);
  const verticals = field(form, 'verticals', 'Vertical names (comma-separated)', VERTICALS.join(', '));
  form.append(element('p', 'Computed JSON uses the unlabelled baseline. Raw JSON includes all segments. Policy documents, checks, and reference images are not fetched.'));
  const submit = element('button', 'Read Experience Context');
  submit.type = 'submit';
  form.append(submit);
  const output = element('section');
  output.id = 'experience-context-results';
  output.setAttribute('aria-label', 'Experience Context responses');
  root.replaceChildren(form, output);
  status.textContent = 'Choose your IMS organization, then read the site context.';
  findOrgs.addEventListener('click', async () => {
    findOrgs.disabled = true;
    submit.disabled = true;
    org.disabled = true;
    output.replaceChildren();
    status.textContent = 'Loading your IMS organizations...';
    try {
      const result = await organizations(token);
      orgList.replaceChildren();
      if (!result.ok || !result.data.length) {
        status.textContent = `Organization discovery unavailable (HTTP ${result.status || 'unavailable'}). Enter your IMS organization ID directly.`;
        return;
      }
      result.data.forEach(({ id, label }) => {
        const option = element('option');
        option.value = id;
        option.label = label;
        orgList.append(option);
      });
      if (result.data.length === 1) org.value = result.data[0].id;
      status.textContent = `${result.data.length} IMS organizations found. Choose the organization that owns this site's brand.`;
    } catch {
      status.textContent = 'Organization discovery failed. Reload the signed-in EW extension and try again.';
    } finally {
      findOrgs.disabled = false;
      submit.disabled = false;
      org.disabled = false;
    }
  });
  form.addEventListener('input', () => output.replaceChildren());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    output.replaceChildren();
    const controls = Array.from(form.querySelectorAll('input, button'));
    controls.forEach((control) => { control.disabled = true; });
    status.setAttribute('role', 'status');
    status.textContent = 'Reading Experience Context...';
    try {
      const results = await readExperienceContext({
        token,
        imsOrg: org.value.trim(),
        url: url.value.trim(),
        verticals: verticals.value.split(',').map((value) => value.trim()),
      });
      renderResults(output, results);
      const failures = results.filter((result) => !result.ok);
      status.textContent = `${results.filter((result) => result.ok).length}/${results.length} endpoints retrieved.${failures.length ? ' Inspect failures below; no missing context is assumed to exist.' : ''}`;
    } catch (error) {
      status.setAttribute('role', 'alert');
      status.textContent = error.message;
    } finally {
      controls.forEach((control) => { control.disabled = false; });
    }
  });
}
