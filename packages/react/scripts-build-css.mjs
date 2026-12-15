// Concatenates src/styles.css and src/css/*.css into dist/styles.css.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const parts = [readFileSync('src/styles.css', 'utf8')];
for (const f of readdirSync('src/css').sort()) if (f.endsWith('.css')) parts.push(readFileSync(`src/css/${f}`, 'utf8'));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/styles.css', parts.join('\n'));
