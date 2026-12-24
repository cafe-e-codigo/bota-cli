import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { BOTA_VERSION, PNPM_VERSION } from '../src/version.js';

const root = process.cwd();

test('repositório BOTA fixa o mesmo pnpm no package.json e no CI', () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as { packageManager?: string };
  assert.equal(pkg.packageManager, `pnpm@${PNPM_VERSION}`);

  for (const workflow of ['ci.yml', 'release.yml']) {
    const content = fs.readFileSync(
      path.join(root, '.github', 'workflows', workflow),
      'utf8',
    );
    const versions = [
      ...content.matchAll(
        /pnpm\/action-setup@[0-9a-f]{40}(?:\s*#[^\n]*)?\s+with:\s+version:\s*([0-9.]+)/g,
      ),
    ].map((m) => m[1]);
    assert.ok(versions.length >= 1, workflow);
    assert.deepEqual([...new Set(versions)], [PNPM_VERSION], workflow);
  }
});

test('versão do pacote, versão do CLI e catálogo do kit são coerentes', () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as {
    version?: string;
    license?: string;
    files?: string[];
    bin?: Record<string, string>;
  };
  const catalog = JSON.parse(
    fs.readFileSync(path.join(root, 'templates/kit/catalog.json'), 'utf8'),
  ) as { version?: string };

  assert.equal(pkg.version, BOTA_VERSION);
  assert.equal(catalog.version, BOTA_VERSION);
  assert.equal(pkg.license, 'AGPL-3.0-only');
  assert.equal(pkg.bin?.bota, 'dist/src/cli.js');
  assert.ok(pkg.files?.includes('LICENSE'));
  assert.ok(pkg.files?.includes('THIRD-PARTY-NOTICES.md'));
});

test('licença raiz e avisos do kit existem e estão normalizados', () => {
  const rootLicense = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  assert.match(rootLicense, /GNU AFFERO GENERAL PUBLIC LICENSE/);

  const kitLicense = fs.readFileSync(
    path.join(root, 'templates/kit/licenses/LICENSE'),
    'utf8',
  );
  assert.equal(kitLicense, rootLicense);

  const notices = [
    fs.readFileSync(path.join(root, 'THIRD-PARTY-NOTICES.md'), 'utf8'),
    fs.readFileSync(
      path.join(root, 'templates/kit/licenses/THIRD-PARTY-NOTICES.md'),
      'utf8',
    ),
  ];
  for (const content of notices) {
    assert.match(content, /Superpowers/);
    assert.doesNotMatch(content, /\/home\/[a-z]+\//);
  }

  assert.deepEqual(
    fs.readdirSync(path.join(root, 'templates/kit/licenses')).sort(),
    ['LICENSE', 'THIRD-PARTY-NOTICES.md'],
  );
});

test('release só publica em tag e usa gate de CI e ações pinadas', () => {
  const release = fs.readFileSync(
    path.join(root, '.github/workflows/release.yml'),
    'utf8',
  );
  assert.doesNotMatch(release, /workflow_dispatch/);
  assert.match(release, /tags:\s*\n\s*- 'v\*'/);
  assert.match(release, /uses: \.\/\.github\/workflows\/ci\.yml/);
  assert.match(release, /scripts\/verify-release\.mjs/);
  assert.match(release, /environment: npm/);
  assert.doesNotMatch(release, /@v\d/);

  const ci = fs.readFileSync(
    path.join(root, '.github/workflows/ci.yml'),
    'utf8',
  );
  assert.match(ci, /workflow_call:/);
  assert.doesNotMatch(ci, /@v\d/);
});
