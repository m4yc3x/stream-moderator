import { cpSync, readFileSync, writeFileSync } from 'node:fs';

// Dashboard CSP allows only bundled scripts. Keep SvelteKit's currentScript
// anchor in place and move its generated bootstrap into an external file.
const file = 'build/index.html';
const html = readFileSync(file, 'utf8');
let count = 0;
const output = html.replace(
  /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g,
  (_, attrs, script) => {
    const name = 'boot-' + ++count + '.js';
    writeFileSync('build/' + name, script);
    return '<script' + attrs + ' src="/' + name + '"></script>';
  }
);
if (!count) throw new Error('Unexpected SvelteKit bootstrap. Verify dashboard entry point.');
writeFileSync(file, output);

cpSync('node_modules/@fontsource-variable/inter/LICENSE', 'build/Inter-LICENSE.txt');
