import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { renderProjectExtras } from '../src/extras.js';
import type { ProjectConfig } from '../src/types.js';

function tempProject(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bota-extras-'));
}

function config(overrides: Partial<ProjectConfig> = {}): ProjectConfig {
  return {
    name: 'demo-web',
    description: 'Web',
    stackKey: 'ts::react',
    projectType: 'web',
    styling: 'tailwind',
    uiLibrary: 'none',
    database: 'postgres',
    architecture: 'clean',
    extras: ['docker', 'ci', 'integration-tests', 'ui-ux', 'security-asvs'],
    harnesses: ['opencode'],
    gitInit: false,
    ...overrides,
  };
}

test('extras Docker geram Dockerfile, compose com Postgres, env e CI', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { build: 'vite build' } }));
    const files = renderProjectExtras(dir, config(), parseStackKey('ts::react', 'web'));

    assert.ok(files.includes('Dockerfile'));
    assert.ok(files.includes('docker-compose.yml'));
    assert.ok(files.includes('.github/workflows/ci.yml'));
    assert.ok(files.includes('docs/adr/0001-architecture.md'));
    assert.ok(files.includes('docs/adr/README.md'));
    assert.ok(files.includes('docs/specs/README.md'));
    assert.ok(files.includes('tests/integration/README.md'));

    const adr = fs.readFileSync(path.join(dir, 'docs', 'adr', '0001-architecture.md'), 'utf8');
    assert.match(adr, /Status: Accepted/);
    assert.match(adr, /## Contexto e problema/);
    assert.match(adr, /## Decisão/);
    assert.match(adr, /## Alternativas consideradas/);
    assert.match(adr, /## Consequências/);
    const adrIndex = fs.readFileSync(path.join(dir, 'docs', 'adr', 'README.md'), 'utf8');
    assert.match(adrIndex, /\[ADR 0001 — Arquitetura inicial\]\(0001-architecture\.md\)/);
    assert.match(adrIndex, /Accepted/);
    const specIndex = fs.readFileSync(path.join(dir, 'docs', 'specs', 'README.md'), 'utf8');
    assert.match(specIndex, /spec-template\.md/);
    assert.equal(
      fs.existsSync(path.join(dir, '.bota', 'kit', 'skills', 'planning-mode', 'references', 'spec-template.md')),
      false,
    );

    const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.match(compose, /image: postgres:17-alpine/);
    assert.match(compose, /DATABASE_URL: "postgresql:\/\/app:app@db:5432\/app"/);
    assert.match(compose, /"8080:80"/);

    const env = fs.readFileSync(path.join(dir, '.env.example'), 'utf8');
    assert.match(env, /DATABASE_URL=postgresql:\/\/app:app@db:5432\/app/);

    const dockerfile = fs.readFileSync(path.join(dir, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /nginx:1\.27-alpine/);

    const ci = fs.readFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.match(ci, /pnpm build/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Docker com SQLite não cria serviço db e cria data/.gitkeep', () => {
  const dir = tempProject();
  try {
    renderProjectExtras(
      dir,
      config({ database: 'sqlite', extras: ['docker'] }),
      parseStackKey('ts::nest', 'api'),
    );
    const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.doesNotMatch(compose, /db:/);
    assert.match(compose, /DATABASE_URL: "file:\.\/data\/app\.db"/);
    assert.equal(fs.existsSync(path.join(dir, 'data', '.gitkeep')), true);
    assert.match(
      fs.readFileSync(path.join(dir, 'Dockerfile'), 'utf8'),
      /start:prod/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Docker com MongoDB inclui serviço mongo', () => {
  const dir = tempProject();
  try {
    renderProjectExtras(
      dir,
      config({ database: 'mongo', extras: ['docker'] }),
      parseStackKey('python::fastapi', 'api'),
    );
    const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.match(compose, /image: mongo:7/);
    assert.match(compose, /mongodb:\/\/app:app@db:27017\/app\?authSource=admin/);
    assert.match(
      fs.readFileSync(path.join(dir, 'Dockerfile'), 'utf8'),
      /uvicorn.*main:app/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Laravel delegado ao Sail não recebe Dockerfile genérico', () => {
  const dir = tempProject();
  try {
    const files = renderProjectExtras(
      dir,
      config({ stackKey: 'php::laravel', projectType: 'api', styling: null, database: 'postgres', extras: ['docker'] }),
      parseStackKey('php::laravel', 'api'),
    );
    assert.deepEqual(files, ['.gitignore', 'docs/adr/0001-architecture.md', 'docs/adr/README.md', 'docs/specs/README.md']);
    assert.equal(fs.existsSync(path.join(dir, 'Dockerfile')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('monorepo gera workspace, contratos, Dockerfiles e compose com api/web/db', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'apps', 'api', 'package.json'),
      JSON.stringify({ name: 'api', scripts: { build: 'nest build', test: 'vitest' } }),
    );
    fs.writeFileSync(
      path.join(dir, 'apps', 'web', 'package.json'),
      JSON.stringify({ name: 'web', scripts: { build: 'vite build' } }),
    );

    const mono = config({
      name: 'demo-mono',
      projectType: 'monorepo',
      stackKey: 'ts::nest',
      database: 'postgres',
      extras: ['docker', 'ci'],
      monorepo: {
        apiStackKey: 'ts::nest',
        webStackKey: 'ts::react',
      },
    });
    const files = renderProjectExtras(dir, mono, parseStackKey('ts::react', 'web'));

    assert.ok(files.includes('apps/api/Dockerfile'));
    assert.ok(files.includes('apps/web/Dockerfile'));
    assert.ok(files.includes('docker-compose.yml'));
    assert.ok(files.includes('pnpm-workspace.yaml'));
    assert.ok(files.includes('packages/contracts/README.md'));
    assert.ok(files.includes('.github/workflows/ci.yml'));
    assert.ok(files.includes('.gitignore'));
    assert.ok(files.includes('apps/api/.gitignore'));
    assert.ok(files.includes('apps/web/.gitignore'));

    for (const target of [
      '.gitignore',
      'apps/api/.gitignore',
      'apps/web/.gitignore',
    ]) {
      const content = fs.readFileSync(path.join(dir, target), 'utf8');
      assert.match(content, /node_modules\//);
      assert.match(content, /\.env/);
      assert.match(content, /!\.env\.example/);
      assert.match(content, /dist\//);
      assert.match(content, /\.bota\/tmp\//);
      assert.doesNotMatch(content, /^\.bota\/$/m);
    }

    const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.match(compose, /context: \./);
    assert.match(compose, /dockerfile: apps\/api\/Dockerfile/);
    assert.match(compose, /dockerfile: apps\/web\/Dockerfile/);
    assert.match(compose, /image: postgres:17-alpine/);
    assert.match(compose, /"8080:80"/);

    const apiDockerfile = fs.readFileSync(path.join(dir, 'apps', 'api', 'Dockerfile'), 'utf8');
    assert.match(apiDockerfile, /pnpm install --frozen-lockfile --filter api\.\.\./);
    assert.match(apiDockerfile, /CMD \["pnpm", "--filter", "api", "run", "start:prod"\]/);
    const webDockerfile = fs.readFileSync(path.join(dir, 'apps', 'web', 'Dockerfile'), 'utf8');
    assert.match(webDockerfile, /COPY apps\/web/);

    const ci = fs.readFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.match(ci, /^  check:/m);
    assert.match(ci, /run: pnpm install --frozen-lockfile/);
    assert.match(ci, /run: pnpm build/);
    assert.match(ci, /run: pnpm test/);
    assert.doesNotMatch(ci, /working-directory: apps/);

    const workspace = fs.readFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'utf8');
    assert.match(workspace, /apps\/\*/);
    assert.match(workspace, /packages\/\*/);

    const rootPkg = JSON.parse(
      fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };
    assert.match(rootPkg.scripts?.['build:contracts'] ?? '', /pnpm --filter .*contracts build/);
    for (const script of ['build', 'test', 'typecheck']) {
      assert.match(
        rootPkg.scripts?.[script] ?? '',
        /^pnpm build:contracts && pnpm -r --if-present /,
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gitignore existente é preservado e só recebe linhas que faltam', () => {
  const dir = tempProject();
  try {
    fs.writeFileSync(path.join(dir, '.gitignore'), '# custom\ncustom-secret\nnode_modules/\n');
    renderProjectExtras(
      dir,
      config({ projectType: 'api', stackKey: 'ts::nest', styling: null, extras: [] }),
      parseStackKey('ts::nest', 'api'),
    );
    const content = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
    assert.match(content, /custom-secret/);
    assert.match(content, /\.env/);
    assert.equal((content.match(/^node_modules\/$/gm) ?? []).length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extra docker não gera containers para CLI', () => {
  const dir = tempProject();
  try {
    const files = renderProjectExtras(
      dir,
      config({ stackKey: 'ts::nenhum', projectType: 'cli', styling: null, database: 'none', extras: ['docker'] }),
      parseStackKey('ts::nenhum', 'cli'),
    );
    assert.deepEqual(files, ['.gitignore', 'docs/adr/0001-architecture.md', 'docs/adr/README.md', 'docs/specs/README.md']);
    assert.equal(fs.existsSync(path.join(dir, 'Dockerfile')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('monorepo gera pacote de contratos real e vincula apps TS via workspace', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'apps', 'api', 'package.json'),
      JSON.stringify({ name: 'api', scripts: { build: 'nest build' } }),
    );
    fs.writeFileSync(
      path.join(dir, 'apps', 'web', 'package.json'),
      JSON.stringify({ name: 'web', scripts: { build: 'vite build' } }),
    );

    const mono = config({
      name: 'demo-mono',
      projectType: 'monorepo',
      stackKey: 'ts::nest',
      database: 'postgres',
      extras: ['ci'],
      monorepo: { apiStackKey: 'ts::nest', webStackKey: 'ts::react' },
    });
    renderProjectExtras(dir, mono, parseStackKey('ts::react', 'web'));

    const contractsPkg = JSON.parse(
      fs.readFileSync(path.join(dir, 'packages', 'contracts', 'package.json'), 'utf8'),
    ) as { name: string; private: boolean; scripts?: Record<string, string> };
    assert.equal(contractsPkg.private, true);
    assert.match(contractsPkg.name, /contracts$/);
    assert.ok(contractsPkg.scripts?.build);
    assert.equal(
      fs.existsSync(path.join(dir, 'packages', 'contracts', 'src', 'index.ts')),
      true,
    );
    const index = fs.readFileSync(
      path.join(dir, 'packages', 'contracts', 'src', 'index.ts'),
      'utf8',
    );
    assert.match(index, /HealthResponse/);

    const apiPkg = JSON.parse(
      fs.readFileSync(path.join(dir, 'apps', 'api', 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    const webPkg = JSON.parse(
      fs.readFileSync(path.join(dir, 'apps', 'web', 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    assert.equal(apiPkg.dependencies?.[contractsPkg.name], 'workspace:*');
    assert.equal(webPkg.dependencies?.[contractsPkg.name], 'workspace:*');

    const ci = fs.readFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.match(ci, /^  check:/m);
    assert.match(ci, /run: pnpm install --frozen-lockfile/);
    assert.doesNotMatch(ci, /working-directory: apps/);

    const rootPkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    assert.match(rootPkg.scripts?.build ?? '', /pnpm -r/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('compose não usa network host por padrão e aceita opt-in explícito', () => {
  const dir = tempProject();
  const previous = process.env.BOTA_DOCKER_BUILD_NETWORK;
  try {
    delete process.env.BOTA_DOCKER_BUILD_NETWORK;
    renderProjectExtras(
      dir,
      config({ projectType: 'api', stackKey: 'ts::nest', styling: null, extras: ['docker'] }),
      parseStackKey('ts::nest', 'api'),
    );
    const defaultCompose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.doesNotMatch(defaultCompose, /network: host/);

    process.env.BOTA_DOCKER_BUILD_NETWORK = 'host';
    fs.rmSync(path.join(dir, 'docker-compose.yml'));
    renderProjectExtras(
      dir,
      config({ projectType: 'api', stackKey: 'ts::nest', styling: null, extras: ['docker'] }),
      parseStackKey('ts::nest', 'api'),
    );
    const optInCompose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
    assert.match(optInCompose, /network: host/);
  } finally {
    if (previous === undefined) delete process.env.BOTA_DOCKER_BUILD_NETWORK;
    else process.env.BOTA_DOCKER_BUILD_NETWORK = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('renderProjectExtras em monorepo não sobrescreve contratos nem AGENTS existentes', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'apps', 'api', 'package.json'),
      JSON.stringify({ name: 'api' }),
    );
    fs.writeFileSync(
      path.join(dir, 'apps', 'web', 'package.json'),
      JSON.stringify({ name: 'web' }),
    );
    const mono = config({
      name: 'mono-preserve',
      projectType: 'monorepo',
      stackKey: 'ts::nest',
      database: 'postgres',
      extras: ['ci'],
      monorepo: { apiStackKey: 'ts::nest', webStackKey: 'ts::react' },
    });
    const stack = parseStackKey('ts::react', 'web');
    renderProjectExtras(dir, mono, stack);

    fs.writeFileSync(
      path.join(dir, 'packages', 'contracts', 'src', 'index.ts'),
      'export const custom = true;\n',
    );
    fs.writeFileSync(path.join(dir, 'apps', 'api', 'AGENTS.md'), '# custom\n');
    fs.writeFileSync(
      path.join(dir, 'docs', 'adr', '0001-architecture.md'),
      '# ADR custom\n',
    );
    renderProjectExtras(dir, mono, stack);

    assert.equal(
      fs.readFileSync(path.join(dir, 'packages', 'contracts', 'src', 'index.ts'), 'utf8'),
      'export const custom = true;\n',
    );
    assert.equal(
      fs.readFileSync(path.join(dir, 'apps', 'api', 'AGENTS.md'), 'utf8'),
      '# custom\n',
    );
    assert.equal(
      fs.readFileSync(path.join(dir, 'docs', 'adr', '0001-architecture.md'), 'utf8'),
      '# ADR custom\n',
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Docker single cobre Angular, runtime pnpm, PHP e dockerignore seguro', () => {
  const angular = tempProject();
  try {
    renderProjectExtras(
      angular,
      config({ name: 'ngapp', stackKey: 'ts::angular', projectType: 'web', styling: 'tailwind', database: 'none', extras: ['docker'] }),
      parseStackKey('ts::angular', 'web'),
    );
    const dockerfile = fs.readFileSync(path.join(angular, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /\/app\/dist\/ngapp\/browser/);
    const ignore = fs.readFileSync(path.join(angular, '.dockerignore'), 'utf8');
    assert.match(ignore, /^\.env$/m);
    assert.match(ignore, /!\.env\.example/);
  } finally {
    fs.rmSync(angular, { recursive: true, force: true });
  }

  const nest = tempProject();
  try {
    renderProjectExtras(
      nest,
      config({ name: 'nestapp', stackKey: 'ts::nest', projectType: 'api', styling: null, database: 'none', extras: ['docker'] }),
      parseStackKey('ts::nest', 'api'),
    );
    const dockerfile = fs.readFileSync(path.join(nest, 'Dockerfile'), 'utf8');
    assert.ok((dockerfile.match(/corepack prepare pnpm@/g) ?? []).length >= 2);
  } finally {
    fs.rmSync(nest, { recursive: true, force: true });
  }

  const symfony = tempProject();
  try {
    renderProjectExtras(
      symfony,
      config({ name: 'sfapp', stackKey: 'php::symfony', projectType: 'api', styling: null, database: 'postgres', extras: ['docker'] }),
      parseStackKey('php::symfony', 'api'),
    );
    const dockerfile = fs.readFileSync(path.join(symfony, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /composer install/);
    assert.match(dockerfile, /pdo_pgsql/);
  } finally {
    fs.rmSync(symfony, { recursive: true, force: true });
  }
});

test('monorepo workspace gera .dockerignore raiz e rejeita nome de pacote inseguro', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'apps', 'api', 'package.json'), JSON.stringify({ name: 'api' }));
    fs.writeFileSync(path.join(dir, 'apps', 'web', 'package.json'), JSON.stringify({ name: 'web' }));
    const mono = config({
      name: 'mono-dockerignore',
      projectType: 'monorepo',
      stackKey: 'ts::nest',
      database: 'postgres',
      extras: ['docker'],
      monorepo: { apiStackKey: 'ts::nest', webStackKey: 'ts::react' },
    });
    renderProjectExtras(dir, mono, parseStackKey('ts::react', 'web'));
    const ignore = fs.readFileSync(path.join(dir, '.dockerignore'), 'utf8');
    assert.match(ignore, /\*\*\/node_modules/);
    assert.match(ignore, /!\.env\.example/);

    fs.writeFileSync(
      path.join(dir, 'apps', 'api', 'package.json'),
      JSON.stringify({ name: 'api;touch /tmp/pwned' }),
    );
    fs.rmSync(path.join(dir, 'docker-compose.yml'));
    fs.rmSync(path.join(dir, 'apps', 'api', 'Dockerfile'));
    assert.throws(
      () => renderProjectExtras(dir, mono, parseStackKey('ts::react', 'web')),
      /Nome de pacote inválido/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extras não seguem symlink pendente ao criar ADR inicial', () => {
  const dir = tempProject();
  try {
    const outside = path.join(dir, '..', 'bota-fora-adr.md');
    fs.rmSync(outside, { force: true });
    fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
    fs.symlinkSync(outside, path.join(dir, 'docs', 'adr', '0001-architecture.md'));
    const files = renderProjectExtras(
      dir,
      config({ projectType: 'api', stackKey: 'ts::nest', styling: null, extras: [] }),
      parseStackKey('ts::nest', 'api'),
    );
    assert.equal(files.includes('docs/adr/0001-architecture.md'), false);
    assert.equal(fs.existsSync(outside), false);
    fs.rmSync(outside, { force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CI de monorepo misto aponta cache do pnpm para o lockfile do app web', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'apps', 'web', 'package.json'), JSON.stringify({ name: 'web', scripts: { build: 'vite build' } }));
    const mono = config({
      name: 'mono-mixed-ci',
      projectType: 'monorepo',
      stackKey: 'php::laravel',
      database: 'none',
      extras: ['ci'],
      monorepo: { apiStackKey: 'php::laravel', webStackKey: 'ts::react' },
    });
    renderProjectExtras(dir, mono, parseStackKey('ts::react', 'web'));
    const ci = fs.readFileSync(path.join(dir, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.match(ci, /cache-dependency-path: apps\/web\/pnpm-lock\.yaml/);
    assert.doesNotMatch(ci, /pnpm-workspace\.yaml/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
