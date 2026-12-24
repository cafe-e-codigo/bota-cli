import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { installProject } from '../src/installer.js';
import { getInstallRecipe } from '../src/recipes.js';
import type { InstallRecipe, ProjectConfig } from '../src/types.js';

const cli = path.join(process.cwd(), 'dist', 'src', 'cli.js');

function runCli(args: string[], cwd = process.cwd()): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

test('CLI --preset fullstack monta plano de monorepo sem TTY', () => {
  const result = runCli([
    'new',
    '--name',
    'preset-full',
    '--preset',
    'fullstack',
    '--yes',
    '--dry-run',
    '--json',
  ]);
  assert.equal(result.status, 0, result.stderr);
  const payload = JSON.parse(result.stdout) as {
    ok: boolean;
    plan: {
      project: {
        projectType: string;
        database: string;
        extras: string[];
      };
      apps: Array<{ path: string }>;
    };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.plan.project.projectType, 'monorepo');
  assert.equal(payload.plan.project.database, 'postgres');
  assert.ok(payload.plan.project.extras.includes('docker'));
  assert.deepEqual(payload.plan.apps.map((app) => app.path), ['apps/api', 'apps/web']);
});

test('CLI --preset aceita override explícito e rejeita preset inválido', () => {
  const overridden = runCli([
    'new',
    '--name',
    'preset-cli-go',
    '--preset',
    'cli',
    '--stack',
    'go::nenhum',
    '--yes',
    '--dry-run',
    '--json',
  ]);
  assert.equal(overridden.status, 0, overridden.stderr);
  const payload = JSON.parse(overridden.stdout) as {
    plan: { project: { stack: string } };
  };
  assert.match(payload.plan.project.stack, /Go/);

  const invalid = runCli(['new', '--name', 'x', '--preset', 'inexistente', '--yes']);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Preset inválido/);
});

test('CLI doctor e verify funcionam em projeto existente', () => {
  const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-cli-doctor-'));
  try {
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
      name: 'cli-doctor',
      description: 'Doctor CLI',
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
    const projectDir = path.join(parentDir, 'cli-doctor');

    const doctor = runCli(['doctor', projectDir, '--json']);
    assert.equal(doctor.status, 0, doctor.stderr);
    const payload = JSON.parse(doctor.stdout) as { ok: boolean };
    assert.equal(payload.ok, true);

    const verify = runCli(['verify', projectDir, '--plain']);
    assert.equal(verify.status, 0, verify.stderr);
    assert.match(verify.stdout, /Projeto consistente/);

    const added = runCli(['add', 'harness', 'claude-code'], projectDir);
    assert.equal(added.status, 0, added.stderr);
    assert.equal(fs.existsSync(path.join(projectDir, 'CLAUDE.md')), true);

    const upgraded = runCli(['upgrade', projectDir], projectDir);
    assert.equal(upgraded.status, 0, upgraded.stderr);
    assert.match(upgraded.stdout, /Projeto (atualizado|já está atualizado)/);
  } finally {
    fs.rmSync(parentDir, { recursive: true, force: true });
  }
});
