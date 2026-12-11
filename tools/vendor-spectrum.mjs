import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
// eslint-disable-next-line import/no-extraneous-dependencies -- Maintenance-only tool.
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = 'tools/content-advisor/vendor/spectrum.min.js';
const modules = [
  'button/sp-button.js',
  'checkbox/sp-checkbox.js',
  'color-area/sp-color-area.js',
  'color-slider/sp-color-slider.js',
  'field-label/sp-field-label.js',
  'help-text/sp-help-text.js',
  'menu/sp-menu-item.js',
  'number-field/sp-number-field.js',
  'picker/sync/sp-picker.js',
  'slider/sync/sp-slider.js',
  'swatch/sp-swatch.js',
  'switch/sp-switch.js',
  'tabs/sp-tabs.js',
  'tabs/sp-tab.js',
  'tabs/sp-tab-panel.js',
  'textfield/sp-textfield.js',
  'theme/sp-theme.js',
  'theme/theme-light.js',
  'theme/scale-medium.js',
];
const result = await build({
  absWorkingDir: root,
  stdin: {
    contents: modules.map((name) => `import '@spectrum-web-components/${name}';`).join('\n'),
    resolveDir: root,
  },
  outfile: output,
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  minify: true,
  legalComments: 'linked',
  metafile: true,
});
const packages = [...new Set(Object.keys(result.metafile.inputs)
  .map((name) => name.match(/^(node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1])
  .filter(Boolean))].sort();
const notices = await Promise.all(packages.map(async (directory) => {
  const { name, version, license } = JSON.parse(await readFile(`${root}${directory}/package.json`, 'utf8'));
  const files = (await readdir(`${root}${directory}`, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /^(licen[cs]e|notice)(?:\.[a-z]+)?$/i.test(entry.name));
  const licenses = await Promise.all(files.map((entry) => readFile(`${root}${directory}/${entry.name}`, 'utf8')));
  if (!licenses.length && license === 'Apache-2.0') {
    licenses.push(await readFile(`${root}LICENSE`, 'utf8'));
  }
  if (!licenses.length && name === '@spectrum-web-components/theme' && license === 'ISC') {
    licenses.push(`Copyright Adobe. All rights reserved.

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`);
  }
  if (!licenses.length) throw new Error(`Missing license notice for ${name}.`);
  return `${name}@${version}\n\n${licenses.join('\n')}`;
}));
await writeFile(`${root}tools/content-advisor/vendor/LICENSES.txt`, `${notices.join('\n\n--------------------\n\n')}\n`);
process.stdout.write(`Updated ${output} and license notices for ${packages.length} packages.\n`);
