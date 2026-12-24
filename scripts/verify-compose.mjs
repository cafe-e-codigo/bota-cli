#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extrasModule = await import(
  pathToFileURL(path.join(ROOT, 'dist', 'src', 'extras.js')).href
);
const catalogModule = await import(
  pathToFileURL(path.join(ROOT, 'dist', 'src', 'catalog.js')).href
);

function baseConfig(overrides) {
  return {
    name: 'compose-probe',
    description: 'Compose probe',
    stackKey: 'ts::nest',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'postgres',
    architecture: 'clean',
    extras: ['docker'],
    harnesses: [],
    gitInit: false,
    ...overrides,
  };
}

const cases = [
  {
    name: 'single-nest-postgres',
    config: baseConfig({ name: 'single-nest-postgres', stackKey: 'ts::nest' }),
    stack: catalogModule.parseStackKey('ts::nest', 'api'),
  },
  {
    name: 'single-fastapi-sqlite',
    config: baseConfig({
      name: 'single-fastapi-sqlite',
      stackKey: 'python::fastapi',
      styling: null,
      database: 'sqlite',
    }),
    stack: catalogModule.parseStackKey('python::fastapi', 'api'),
  },
  {
    name: 'monorepo-nest-react-postgres',
    config: baseConfig({
      name: 'monorepo-nest-react-postgres',
      projectType: 'monorepo',
      stackKey: 'ts::nest',
      styling: 'tailwind',
      extras: ['docker', 'ci'],
      monorepo: { apiStackKey: 'ts::nest', webStackKey: 'ts::react' },
    }),
    stack: catalogModule.parseStackKey('ts::react', 'web'),
  },
];

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-compose-'));
try {
  const checked = [];
  for (const item of cases) {
    const dir = path.join(tempRoot, item.name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: item.config.name, scripts: { build: 'echo ok' } }) + '\n',
    );
    extrasModule.renderProjectExtras(dir, item.config, item.stack);
    const result = spawnSync('docker', ['compose', 'config', '--quiet'], {
      cwd: dir,
      encoding: 'utf8',
    });
    if (result.error) {
      throw new Error(`docker indisponível: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(
        `docker compose config falhou em ${item.name} (exit ${result.status}): ${result.stderr}`,
      );
    }
    checked.push(item.name);
  }
  console.log(JSON.stringify({ ok: true, checked }, null, 2));
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
