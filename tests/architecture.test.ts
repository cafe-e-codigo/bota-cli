import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  architectureVerify,
  configureArchitecture,
} from '../src/architecture.js';
import { parseStackKey } from '../src/catalog.js';
import type { RecipeContext } from '../src/types.js';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bota-arch-'));
}

function ctx(overrides: Partial<RecipeContext> = {}): RecipeContext {
  return {
    projectName: 'demo',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'none',
    architecture: 'clean',
    extras: [],
    ...overrides,
  };
}

test('Clean Architecture cria camadas e documento mesmo com stack vazia', () => {
  const dir = tempDir();
  try {
    const context = ctx();
    const stack = parseStackKey('ts::nest', 'api');
    configureArchitecture(dir, stack, context);
    for (const layer of ['domain', 'application', 'infrastructure', 'presentation']) {
      assert.equal(fs.existsSync(path.join(dir, 'src', layer, 'README.md')), true, layer);
    }
    const doc = fs.readFileSync(path.join(dir, 'docs', 'architecture', 'README.md'), 'utf8');
    assert.match(doc, /Clean Architecture/);
    assert.match(doc, /src\/domain\//);
    assert.deepEqual(architectureVerify(context), ['docs/architecture/README.md']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('layered usa pastas adequadas a API, web e CLI', () => {
  const dir = tempDir();
  try {
    configureArchitecture(
      dir,
      parseStackKey('ts::nest', 'api'),
      ctx({ architecture: 'layered' }),
    );
    assert.equal(fs.existsSync(path.join(dir, 'src', 'controllers', 'README.md')), true);

    const web = tempDir();
    try {
      configureArchitecture(
        web,
        parseStackKey('ts::react', 'web'),
        ctx({ architecture: 'layered', projectType: 'web', styling: 'tailwind' }),
      );
      assert.equal(fs.existsSync(path.join(web, 'src', 'components', 'README.md')), true);
    } finally {
      fs.rmSync(web, { recursive: true, force: true });
    }

    const cli = tempDir();
    try {
      configureArchitecture(
        cli,
        parseStackKey('ts::nenhum', 'cli'),
        ctx({ architecture: 'layered', projectType: 'cli' }),
      );
      assert.equal(fs.existsSync(path.join(cli, 'src', 'commands', 'README.md')), true);
    } finally {
      fs.rmSync(cli, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DDD em PHP Laravel usa Contexts e DDD em Python cria pacotes', () => {
  const dir = tempDir();
  try {
    configureArchitecture(
      dir,
      parseStackKey('php::laravel', 'api'),
      ctx({ architecture: 'ddd' }),
    );
    assert.equal(
      fs.existsSync(path.join(dir, 'app', 'Contexts', 'Shared', 'Domain', 'README.md')),
      true,
    );

    const py = tempDir();
    try {
      configureArchitecture(
        py,
        parseStackKey('python::fastapi', 'api'),
        ctx({ architecture: 'clean' }),
      );
      assert.equal(fs.existsSync(path.join(py, 'app', 'domain', '__init__.py')), true);
      assert.equal(fs.existsSync(path.join(py, 'app', 'domain', 'README.md')), true);
    } finally {
      fs.rmSync(py, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('simple não cria camadas extras, mas registra a decisão', () => {
  const dir = tempDir();
  try {
    configureArchitecture(
      dir,
      parseStackKey('ts::nest', 'api'),
      ctx({ architecture: 'simple' }),
    );
    assert.equal(fs.existsSync(path.join(dir, 'src', 'domain')), false);
    assert.equal(fs.existsSync(path.join(dir, 'docs', 'architecture', 'README.md')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
