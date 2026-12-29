import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import {
  installProject,
  matchesPattern,
  PreflightError,
  validateProjectName,
  type InstallEvent,
} from '../src/installer.js';
import type { InstallRecipe, ProjectConfig } from '../src/types.js';

function makeRecipe(options: {
  failCommand?: boolean;
  verify?: string[];
  createPackage?: boolean;
} = {}): InstallRecipe {
  const { failCommand = false, verify = ['package.json'], createPackage = true } = options;

  return {
    tools: ['node'],
    buildCommands: (ctx) => [
      {
        command: process.execPath,
        args: [
          '-e',
          failCommand
            ? 'process.exit(1)'
            : `const fs=require('node:fs'); const name=${JSON.stringify(ctx.projectName)}; fs.mkdirSync(name); ${
                createPackage
                  ? `fs.writeFileSync(name + '/package.json', JSON.stringify({ name }) + '\\n');`
                  : ''
              }`,
        ],
        cwd: 'staging',
      },
    ],
    verify,
  };
}

function makeConfig(name = 'demo-api', gitInit = false): ProjectConfig {
  return {
    name,
    description: 'API de teste',
    stackKey: 'ts::nest',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'none',
    architecture: 'clean',
    extras: [],
    harnesses: ['opencode'],
    gitInit,
  };
}

function makeTempParent(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'scaffold-test-'));
}

test('validateProjectName rejeita traversal e nomes inválidos', () => {
  assert.throws(() => validateProjectName('..'));
  assert.throws(() => validateProjectName('a/b'));
  assert.throws(() => validateProjectName(''));
  assert.doesNotThrow(() => validateProjectName('demo-api_1'));
});

