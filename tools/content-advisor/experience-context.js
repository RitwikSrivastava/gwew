import {
  environments, organizations, publishedSite, readExperienceContext, VERTICALS,
} from './experience-context-client.js';
import loadRepositoryConfig from './config.js';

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

export default function mountExperienceContext({ context, token, actions }) {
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
  const form = element('form');
  form.id = 'experience-context-probe';
  form.append(element('h2', 'Experience Context experiment'));
  form.append(element('p', 'Read-only. No brand data or credentials are saved or inserted into the document.'));
  const url = field(form, 'siteUrl', 'Registered site URL', publishedSite(context));
  url.type = 'url';
  form.append(element('p', 'Defaults to the published main URL. Use the registered custom domain if applicable.'));
  const environmentLabel = element('label', 'AEM environment');
  const environmentSelect = element('select');
  environmentSelect.id = 'experience-context-environment';
  environmentSelect.name = 'environment';
  environmentLabel.htmlFor = environmentSelect.id;
  const findEnvironments = element('button', 'Load AEM environments');
  findEnvironments.type = 'button';
  const environmentStatus = element('p');
  environmentStatus.id = 'experience-context-environment-status';
  form.append(environmentLabel, environmentSelect, findEnvironments, environmentStatus);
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
  let discovered = [];
  const setBusy = (busy) => {
    form.querySelectorAll('input, button, select').forEach((control) => {
      control.disabled = busy;
    });
    if (!busy) findOrgs.disabled = Boolean(environmentSelect.value);
  };
  const applyEnvironment = () => {
    const selected = discovered.find((repo) => repo.id === environmentSelect.value);
    org.value = selected?.imsOrg || '';
    org.readOnly = Boolean(selected);
    findOrgs.disabled = Boolean(selected);
    output.replaceChildren();
    environmentStatus.textContent = selected
      ? `${selected.id}: ${selected.imsOrg ? 'IMS organization supplied by repository metadata (repo:owner.id).' : 'No valid IMS organization supplied. Choose another environment or clear this selection for manual entry.'}`
      : 'No environment selected. Choose one or use manual IMS organization entry.';
  };
  const discover = async () => {
    const previous = environmentSelect.value;
    setBusy(true);
    output.replaceChildren();
    status.textContent = 'Discovering AEM environments using the EW token...';
    try {
      const config = actions?.daFetch
        ? loadRepositoryConfig(context, (href) => actions.daFetch(href, {
          signal: AbortSignal.timeout(15000), credentials: 'omit', redirect: 'error', cache: 'no-store',
        })).catch(() => null)
        : Promise.resolve(null);
      const [result, configured] = await Promise.all([environments(token), config]);
      discovered = result.ok ? result.data : [];
      const placeholder = element('option', 'Choose an environment (or use manual organization entry)');
      placeholder.value = '';
      environmentSelect.replaceChildren(placeholder);
      discovered.forEach((repo) => {
        const option = element('option', repo.label);
        option.value = repo.id;
        environmentSelect.append(option);
      });
      const preferred = previous || configured?.repositoryId;
      environmentSelect.value = discovered.some((repo) => repo.id === preferred) ? preferred : '';
      applyEnvironment();
      status.textContent = result.ok
        ? `${discovered.length} AEM environments discovered.${result.partial ? ' List limited to ten discovery requests.' : ''}${environmentSelect.value ? " Using the selected environment's IMS organization." : ' No exact CCA environment match; choose an environment explicitly.'}`
        : `Environment discovery unavailable (HTTP ${result.status || 'unavailable'}). Manual IMS organization entry remains available.`;
    } catch {
      discovered = [];
      environmentSelect.replaceChildren();
      applyEnvironment();
      status.textContent = 'Environment discovery failed. Reload signed-in EW or enter the organization manually.';
    } finally {
      setBusy(false);
    }
  };
  findEnvironments.addEventListener('click', discover);
  environmentSelect.addEventListener('change', applyEnvironment);
  findOrgs.addEventListener('click', async () => {
    setBusy(true);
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
      setBusy(false);
    }
  });
  form.addEventListener('input', () => output.replaceChildren());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    output.replaceChildren();
    setBusy(true);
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
      setBusy(false);
    }
  });
  return { ready: discover() };
}
