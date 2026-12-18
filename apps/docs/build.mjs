import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { marked } from 'marked';

const pages = [
  ['index', 'Quick start', 'docs/getting-started.md'],
  ['vue', 'Vue', 'packages/vue/README.md'],
  ['angular', 'Angular', 'packages/angular/README.md'],
  ['dom', 'Vanilla JavaScript', 'packages/dom/README.md'],
  ['native', 'Native components'],
  ['columns', 'Columns'], ['rows', 'Rows'], ['group-selection', 'Group selection'], ['features', 'Interactions'],
  ['spreadsheet', 'Spreadsheet controls'], ['expressions', 'Formulas & filters'],
  ['data-source', 'Remote data'], ['pivot', 'Pivot & charts'], ['export', 'CSV & Excel'],
  ['side-bar', 'Tool panels'], ['state', 'Persistence'], ['theming', 'Themes'],
  ['api', 'API reference'], ['architecture', 'Architecture'],
].map(([key, title, path = 'docs/' + key + '.md']) => ({ key, title, path }));
mkdirSync('dist', {recursive:true});
const css = readFileSync('site.css', 'utf8');
for (const page of pages) {
  const nav = pages.map(p => '<a href="./' + p.key + '.html"' +
    (p===page?' aria-current="page"':'')+'>'+p.title+'</a>').join('');
  const source = readFileSync('../../'+page.path,'utf8');
  const content = marked.parse(source)
    .replace(/href="(\.\.?\/[^"#]+)(#[^"]*)?"/g, (_, path, hash = '') => {
      const target = posix.join(posix.dirname(page.path), path);
      const found = pages.find(p => p.path === target);
      const href = found ? './'+found.key+'.html' : 'https://github.com/shafakyildiz/helix-grid/blob/main/'+target;
      return 'href="'+href+hash+'"';
    })
    .replace(/<h([1-6])>(.*?)<\/h\1>/g, (_, level, html) => {
      const id = html.replace(/<[^>]+>|&\w+;|[^\w -]/g,'').toLowerCase().replace(/ /g,'-');
      return '<h'+level+' id="'+id+'">'+html+'</h'+level+'>';
    });
  writeFileSync('dist/'+page.key+'.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${page.title} · Helix Grid</title><style>${css}</style>
<header><a href="./index.html">Helix Grid</a> / Documentation
<a href="https://github.com/shafakyildiz/helix-grid">GitHub ↗</a></header>
<div class="layout"><nav aria-label="Guides">${nav}</nav><main>${content}</main></div></html>`);
}
