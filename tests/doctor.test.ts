import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { doctorProject, formatDoctorResult } from '../src/doctor.js';
import { installProject } from '../src/installer.js';
import { upgradeProject } from '../src/project-ops.js';
import { writeKitDirectory } from '../src/kit.js';
import { getInstallRecipe } from '../src/recipes.js';
import type { InstallRecipe, ProjectConfig } from '../src/types.js';

function makeProject(): { parentDir: string; projectDir: string } {
  const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-doctor-'));
  const stack = parseStackKey('ts::nest', 'api');
  const base = getInstallRecipe(stack);
  const recipe: InstallRecipe = {
    ...base,
    tools: ['node'],
    buildCommands: (ctx) => [
      {
        command: process.execPath,
        args: [
          '-e',
          `const fs=require('node:fs'); fs.mkdirSync(${JSON.stringify(ctx.projectName)}); fs.writeFileSync(${JSON.stringify(ctx.projectName)} + '/package.json', JSON.stringify({ name: ${JSON.stringify(ctx.projectName)} }) + '\\n');`,
        ],
        cwd: 'staging',
      },
    ],
    verify: ['package.json'],
    smoke: undefined,
  };
  const config: ProjectConfig = {
    name: 'demo-doctor',
    description: 'Doctor',
    stackKey: 'ts::nest',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'none',
    architecture: 'clean',
    extras: [],
    harnesses: ['opencode'],
    gitInit: false,
  };
  installProject(
    { parentDir, config, stack, recipe },
    { toolChecker: () => true },
  );
  return { parentDir, projectDir: path.join(parentDir, config.name) };
}

