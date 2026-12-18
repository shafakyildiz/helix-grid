import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const names = ['core', 'dom', 'react', 'vue-native', 'angular-native', 'vue', 'angular'];
const packages = names.map(name => JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')));
const versions = new Map(packages.map(pkg => [pkg.name, pkg.version]));

for (const { name, version } of packages) {
  const archive = `dist/packages/${name.slice(1).replace('/', '-')}-${version}.tgz`;
  const read = (...args) => execFileSync('tar', args, { encoding: 'utf8' });
  const files = new Set(read('-tzf', archive).trim().split('\n'));
  const pkg = JSON.parse(read('-xOf', archive, 'package/package.json'));
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version);
  assert.equal(pkg.publishConfig.access, 'public');
  assert(!pkg.private && files.has('package/README.md'));
  for (const file of files) {
    assert(/^package\/(?:dist\/[^/]+|README\.md|package\.json|LICENSE)$/.test(file), file);
  }
  for (const entry of Object.values(pkg.exports)) {
    for (const path of typeof entry === 'string' ? [entry] : Object.values(entry)) {
      assert(files.has(path.replace(/^\.\//, 'package/')), name + ' missing ' + path);
    }
  }
  for (const [dep, range] of Object.entries(pkg.dependencies ?? {})) {
    if (dep.startsWith('@helixgrid/')) assert.equal(range, versions.get(dep), dep);
  }
  execFileSync('npm', ['publish', archive, '--access', 'public', '--dry-run', '--loglevel=error'], { stdio: 'inherit' });
}
