import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import { installProject } from '../src/installer.js';
import { getInstallRecipe } from '../src/recipes.js';
import type { InstallRecipe, ProjectConfig } from '../src/types.js';
import { BOTA_VERSION } from '../src/version.js';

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

test('CLI update consulta o registry configurado e exporta JSON', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ name: 'bota-cli', version: '9.9.9' }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const registry = `http://127.0.0.1:${address.port}`;
    const child = spawn(process.execPath, [cli, 'update', '--json'], {
      cwd: process.cwd(),
      env: { ...process.env, BOTA_REGISTRY_URL: registry },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const status = await new Promise<number | null>((resolve) => {
      child.on('close', (code) => resolve(code));
    });
    assert.equal(status, 0, stderr);
    const payload = JSON.parse(stdout) as {
      current: string;
      latest: string;
      updateAvailable: boolean;
    };
    assert.equal(payload.latest, '9.9.9');
    assert.equal(payload.updateAvailable, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('CLI upgrade --online bloqueia quando há versão mais nova do CLI', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ name: 'bota-cli', version: '9.9.9' }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const registry = `http://127.0.0.1:${address.port}`;
    const child = spawn(process.execPath, [cli, 'upgrade', '--online'], {
      cwd: os.tmpdir(),
      env: { ...process.env, BOTA_REGISTRY_URL: registry },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const status = await new Promise<number | null>((resolve) => {
      child.on('close', (code) => resolve(code));
    });
    assert.equal(status, 1);
    assert.match(
      stdout + stderr,
      new RegExp(
        `Nova versão disponível: ${BOTA_VERSION.replace(/\./g, '\\.')} -> 9\\.9\\.9`,
      ),
    );
    assert.doesNotMatch(stdout, /Projeto atualizado/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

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

    const docs = runCli(['docs', 'sync', projectDir, '--json']);
    assert.equal(docs.status, 0, docs.stderr);
    assert.equal((JSON.parse(docs.stdout) as { ok: boolean }).ok, true);

    assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: projectDir }).status, 0);
    assert.equal(spawnSync('git', ['add', '-A'], { cwd: projectDir }).status, 0);
    assert.equal(
      spawnSync(
        'git',
        ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.com', 'commit', '--quiet', '--no-verify', '-m', 'chore: init'],
        { cwd: projectDir },
      ).status,
      0,
    );
    const report = runCli(['report', 'demo', projectDir, '--base', 'HEAD']);
    assert.equal(report.status, 0, report.stderr);
    assert.match(report.stdout, /docs\/temp\/reports\/\d{4}-\d{2}-\d{2}-demo\.md/);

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
