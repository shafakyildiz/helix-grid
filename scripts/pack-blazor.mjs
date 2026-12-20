import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const project = 'dotnet/HelixGrid.Blazor';
await build({
  entryPoints: [project + '/interop.js'],
  outfile: project + '/wwwroot/helix.js',
  bundle: true,
  minify: true,
  format: 'esm',
  alias: { '@helixgrid/dom': './packages/dom/dist/index.js' },
});
await copyFile('packages/dom/dist/styles.css', project + '/wwwroot/helix.css');
execFileSync('dotnet', ['pack', project, '-c', 'Release', '-o', 'dist/nuget'], { stdio: 'inherit' });
