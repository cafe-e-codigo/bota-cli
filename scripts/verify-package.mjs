#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: 'utf8',
    stdio: options.inherit ? 'inherit' : 'pipe',
    env: { ...process.env, ...(options.env ?? {}) },
  });

  if (result.error) {
    throw new Error(`${command}: ${result.error.message}`);
  }

  if (result.status !== 0) {
    throw new Error(
      `Comando falhou (exit ${result.status}): ${command} ${args.join(' ')}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`,
    );
  }

  return result.stdout ?? '';
}

function main() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-pack-'));
  try {
    console.log('1/5 gerando tarball com npm pack');
    run('npm', ['pack', '--pack-destination', tempDir]);

    const tarballs = fs.readdirSync(tempDir).filter((name) => name.endsWith('.tgz'));
    if (tarballs.length !== 1) {
      throw new Error(`Esperava 1 tarball em ${tempDir}, encontrei: ${tarballs.join(', ')}`);
    }
    const tarball = path.join(tempDir, tarballs[0]);

    console.log('2/5 executando via npx a partir do tarball');
    const npxVersion = run('npx', ['--yes', '--package', tarball, 'bota', '--version']).trim();
    if (!/^\d+\.\d+\.\d+/.test(npxVersion)) {
      throw new Error(`Versão inesperada via npx: ${JSON.stringify(npxVersion)}`);
    }

    console.log('3/5 instalando globalmente em prefixo isolado');
    const globalPrefix = path.join(tempDir, 'global');
    run('npm', ['install', '--global', '--prefix', globalPrefix, tarball]);
    const globalBin = path.join(globalPrefix, 'bin', 'bota');
    if (!fs.existsSync(globalBin)) {
      throw new Error(`Binário global não encontrado em ${globalBin}`);
    }
    const globalVersion = run(globalBin, ['--version']).trim();
    if (!/^\d+\.\d+\.\d+/.test(globalVersion)) {
      throw new Error(`Versão inesperada no binário global: ${JSON.stringify(globalVersion)}`);
    }

    console.log('4/5 executando new --dry-run --json sem TTY via npx');
    const parentDir = path.join(tempDir, 'projetos');
    fs.mkdirSync(parentDir, { recursive: true });
    const jsonOutput = run(
      'npx',
      [
        '--yes',
        '--package',
        tarball,
        'bota',
        'new',
        '--name',
        'pkg-api',
        '--description',
        'API de teste de pacote',
        '--stack',
        'ts::nest',
        '--git',
        '--dry-run',
        '--json',
      ],
      { cwd: parentDir },
    );
    const payload = JSON.parse(jsonOutput);
    if (!payload.ok || !payload.dryRun || payload.plan?.project?.stack !== 'TypeScript + Node · NestJS') {
      throw new Error(`Payload JSON inesperado: ${jsonOutput}`);
    }
    if (fs.readdirSync(parentDir).length !== 0) {
      throw new Error('Dry-run criou arquivos inesperados');
    }

    console.log('5/5 validando help/version do pacote global');
    const help = run('npx', ['--yes', '--package', tarball, 'bota', '--help']);
    if (!help.includes('Bootstrap Orientado a Templates e Agentes')) {
      throw new Error('Help do pacote não contém o acrônimo do BOTA');
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          tarball: tarballs[0],
          npxVersion,
          globalVersion,
          dryRunStack: payload.plan.project.stack,
        },
        null,
        2,
      ),
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
