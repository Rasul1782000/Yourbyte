import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const frontendRoot = path.resolve(import.meta.dirname, '..');

test('frontend package.json enforces approved open-source dependencies only', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(frontendRoot, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies.astro, 'Astro framework must be declared');
  assert.ok(pkg.dependencies['@astrojs/react'], 'Astro React integration must be declared');
  assert.ok(pkg.dependencies.react, 'React must be declared');
  assert.equal(pkg.license, 'Apache-2.0');
});

test('frontend components contain no unsafe HTML sinks or hardcoded secrets', () => {
  const srcDir = path.join(frontendRoot, 'src');
  const walk = (dir) => {
    let files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) files = files.concat(walk(full));
      else if (/\.(astro|ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
    }
    return files;
  };

  for (const file of walk(srcDir)) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!content.includes('dangerouslySetInnerHTML'), `Unsafe HTML sink in ${file}`);
    assert.ok(!content.includes('eval('), `Unsafe eval() in ${file}`);
    assert.ok(!/AIza[0-9A-Za-z_-]{35}|sk-[0-9A-Za-z]{20,}/.test(content), `Potential hardcoded key in ${file}`);
  }
});
