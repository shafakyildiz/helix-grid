// Resolve imports relative to the shared entry, write to the calling package.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('./index.css').replace(/@import '([^']+)';/g, (_, path) => read(path));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/styles.css', css);
