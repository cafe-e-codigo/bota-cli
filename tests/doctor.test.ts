import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { doctorProject, formatDoctorResult } from '../src/doctor.js';
import { installProject } from '../src/installer.js';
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
    fs.writeFileSync(path.join(dir, 'docs', 'adr', '0001-architecture.md'), '# ADR\n');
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
