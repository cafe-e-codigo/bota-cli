import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { doctorProject } from '../src/doctor.js';
import { installProject } from '../src/installer.js';
import {
  addExtra,
  addHarness,
  upgradeProject,
} from '../src/project-ops.js';
import { getInstallRecipe } from '../src/recipes.js';
import type { InstallRecipe, ProjectConfig } from '../src/types.js';
import { BOTA_VERSION } from '../src/version.js';

function makeProject(name = 'demo-ops'): { parentDir: string; projectDir: string } {
  const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-ops-'));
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
    name,
    description: 'Ops',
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
  installProject({ parentDir, config, stack, recipe }, { toolChecker: () => true });
  return { parentDir, projectDir: path.join(parentDir, name) };
}

function manifest(projectDir: string): {
  bota: { version: string };
  project: { harnesses: string[]; extras: string[]; architecture: string };
  components: { skills: string[]; agents: string[] };
} {
  return JSON.parse(
    fs.readFileSync(path.join(projectDir, '.bota', 'project.json'), 'utf8'),
  );
}

test('addHarness adiciona Claude Code, regenera links e atualiza manifesto', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const result = addHarness(projectDir, 'claude-code');
    assert.equal(result.changed, true);
    const data = manifest(projectDir);
    assert.deepEqual(data.project.harnesses, ['opencode', 'claude-code']);
    assert.equal(fs.existsSync(path.join(projectDir, 'CLAUDE.md')), true);
    assert.equal(
      fs.existsSync(path.join(projectDir, '.claude', 'skills', 'planning-mode')),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(projectDir, '.claude', 'agents', 'software-architect.md')),
      true,
    );
    const again = addHarness(projectDir, 'claude-code');
    assert.equal(again.changed, false);
    assert.equal(doctorProject(projectDir).ok, true);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('addExtra integration-tests cria arquivos e sincroniza skills do kit', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const result = addExtra(projectDir, 'integration-tests');
    assert.equal(result.changed, true);
    const data = manifest(projectDir);
    assert.deepEqual(data.project.extras, ['integration-tests']);
    assert.equal(
      fs.existsSync(path.join(projectDir, 'tests', 'integration', 'README.md')),
      true,
    );
    assert.ok(data.components.skills.includes('framework-testing'));
    assert.equal(
      fs.existsSync(path.join(projectDir, '.bota', 'kit', 'skills', 'framework-testing')),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(projectDir, '.opencode', 'skills', 'framework-testing')),
      true,
    );
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('addExtra docker gera Dockerfile e compose para API', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const result = addExtra(projectDir, 'docker');
    assert.equal(result.changed, true);
    assert.equal(fs.existsSync(path.join(projectDir, 'Dockerfile')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'docker-compose.yml')), true);
    assert.equal(doctorProject(projectDir).ok, true);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('upgrade atualiza kit e versão sem tocar no código do app', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    fs.writeFileSync(path.join(projectDir, 'src', 'keep.ts'), 'export const keep = true;\n');
    fs.writeFileSync(
      path.join(projectDir, '.bota', 'kit', 'catalog.json'),
      '{"version":"stale"}\n',
    );
    const result = upgradeProject(projectDir);
    assert.equal(result.changed, true);
    assert.equal(fs.readFileSync(path.join(projectDir, 'src', 'keep.ts'), 'utf8'), 'export const keep = true;\n');
    const catalog = JSON.parse(
      fs.readFileSync(path.join(projectDir, '.bota', 'kit', 'catalog.json'), 'utf8'),
    ) as { version: string };
    assert.equal(catalog.version, BOTA_VERSION);
    assert.equal(manifest(projectDir).bota.version, BOTA_VERSION);
    const again = upgradeProject(projectDir);
    assert.equal(again.changed, false);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('upgrade remove arquivos obsoletos do kit, atualiza AGENTS.md e preserva customizações', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const staleLicense = path.join(
      projectDir,
      '.bota',
      'kit',
      'licenses',
      'legacy-LICENSE.txt',
    );
    fs.writeFileSync(staleLicense, 'legacy license\n');
    const legacyNote = path.join(
      projectDir,
      '.bota',
      'kit',
      'skills',
      'planning-mode',
      'legacy-note.md',
    );
    fs.writeFileSync(legacyNote, 'legacy\n');
    const skillFile = path.join(
      projectDir,
      '.bota',
      'kit',
      'skills',
      'planning-mode',
      'SKILL.md',
    );
    fs.writeFileSync(skillFile, 'legacy skill\n');
    const agentsPath = path.join(projectDir, 'AGENTS.md');
    const agentsBefore = fs
      .readFileSync(agentsPath, 'utf8')
      .replace(/^4\. declare no plano.*\n/m, '');
    assert.ok(agentsBefore.includes('Manifesto do BOTA'));
    assert.ok(!agentsBefore.includes('declare no plano'));
    fs.writeFileSync(agentsPath, agentsBefore);
    const customRoot = path.join(projectDir, 'custom-compose.yml');
    fs.writeFileSync(customRoot, 'services: {}\n');
    fs.writeFileSync(path.join(projectDir, 'src', 'keep.ts'), 'export const keep = true;\n');

    const result = upgradeProject(projectDir);
    assert.equal(result.changed, true);
    assert.equal(fs.existsSync(staleLicense), false);
    assert.equal(fs.existsSync(legacyNote), false);
    assert.equal(
      fs.readFileSync(skillFile, 'utf8'),
      fs.readFileSync(
        path.join(process.cwd(), 'templates', 'kit', 'skills', 'planning-mode', 'SKILL.md'),
        'utf8',
      ),
    );
    assert.match(fs.readFileSync(agentsPath, 'utf8'), /declare no plano mudanças em `\.bota\/kit\/`/);
    assert.equal(fs.readFileSync(customRoot, 'utf8'), 'services: {}\n');
    assert.equal(
      fs.readFileSync(path.join(projectDir, 'src', 'keep.ts'), 'utf8'),
      'export const keep = true;\n',
    );
    const again = upgradeProject(projectDir);
    assert.equal(again.changed, false);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('upgrade ativa os git hooks em projeto com repositório', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const init = spawnSync('git', ['init', '--quiet'], { cwd: projectDir });
    assert.equal(init.status, 0);
    const result = upgradeProject(projectDir);
    assert.equal(result.changed, true);
    const hooks = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
      cwd: projectDir,
      encoding: 'utf8',
    });
    assert.equal((hooks.stdout ?? '').trim(), '.bota/kit/hooks');
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});

test('project-ops rejeita manifesto com path traversal sem tocar fora do projeto', () => {
  const { parentDir, projectDir } = makeProject();
  try {
    const manifestPath = path.join(projectDir, '.bota', 'project.json');
    const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      components: { skills: string[] };
    };
    data.components.skills = ['../../escape'];
    fs.writeFileSync(manifestPath, `${JSON.stringify(data, null, 2)}\n`);

    assert.throws(() => addHarness(projectDir, 'claude-code'), /Manifesto inválido/);
    assert.throws(() => upgradeProject(projectDir), /Manifesto inválido/);
    assert.equal(fs.existsSync(path.join(parentDir, 'escape')), false);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});
