#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = process.env.GITHUB_REF_NAME ?? process.argv[2] ?? '';

function fail(message) {
  console.error(`Release bloqueada: ${message}`);
  process.exit(1);
}

if (!tag.startsWith('v') || tag.length < 2) {
  fail(`ref/tag inválida (${JSON.stringify(tag)}); a publicação só é permitida em tags v*`);
}

const expected = tag.slice(1);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const catalog = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'templates/kit/catalog.json'), 'utf8'),
);
const versionSource = fs.readFileSync(
  path.join(ROOT, 'src/version.ts'),
  'utf8',
);
const sourceVersion = versionSource.match(/BOTA_VERSION\s*=\s*'([^']+)'/)?.[1];

if (!pkg.version) fail('package.json sem campo version');
if (pkg.version !== expected) {
  fail(`tag ${tag} não corresponde à versão ${pkg.version} do package.json`);
}
if (!sourceVersion || sourceVersion !== expected) {
  fail(
    `src/version.ts (${sourceVersion ?? 'ausente'}) não corresponde à tag ${tag}`,
  );
}
if (catalog.version !== expected) {
  fail(
    `templates/kit/catalog.json (${catalog.version ?? 'ausente'}) não corresponde à tag ${tag}`,
  );
}
if (pkg.license !== 'AGPL-3.0-only' || !fs.existsSync(path.join(ROOT, 'LICENSE'))) {
  fail('licença do projeto ausente ou divergente');
}

console.log(
  JSON.stringify(
    {
      ok: true,
      tag,
      version: pkg.version,
      license: pkg.license,
    },
    null,
    2,
  ),
);