test('doctor valida projeto recém-criado e exporta JSON estável', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const result = doctorProject(projectDir);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.harnesses, ['opencode']);

    const text = formatDoctorResult(result, { plain: true });
    assert.match(text, /Projeto consistente/);
    assert.match(text, /opencode/);

    const json = JSON.parse(formatDoctorResult(result, { json: true })) as {
      ok: boolean;
      projectDir: string;
    };
    assert.equal(json.ok, true);
    assert.equal(json.projectDir, projectDir);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta symlink quebrado e --fix restaura harness', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.rmSync(path.join(projectDir, '.opencode', 'skills', 'planning-mode'), {
      force: true,
    });
    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(
      broken.errors.some((error) => error.includes('.opencode/skills/planning-mode')),
    );

    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    assert.ok(fixed.fixed.some((item) => item.includes('Harnesses regenerados')));
    assert.equal(
      fs.existsSync(path.join(projectDir, '.opencode', 'skills', 'planning-mode')),
      true,
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta agente OpenCode ausente e --fix recria', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const agentPath = path.join(
      projectDir,
      '.opencode',
      'agents',
      'backend-developer.md',
    );
    fs.rmSync(agentPath, { force: true });
    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(
      broken.errors.some((error) => error.includes('.opencode/agents/backend-developer.md')),
      JSON.stringify(broken.errors),
    );

    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    assert.match(fs.readFileSync(agentPath, 'utf8'), /mode: subagent/);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta packageManager ausente e --fix corrige', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const pkgPath = path.join(projectDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      packageManager?: string;
    };
    delete pkg.packageManager;
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((error) => error.includes('packageManager')));

    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    const repaired = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      packageManager: string;
    };
    assert.equal(repaired.packageManager, 'pnpm@12.30.1');
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta kit e AGENTS.md desatualizados e --fix sincroniza', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const staleLicense = path.join(
      projectDir,
      '.bota',
      'kit',
      'licenses',
      'legacy-THIRD-PARTY-NOTICES.md',
    );
    fs.writeFileSync(staleLicense, 'legacy notices\n');
    const agentsPath = path.join(projectDir, 'AGENTS.md');
    const agents = fs
      .readFileSync(agentsPath, 'utf8')
      .replace(/^4\. declare no plano.*\n/m, '');
    fs.writeFileSync(agentsPath, agents);

    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(
      broken.errors.some(
        (error) => error.includes('Kit desatualizado') && error.includes('legacy-THIRD-PARTY-NOTICES.md'),
      ),
      JSON.stringify(broken.errors),
    );
    assert.ok(
      broken.errors.some((error) => error.includes('AGENTS.md desatualizado')),
      JSON.stringify(broken.errors),
    );

    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    assert.equal(fs.existsSync(staleLicense), false);
    assert.match(
      fs.readFileSync(agentsPath, 'utf8'),
      /declare no plano mudanças em `\.bota\/kit\/`/,
    );
    assert.ok(fixed.fixed.some((item) => item.includes('Harnesses regenerados')));
    assert.equal(doctorProject(projectDir).ok, true);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta git hooks desativados e --fix reativa', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const init = spawnSync('git', ['init', '--quiet'], { cwd: projectDir });
    assert.equal(init.status, 0);
    assert.equal(spawnSync('git', ['add', '-A'], { cwd: projectDir }).status, 0);
    assert.equal(
      spawnSync(
        'git',
        ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.com', 'commit', '--quiet', '-m', 'chore: init'],
        { cwd: projectDir },
      ).status,
      0,
    );
    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(
      broken.errors.some((error) => error.includes('Git hooks do BOTA')),
      JSON.stringify(broken.errors),
    );
    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    const hooks = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
      cwd: projectDir,
      encoding: 'utf8',
    });
    assert.equal((hooks.stdout ?? '').trim(), '.bota/kit/hooks');
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta artefatos do BOTA fora do Git e --adopt adiciona ao índice', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: projectDir }).status, 0);
    assert.equal(
      spawnSync('git', ['config', 'core.hooksPath', '.bota/kit/hooks'], {
        cwd: projectDir,
      }).status,
      0,
    );
    fs.mkdirSync(path.join(projectDir, '.bota', 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.bota', 'tmp', 'cache'), 'local\n');
    fs.writeFileSync(path.join(projectDir, '.bota', 'finish-check.local.sh'), '#!/bin/sh\n');
    fs.mkdirSync(path.join(projectDir, '.bota', 'brainstorm'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.bota', 'brainstorm', 'note.md'), 'rascunho\n');
    fs.mkdirSync(path.join(projectDir, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.claude', 'settings.local.json'), '{"secret":"x"}\n');
    fs.mkdirSync(path.join(projectDir, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.github', 'workflows', 'deploy.yml'), 'name: deploy\n');
    fs.mkdirSync(path.join(projectDir, '.opencode', 'agents'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, '.opencode', 'agents', 'custom.md'), '# custom\n');

    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(
      broken.errors.some(
        (error) =>
          error.includes('Artefatos do BOTA fora do Git') &&
          error.includes('.gitignore') &&
          error.includes('AGENTS.md'),
      ),
      JSON.stringify(broken.errors),
    );
    for (const ignored of [
      '.bota/tmp/cache',
      '.bota/finish-check.local.sh',
      '.bota/brainstorm/note.md',
      '.claude/settings.local.json',
      '.github/workflows/deploy.yml',
      '.opencode/agents/custom.md',
    ]) {
      assert.equal(
        broken.errors.some((error) => error.includes(ignored)),
        false,
        ignored,
      );
    }
    assert.equal(
      broken.errors.some((error) => error.includes('Artefatos do BOTA fora do Git')),
      true,
    );

    const adopted = doctorProject(projectDir, { adopt: true });
    assert.equal(adopted.ok, true, JSON.stringify(adopted));
    assert.ok(adopted.fixed.some((item) => item.includes('.gitignore')));
    const staged = spawnSync('git', ['diff', '--cached', '--name-only'], {
      cwd: projectDir,
      encoding: 'utf8',
    });
    assert.match(staged.stdout ?? '', /^\.gitignore$/m);
    assert.match(staged.stdout ?? '', /^AGENTS\.md$/m);
    assert.match(staged.stdout ?? '', /^\.bota\/project\.json$/m);
    assert.match(staged.stdout ?? '', /^\.opencode\/agents\/backend-developer\.md$/m);
    for (const ignored of [
      '.bota/tmp/cache',
      '.bota/finish-check.local.sh',
      '.bota/brainstorm/note.md',
      '.claude/settings.local.json',
      '.github/workflows/deploy.yml',
      '.opencode/agents/custom.md',
    ]) {
      const listed = spawnSync('git', ['ls-files', '--cached', '--', ignored], {
        cwd: projectDir,
        encoding: 'utf8',
      });
      assert.equal((listed.stdout ?? '').trim(), '', ignored);
    }
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor --fix --adopt adota artefatos gerados após o fix', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.rmSync(path.join(projectDir, '.bota', 'kit', 'licenses', 'THIRD-PARTY-NOTICES.md'));
    fs.writeFileSync(
      path.join(projectDir, '.bota', 'kit', 'licenses', 'legacy-THIRD-PARTY-NOTICES.md'),
      'legacy notices\n',
    );
    assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: projectDir }).status, 0);
    assert.equal(
      spawnSync('git', ['config', 'core.hooksPath', '.bota/kit/hooks'], {
        cwd: projectDir,
      }).status,
      0,
    );
    const result = doctorProject(projectDir, { fix: true, adopt: true });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.match(result.fixed.join('\n'), /Artefatos do BOTA adicionados ao Git/);
    const staged = spawnSync('git', ['diff', '--cached', '--name-only'], {
      cwd: projectDir,
      encoding: 'utf8',
    });
    assert.match(
      staged.stdout ?? '',
      /^\.bota\/kit\/licenses\/THIRD-PARTY-NOTICES\.md$/m,
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor avisa papéis ausentes para extras e banco no manifesto', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const manifestPath = path.join(projectDir, '.bota', 'project.json');
    const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      project: { extras: string[]; database: string };
      components: { agents: string[] };
    };
    data.project.extras = ['docker', 'ci'];
    data.project.database = 'postgres';
    data.components.agents = data.components.agents.filter(
      (agent) => agent !== 'devops-engineer' && agent !== 'dba-specialist',
    );
    fs.writeFileSync(manifestPath, `${JSON.stringify(data, null, 2)}\n`);
    fs.writeFileSync(path.join(projectDir, 'docker-compose.yml'), 'services: {}\n');
    fs.writeFileSync(path.join(projectDir, 'Dockerfile'), 'FROM scratch\n');
    fs.writeFileSync(path.join(projectDir, '.env.example'), 'DATABASE_URL=\n');
    fs.mkdirSync(path.join(projectDir, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, '.github', 'workflows', 'ci.yml'),
      'name: CI\n',
    );

    const result = doctorProject(projectDir);
    assert.ok(
      result.warnings.some((warning) => warning.includes('devops-engineer')),
      JSON.stringify(result.warnings),
    );
    assert.ok(
      result.warnings.some((warning) => warning.includes('dba-specialist')),
      JSON.stringify(result.warnings),
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor avisa skills sem referência quando há histórico em docs/temp', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const planDir = path.join(projectDir, 'docs', 'temp', 'plans');
    fs.mkdirSync(planDir, { recursive: true });
    fs.writeFileSync(
      path.join(planDir, '2026-12-29-plano.md'),
      '# Plano\n\nUsa a skill planning-mode.\n',
    );
    const result = doctorProject(projectDir);
    const warning = result.warnings.find((item) =>
      item.includes('Skills instaladas sem referência'),
    );
    assert.ok(warning, JSON.stringify(result.warnings));
    assert.match(warning, /test-driven-development/);
    assert.doesNotMatch(warning, /planning-mode/);

    fs.writeFileSync(
      path.join(planDir, '2026-12-29-plano2.md'),
      '# Plano 2\n\nMenciona framework-rest-api-v2 sem referenciar a skill base.\n',
    );
    const boundary = doctorProject(projectDir);
    const boundaryWarning = boundary.warnings.find((item) =>
      item.includes('Skills instaladas sem referência'),
    );
    assert.ok(boundaryWarning);
    assert.match(boundaryWarning, /framework-rest-api\b/);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor detecta placeholder não resolvido no AGENTS.md', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.appendFileSync(path.join(projectDir, 'AGENTS.md'), '\n{{PENDENTE}}\n');
    const result = doctorProject(projectDir);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.includes('{{PENDENTE}}')));
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor aceita monorepo com banco sem extra docker quando apps/api tem .env.example', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-doctor-mono-'));
  try {
    writeKitDirectory(path.join(dir, '.bota', 'kit'), {
      skills: [],
      stackSkills: [],
      agents: [],
    });
    fs.mkdirSync(path.join(dir, 'apps', 'api'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'apps', 'web'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs', 'architecture'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.opencode', 'skills'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.opencode', 'agents'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.opencode', 'commands'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# AGENTS\n');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'mono', packageManager: 'pnpm@12.30.1' }),
    );
    fs.writeFileSync(path.join(dir, 'apps', 'api', '.env.example'), 'DATABASE_URL=postgres://db\n');
    fs.writeFileSync(path.join(dir, 'docs', 'architecture', 'README.md'), '# Arch\n');
    fs.mkdirSync(path.join(dir, 'docs', 'specs'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'docs', 'adr', '0001-architecture.md'),
      '# ADR 0001\n\n- Status: Accepted\n\n## Contexto e problema\n\nTexto\n\n## Decisão\n\nTexto\n\n## Alternativas consideradas\n\n- Outra\n\n## Consequências\n\n### Positivas\n\n- Ganho\n',
    );
    fs.writeFileSync(path.join(dir, 'docs', 'adr', 'README.md'), '# ADRs\n\n- [0001](0001-architecture.md)\n');
    fs.writeFileSync(path.join(dir, 'docs', 'specs', 'README.md'), '# Specs\n');
    fs.writeFileSync(
      path.join(dir, '.bota', 'project.json'),
      JSON.stringify(
        {
          bota: { version: '0.1.0', acronym: 'BOTA' },
          project: {
            name: 'mono',
            projectType: 'monorepo',
            database: 'postgres',
            architecture: 'clean',
            extras: [],
            harnesses: ['opencode'],
            stackKey: 'ts::nest',
            language: 'monorepo',
            monorepo: {
              apps: [
                { id: 'api', path: 'apps/api', stackKey: 'ts::nest', stack: 'Nest' },
                { id: 'web', path: 'apps/web', stackKey: 'ts::react', stack: 'React' },
              ],
            },
          },
          components: { skills: [], stackSkills: [], agents: [] },
          recipe: { verify: [] },
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        null,
        2,
      ),
    );
    fs.writeFileSync(
      path.join(dir, '.bota', 'harnesses.json'),
      JSON.stringify({
        harnesses: [
          {
            id: 'opencode',
            fallback: false,
            status: 'native',
            outputs: ['AGENTS.md', '.opencode/skills', '.opencode/agents', '.opencode/commands'],
          },
        ],
      }),
    );

    const result = doctorProject(dir);
    assert.equal(result.ok, true, JSON.stringify(result));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test('doctor valida índices de ADR/Spec, links e estrutura, e --fix cria índices ausentes', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.rmSync(path.join(projectDir, 'docs', 'adr', 'README.md'));
    fs.rmSync(path.join(projectDir, 'docs', 'specs', 'README.md'));
    const broken = doctorProject(projectDir);
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((error) => error.includes('docs/adr/README.md ausente')));
    assert.ok(broken.errors.some((error) => error.includes('docs/specs/README.md ausente')));
    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'adr', 'README.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'specs', 'README.md')), true);

    fs.writeFileSync(
      path.join(projectDir, 'docs', 'specs', '0001-login.md'),
      '# Spec 0001 — Login\n\n- Status: Accepted\n\n## Objetivo\n\nLogin\n\n## Requisitos\n\n- RF-001: autenticar\n\n## Critérios de aceite\n\n- CA-001: sessão criada\n',
    );
    const unindexed = doctorProject(projectDir);
    assert.equal(unindexed.ok, false);
    assert.ok(unindexed.errors.some((error) => error.includes('não indexa 0001-login.md')));
    const indexed = doctorProject(projectDir, { fix: true });
    assert.equal(indexed.ok, true, JSON.stringify(indexed));
    assert.match(
      fs.readFileSync(path.join(projectDir, 'docs', 'specs', 'README.md'), 'utf8'),
      /\[Spec 0001 — Login\]\(0001-login\.md\)[\s\S]*Accepted/,
    );

    fs.writeFileSync(
      path.join(projectDir, 'docs', 'adr', 'README.md'),
      '# ADRs\n\nTexto customizado.\n\n- [quebrado](nao-existe.md)\n\n- [externo](https://example.com)\n\n- [âncora](#topo)\n',
    );
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'specs', '0001-login.md'),
      '# Spec 0001 — Login\n\n- Status: Accepted\n\n## Objetivo\n\nLogin\n\n## Requisitos\n\n- RF-001: autenticar\n\n## Critérios de aceite\n\nTexto com CA-001 apenas em prosa.\n',
    );
    const bad = doctorProject(projectDir);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((error) => error.includes('link quebrado')));
    assert.ok(bad.errors.some((error) => error.includes('sem critérios de aceite')));
    assert.ok(bad.errors.some((error) => error.includes('não indexa 0001-architecture.md')));
    const fixedIndex = doctorProject(projectDir, { fix: true });
    assert.equal(fixedIndex.ok, false);
    assert.match(
      fs.readFileSync(path.join(projectDir, 'docs', 'adr', 'README.md'), 'utf8'),
      /Texto customizado/,
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor valida nome, Status, seções e listas RF/CA de ADR e Spec', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.writeFileSync(path.join(projectDir, 'docs', 'adr', 'notas.md'), '# Notas\n');
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'adr', '0002-invalida.md'),
      '# ADR 0002 — Inválida\n\n## Decisão\n\nTexto\n',
    );
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'specs', '0002-invalida.md'),
      '# Spec 0002 — Inválida\n\n- Status: Maybe\n\n## Objetivo\n\nX\n\n## Requisitos\n\nNenhum\n\n## Critérios de aceite\n\nTexto CA-001\n',
    );
    const result = doctorProject(projectDir);
    assert.equal(result.ok, false);
    const errors = result.errors.join('\n');
    assert.match(errors, /docs\/adr\/notas\.md fora do padrão NNNN-slug\.md/);
    assert.match(errors, /0002-invalida\.md sem campo Status/);
    assert.match(errors, /0002-invalida\.md sem seção obrigatória: ## Contexto e problema/);
    assert.match(errors, /docs\/specs\/0002-invalida\.md com Status inválido: Maybe/);
    assert.match(errors, /0002-invalida\.md sem requisitos \(RF-\*\)/);
    assert.match(errors, /0002-invalida\.md sem critérios de aceite \(CA-\*\)/);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor rejeita symlink ou link para fora e escapa tabela do índice', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const outside = path.join(parentDir, 'fora.md');
    fs.writeFileSync(outside, '# Fora\n');
    fs.symlinkSync(outside, path.join(projectDir, 'docs', 'adr', '0002-link.md'));
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'specs', 'README.md'),
      `${fs.readFileSync(path.join(projectDir, 'docs', 'specs', 'README.md'), 'utf8')}\n[x](https://example.com "t")\n[y](#ancora)\n[fora](../../../fora.md)\n`,
    );
    const result = doctorProject(projectDir);
    assert.equal(result.ok, false);
    const errors = result.errors.join('\n');
    assert.match(errors, /0002-link\.md não é arquivo regular/);
    assert.match(errors, /link quebrado: \.\.\/\.\.\/\.\.\/fora\.md/);

    fs.rmSync(path.join(projectDir, 'docs', 'adr', '0002-link.md'));
    const specIndexPath = path.join(projectDir, 'docs', 'specs', 'README.md');
    fs.writeFileSync(
      specIndexPath,
      fs.readFileSync(specIndexPath, 'utf8').replace('[fora](../../../fora.md)\n', ''),
    );
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'adr', '0002-tabela.md'),
      '# ADR 0002 — A | B ] C\n\n- Status: **Proposed**\n- Escopo: x | y\n\n## Contexto e problema\n\nTexto\n\n## Decisão\n\nTexto\n\n## Alternativas consideradas\n\n- Outra\n\n## Consequências\n\n- Efeito\n',
    );
    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    const index = fs.readFileSync(path.join(projectDir, 'docs', 'adr', 'README.md'), 'utf8');
    assert.match(index, /A \\\| B \\\] C/);
    assert.match(index, /x \\\| y/);
    assert.match(index, /\| Proposed \|/);
    const specIndex = fs.readFileSync(
      path.join(projectDir, 'docs', 'specs', 'README.md'),
      'utf8',
    );
    assert.match(specIndex, /\[x\]\(https:\/\/example\.com "t"\)/);
    assert.match(specIndex, /\[y\]\(#ancora\)/);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor e upgrade recusam symlink em índice, ADR e diretório de documentação', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const outsideAdr = path.join(parentDir, 'adr-externo.md');
    const outsideIndex = path.join(parentDir, 'indice-externo.md');
    fs.writeFileSync(outsideAdr, '# Externo\n');
    fs.writeFileSync(outsideIndex, '# Índice externo\n');
    const adrPath = path.join(projectDir, 'docs', 'adr', '0001-architecture.md');
    const adrIndexPath = path.join(projectDir, 'docs', 'adr', 'README.md');
    fs.rmSync(adrPath);
    fs.rmSync(adrIndexPath);
    fs.symlinkSync(outsideAdr, adrPath);
    fs.symlinkSync(outsideIndex, adrIndexPath);
    const specsDir = path.join(projectDir, 'docs', 'specs');
    const outsideSpecs = path.join(parentDir, 'specs-externo');
    fs.renameSync(specsDir, outsideSpecs);
    fs.symlinkSync(outsideSpecs, specsDir);

    const result = doctorProject(projectDir);
    assert.equal(result.ok, false);
    const errors = result.errors.join('\n');
    assert.match(errors, /docs\/adr\/README\.md não é arquivo regular/);
    assert.match(errors, /docs\/adr\/0001-architecture\.md não é arquivo regular/);
    assert.match(errors, /docs\/specs não é diretório regular/);

    upgradeProject(projectDir);
    doctorProject(projectDir, { fix: true });
    assert.equal(fs.readFileSync(outsideAdr, 'utf8'), '# Externo\n');
    assert.equal(fs.readFileSync(outsideIndex, 'utf8'), '# Índice externo\n');
    assert.equal(fs.existsSync(path.join(outsideSpecs, 'README.md')), true);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor e upgrade não seguem symlink pendente de índice ou ADR', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const outsideAdr = path.join(parentDir, 'adr-pendente.md');
    const outsideIndex = path.join(parentDir, 'indice-pendente.md');
    const outsideSpecIndex = path.join(parentDir, 'specs-pendente.md');
    const adrPath = path.join(projectDir, 'docs', 'adr', '0001-architecture.md');
    const adrIndexPath = path.join(projectDir, 'docs', 'adr', 'README.md');
    const specIndexPath = path.join(projectDir, 'docs', 'specs', 'README.md');
    fs.rmSync(adrPath);
    fs.rmSync(adrIndexPath);
    fs.rmSync(specIndexPath);
    fs.symlinkSync(outsideAdr, adrPath);
    fs.symlinkSync(outsideIndex, adrIndexPath);
    fs.symlinkSync(outsideSpecIndex, specIndexPath);

    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, false);
    upgradeProject(projectDir);
    assert.equal(fs.existsSync(outsideAdr), false);
    assert.equal(fs.existsSync(outsideIndex), false);
    assert.equal(fs.existsSync(outsideSpecIndex), false);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('doctor --fix migra ADR legado e upgradeProject cria índices ausentes', () => {
  const first = makeProject();
  try {
    const { projectDir } = first;
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'adr', '0001-architecture.md'),
      '# ADR 0001 — Arquitetura inicial\n\n- Projeto: demo-doctor\n- Arquitetura escolhida: Clean Architecture\n- Banco de dados: Nenhum\n\nDecisão gerada pelo BOTA com base nas escolhas do projeto.\n',
    );
    fs.rmSync(path.join(projectDir, 'docs', 'adr', 'README.md'));
    fs.rmSync(path.join(projectDir, 'docs', 'specs', 'README.md'));
    const fixed = doctorProject(projectDir, { fix: true });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    const adr = fs.readFileSync(
      path.join(projectDir, 'docs', 'adr', '0001-architecture.md'),
      'utf8',
    );
    assert.match(adr, /Status: Accepted/);
    assert.match(adr, /## Contexto e problema/);
    assert.match(adr, /Decisão gerada pelo BOTA/);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'adr', 'README.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'specs', 'README.md')), true);
  } finally {
    fs.rmSync(first.parentDir, { recursive: true, force: true });
  }

  const second = makeProject();
  try {
    const { projectDir } = second;
    fs.writeFileSync(
      path.join(projectDir, 'docs', 'adr', '0001-architecture.md'),
      '# ADR 0001 — Arquitetura inicial\n\n- Projeto: demo-doctor\n- Arquitetura escolhida: Clean Architecture\n- Banco de dados: Nenhum\n\nDecisão gerada pelo BOTA com base nas escolhas do projeto.\n',
    );
    fs.rmSync(path.join(projectDir, 'docs', 'adr', 'README.md'));
    fs.rmSync(path.join(projectDir, 'docs', 'specs', 'README.md'));
    const result = upgradeProject(projectDir);
    assert.equal(result.changed, true);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'adr', 'README.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'specs', 'README.md')), true);
    const doctor = doctorProject(projectDir);
    assert.equal(doctor.ok, true, JSON.stringify(doctor));
  } finally {
    fs.rmSync(second.parentDir, { recursive: true, force: true });
  }
});