test('matchesPattern suporta arquivo exato e wildcard', () => {
  const root = makeTempParent();
  try {
    fs.writeFileSync(path.join(root, 'vite.config.ts'), '');
    assert.equal(matchesPattern(root, 'vite.config.*'), true);
    assert.equal(matchesPattern(root, 'missing.*'), false);
    assert.equal(matchesPattern(root, 'vite.config.ts'), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('instalação bem-sucedida cria overlay e registra componentes', () => {
  const parentDir = makeTempParent();
  const events: InstallEvent[] = [];

  try {
    const result = installProject(
      {
        parentDir,
        config: makeConfig('demo-api'),
        stack: parseStackKey('ts::nest'),
        recipe: makeRecipe(),
      },
      {
        toolChecker: () => true,
        now: () => new Date('2026-01-02T03:04:05.000Z'),
        onEvent: (event) => events.push(event),
      },
    );

    const projectDir = path.join(parentDir, 'demo-api');
    assert.equal(result.projectDir, projectDir);
    assert.equal(fs.existsSync(path.join(projectDir, 'package.json')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'AGENTS.md')), true);
    const agentsMd = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /Idioma dos nomes internos \(código\): en/);
    assert.match(agentsMd, /Idioma do contrato externo \(rotas, JSON, UI\): pt-BR/);
    assert.match(agentsMd, /Sistema de referência\/paridade: nenhum/);
    assert.equal(fs.existsSync(path.join(projectDir, '.bota', 'project.json')), true);
    assert.equal(
      fs.existsSync(path.join(projectDir, '.bota', 'kit', 'guardrails', 'planning-mode.md')),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(projectDir, '.bota', 'kit', 'roles', 'ROUTING.md')),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(projectDir, '.bota', 'kit', 'skills', 'planning-mode', 'SKILL.md')),
      true,
    );
    const planTemplatePath = path.join(
      projectDir,
      '.bota',
      'kit',
      'skills',
      'planning-mode',
      'references',
      'plan-template.md',
    );
    assert.equal(fs.existsSync(planTemplatePath), true);
    const planningSkill = fs.readFileSync(
      path.join(projectDir, '.bota', 'kit', 'skills', 'planning-mode', 'SKILL.md'),
      'utf8',
    );
    assert.match(planningSkill, /references\/plan-template\.md/);
    assert.match(planningSkill, /Durante o planejamento/);
    assert.match(planningSkill, /Impacto no kit|impacto no kit/);
    const planTemplate = fs.readFileSync(planTemplatePath, 'utf8');
    assert.match(planTemplate, /Impacto no kit/);
    assert.match(planTemplate, /Critérios de aceite/);
    assert.match(planTemplate, /Dado/);
    assert.match(planTemplate, /rollback/i);
    const planningWorkflow = fs.readFileSync(
      path.join(projectDir, '.bota', 'kit', 'workflows', 'planning-mode.md'),
      'utf8',
    );
    assert.match(
      planningWorkflow,
      /\.\.\/skills\/planning-mode\/references\/plan-template\.md/,
    );
    assert.match(planningWorkflow, /writing-plans/);
    assert.equal(
      fs.existsSync(path.join(projectDir, '.bota', 'kit', 'agents', 'software-architect.md')),
      true,
    );
    assert.equal(fs.existsSync(path.join(projectDir, '.bota', 'harnesses.json')), true);
    for (const hook of ['pre-commit', 'pre-push', 'commit-msg']) {
      const hookPath = path.join(projectDir, '.bota', 'kit', 'hooks', hook);
      assert.equal(fs.existsSync(hookPath), true, hookPath);
      assert.ok((fs.statSync(hookPath).mode & 0o111) !== 0, `${hook} executável`);
    }
    const finishScript = path.join(
      projectDir,
      '.bota',
      'kit',
      'scripts',
      'finish-check.sh',
    );
    assert.equal(fs.existsSync(finishScript), true);
    assert.ok((fs.statSync(finishScript).mode & 0o111) !== 0);
    assert.equal(
      fs.existsSync(
        path.join(projectDir, '.bota', 'kit', 'scripts', 'check-commit-msg.sh'),
      ),
      true,
    );

    const agents = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
    assert.match(agents, /# AGENTS\.md — demo-api/);
    assert.match(agents, /TypeScript \+ Node · NestJS/);
    assert.match(agents, /Biblioteca de UI: nenhuma/);
    assert.match(agents, /Planning mode/);
    assert.match(agents, /Decisões e especificações/);
    assert.match(agents, /docs\/adr\/README\.md/);
    assert.match(agents, /docs\/specs\/README\.md/);
    const specTemplate = path.join(
      projectDir,
      '.bota',
      'kit',
      'skills',
      'planning-mode',
      'references',
      'spec-template.md',
    );
    assert.equal(fs.existsSync(specTemplate), true);
    assert.match(fs.readFileSync(specTemplate, 'utf8'), /RF-001/);
    assert.match(fs.readFileSync(specTemplate, 'utf8'), /CA-001/);
    assert.match(agents, /Agentes especializados e skills/);
    assert.match(agents, /specialist-routing/);
    assert.match(agents, /registre no plano e no relatório final `Agentes:` e `Skills:`/);
    assert.match(agents, /Commit e PR/);
    assert.match(agents, /finish-check\.sh/);
    assert.match(agents, /Conventional Commits/);
    assert.match(agents, /Co-Authored-By/);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(projectDir, '.bota', 'project.json'), 'utf8'),
    ) as {
      bota: { version: string; acronym: string };
      project: { name: string; framework: string; uiLibrary: string };
      components: { skills: string[]; agents: string[] };
      createdAt: string;
    };
    assert.equal(manifest.bota.acronym, 'Bootstrap Orientado a Templates e Agentes');
    assert.equal(manifest.project.name, 'demo-api');
    assert.equal(manifest.project.framework, 'nest');
    assert.equal(manifest.project.uiLibrary, 'none');
    assert.equal(manifest.createdAt, '2026-01-02T03:04:05.000Z');
    assert.ok(manifest.components.skills.includes('planning-mode'));
    assert.ok(manifest.components.agents.includes('backend-developer'));

    const types = events.map((event) => event.type);
    assert.deepEqual(types, [
      'preflight',
      'staging',
      'command',
      'verify',
      'overlay',
      'extras',
      'harnesses',
      'move',
    ]);

    const entries = fs.readdirSync(parentDir);
    assert.deepEqual(entries, ['demo-api']);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('falha de comando descarta o staging e não cria destino', () => {
  const parentDir = makeTempParent();
  try {
    assert.throws(
      () =>
        installProject(
          {
            parentDir,
            config: makeConfig('demo-fail'),
            stack: parseStackKey('ts::nest'),
            recipe: makeRecipe({ failCommand: true }),
          },
          { toolChecker: () => true },
        ),
      /Comando falhou/,
    );
    assert.deepEqual(fs.readdirSync(parentDir), []);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('falha de verificação descarta o staging', () => {
  const parentDir = makeTempParent();
  try {
    assert.throws(
      () =>
        installProject(
          {
            parentDir,
            config: makeConfig('demo-verify'),
            stack: parseStackKey('ts::nest'),
            recipe: makeRecipe({ verify: ['package.json', 'missing.txt'] }),
          },
          { toolChecker: () => true },
        ),
      /Arquivos esperados não encontrados: missing\.txt/,
    );
    assert.deepEqual(fs.readdirSync(parentDir), []);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('pré-requisito ausente bloqueia antes de criar staging', () => {
  const parentDir = makeTempParent();
  try {
    assert.throws(
      () =>
        installProject(
          {
            parentDir,
            config: makeConfig('demo-preflight'),
            stack: parseStackKey('ts::nest'),
            recipe: makeRecipe(),
          },
          { toolChecker: () => false },
        ),
      (error: unknown) =>
        error instanceof PreflightError && error.missing.includes('node'),
    );
    assert.deepEqual(fs.readdirSync(parentDir), []);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('destino existente é recusado antes de executar receita', () => {
  const parentDir = makeTempParent();
  try {
    fs.mkdirSync(path.join(parentDir, 'demo-existing'));
    assert.throws(
      () =>
        installProject(
          {
            parentDir,
            config: makeConfig('demo-existing'),
            stack: parseStackKey('ts::nest'),
            recipe: makeRecipe(),
          },
          { toolChecker: () => true },
        ),
      /Destino já existe/,
    );
    assert.deepEqual(fs.readdirSync(parentDir), ['demo-existing']);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('git init opcional cria repositório no projeto final', () => {
  const parentDir = makeTempParent();
  const gitEnv = {
    GIT_AUTHOR_NAME: 'Teste',
    GIT_AUTHOR_EMAIL: 'teste@example.com',
    GIT_COMMITTER_NAME: 'Teste',
    GIT_COMMITTER_EMAIL: 'teste@example.com',
  };
  const previousEnv = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(gitEnv)) {
    previousEnv.set(key, process.env[key]);
    process.env[key] = value;
  }
  try {
    installProject(
      {
        parentDir,
        config: makeConfig('demo-git', true),
        stack: parseStackKey('ts::nest'),
        recipe: makeRecipe(),
      },
      { toolChecker: () => true },
    );
    assert.equal(fs.existsSync(path.join(parentDir, 'demo-git', '.git')), true);
    const hooksPath = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
      cwd: path.join(parentDir, 'demo-git'),
      encoding: 'utf8',
    });
    assert.equal(hooksPath.status, 0);
    assert.equal((hooksPath.stdout ?? '').trim(), '.bota/kit/hooks');

    const log = spawnSync('git', ['log', '-1', '--pretty=%s'], {
      cwd: path.join(parentDir, 'demo-git'),
      encoding: 'utf8',
    });
    assert.equal(log.status, 0);
    assert.equal((log.stdout ?? '').trim(), 'chore: bootstrap BOTA');

    const status = spawnSync('git', ['status', '--porcelain'], {
      cwd: path.join(parentDir, 'demo-git'),
      encoding: 'utf8',
    });
    assert.equal(status.status, 0);
    assert.equal((status.stdout ?? '').trim(), '');

    const tracked = spawnSync('git', ['ls-files'], {
      cwd: path.join(parentDir, 'demo-git'),
      encoding: 'utf8',
    });
    assert.equal(tracked.status, 0);
    assert.match(tracked.stdout ?? '', /^\.gitignore$/m);
    assert.match(tracked.stdout ?? '', /^AGENTS\.md$/m);
    assert.match(tracked.stdout ?? '', /^\.bota\/kit\/hooks\/pre-commit$/m);
    assert.match(tracked.stdout ?? '', /^\.bota\/project\.json$/m);
  } finally {
    for (const [key, value] of previousEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('smoke check roda quando runSmoke está ativo', () => {
  const parentDir = makeTempParent();
  try {
    const events: InstallEvent[] = [];
    const recipe: InstallRecipe = {
      ...makeRecipe(),
      smoke: [
        {
          command: process.execPath,
          args: ['-e', 'process.exit(0)'],
          cwd: 'project',
        },
      ],
    };

    installProject(
      {
        parentDir,
        config: makeConfig('demo-smoke'),
        stack: parseStackKey('ts::nest'),
        recipe,
      },
      {
        toolChecker: () => true,
        runSmoke: true,
        onEvent: (event) => events.push(event),
      },
    );

    assert.deepEqual(
      events.map((event) => event.type),
      [
        'preflight',
        'staging',
        'command',
        'verify',
        'overlay',
        'extras',
        'harnesses',
        'smoke',
        'move',
      ],
    );
    assert.equal(fs.existsSync(path.join(parentDir, 'demo-smoke', '.bota', 'project.json')), true);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('falha no smoke check descarta o staging', () => {
  const parentDir = makeTempParent();
  try {
    const recipe: InstallRecipe = {
      ...makeRecipe(),
      smoke: [
        {
          command: process.execPath,
          args: ['-e', 'process.exit(1)'],
          cwd: 'project',
        },
      ],
    };

    assert.throws(
      () =>
        installProject(
          {
            parentDir,
            config: makeConfig('demo-smoke-fail'),
            stack: parseStackKey('ts::nest'),
            recipe,
          },
          { toolChecker: () => true, runSmoke: true },
        ),
      /Smoke check falhou/,
    );
    assert.deepEqual(fs.readdirSync(parentDir), []);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('projeto TS sincroniza lockfile após definir packageManager no overlay', () => {
  const parentDir = makeTempParent();
  try {
    const commands: string[][] = [];
    const recipe: InstallRecipe = {
      tools: ['node'],
      buildCommands: () => [],
      configure: (projectDir, ctx) => {
        fs.mkdirSync(projectDir, { recursive: true });
        fs.writeFileSync(
          path.join(projectDir, 'package.json'),
          JSON.stringify({ name: ctx.projectName }),
        );
        fs.writeFileSync(
          path.join(projectDir, 'pnpm-lock.yaml'),
          "lockfileVersion: '9.0'\n",
        );
      },
      verify: ['package.json'],
    };
    installProject(
      {
        parentDir,
        config: makeConfig('demo-lock'),
        stack: parseStackKey('ts::nest'),
        recipe,
      },
      {
        toolChecker: () => true,
        runCommand: (spec) => {
          commands.push([spec.command, ...spec.args]);
          return 0;
        },
      },
    );
    assert.ok(
      commands.some(
        (cmd) =>
          cmd[0] === 'pnpm' &&
          cmd[1] === 'install' &&
          cmd.includes('--no-frozen-lockfile'),
      ),
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});
