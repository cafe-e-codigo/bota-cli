import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

function copyScript(name: string, destDir: string): string {
  const source = path.join(process.cwd(), 'templates', 'kit', 'scripts', name);
  fs.mkdirSync(destDir, { recursive: true });
  const target = path.join(destDir, name);
  fs.copyFileSync(source, target);
  fs.chmodSync(target, 0o755);
  return target;
}

function makeProject(): { root: string; script: string; manifest: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-resources-'));
  const script = copyScript(
    'test-resources.sh',
    path.join(root, '.bota', 'kit', 'scripts'),
  );
  const manifest = path.join(root, '.bota', 'tmp', 'test-resources.tsv');
  return { root, script, manifest };
}

function runTool(script: string, root: string, args: string[]) {
  return spawnSync('sh', [script, ...args], { cwd: root, encoding: 'utf8' });
}

function startSleeper(): ChildProcess {
  return spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
  });
}

function startServer(): Promise<{ child: ChildProcess; port: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        "const http=require('http');const s=http.createServer((q,r)=>r.end('ok'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port));",
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let output = '';
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('servidor de teste não iniciou a tempo'));
    }, 5000);
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      output += chunk;
      const match = output.match(/^(\d+)/m);
      if (match) {
        clearTimeout(timeout);
        resolve({ child, port: Number(match[1]) });
      }
    });
  });
}

function waitForExit(child: ChildProcess, timeoutMs = 3000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`processo ${child.pid} não encerrou a tempo`));
    }, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('cleanup encerra processo registrado e remove arquivo e diretório', async () => {
  const { root, script, manifest } = makeProject();
  let child: ChildProcess | undefined;
  try {
    child = startSleeper();
    const pid = child.pid;
    assert.ok(pid);
    const exited = waitForExit(child);

    const registered = runTool(script, root, [
      'register-process',
      String(pid),
      'api e2e',
    ]);
    assert.equal(registered.status, 0, registered.stderr);
    assert.match(registered.stdout, /registrado: processo pid=/);

    const leftoverFile = path.join(root, 'leftover.txt');
    const leftoverDir = path.join(root, 'leftover-dir');
    fs.writeFileSync(leftoverFile, 'temporário');
    fs.mkdirSync(leftoverDir);
    fs.writeFileSync(path.join(leftoverDir, 'child.txt'), 'temporário');
    assert.equal(
      runTool(script, root, ['register-file', leftoverFile, 'fixture']).status,
      0,
    );
    assert.equal(
      runTool(script, root, ['register-dir', leftoverDir, 'fixture']).status,
      0,
    );
    assert.equal(fs.existsSync(manifest), true);

    const cleaned = runTool(script, root, ['cleanup']);
    assert.equal(cleaned.status, 0, cleaned.stderr);
    assert.match(cleaned.stdout, /limpo: processo pid=/);
    assert.match(cleaned.stdout, /limpo: file /);
    assert.match(cleaned.stdout, /limpo: dir /);
    await exited;
    assert.equal(isAlive(pid), false);
    assert.equal(fs.existsSync(leftoverFile), false);
    assert.equal(fs.existsSync(leftoverDir), false);
    assert.equal(fs.existsSync(manifest), false);
  } finally {
    if (child?.pid && isAlive(child.pid)) {
      child.kill('SIGKILL');
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('register-port encontra o ouvinte e cleanup libera a porta', async (t) => {
  const hasPortTool =
    spawnSync('sh', [
      '-c',
      'command -v ss >/dev/null 2>&1 || command -v lsof >/dev/null 2>&1',
    ]).status === 0;
  if (!hasPortTool) {
    t.skip('ss/lsof ausentes');
    return;
  }

  const { root, script, manifest } = makeProject();
  let child: ChildProcess | undefined;
  try {
    const server = await startServer();
    child = server.child;
    const exited = waitForExit(child);
    const registered = runTool(script, root, [
      'register-port',
      String(server.port),
      'api e2e',
    ]);
    assert.equal(registered.status, 0, registered.stderr);
    assert.match(registered.stdout, /registrado: processo pid=/);

    const cleaned = runTool(script, root, ['cleanup']);
    assert.equal(cleaned.status, 0, cleaned.stderr);
    assert.match(cleaned.stdout, /limpo: processo pid=/);
    await exited;

    const rebind = spawnSync(
      process.execPath,
      [
        '-e',
        `const net=require('net');const s=net.createServer();s.on('error',()=>process.exit(1));s.listen(${server.port},'127.0.0.1',()=>{s.close();process.exit(0)});`,
      ],
      { encoding: 'utf8', timeout: 3000 },
    );
    assert.equal(rebind.status, 0, rebind.stderr);
    assert.equal(fs.existsSync(manifest), false);
  } finally {
    if (child?.pid && isAlive(child.pid)) {
      child.kill('SIGKILL');
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('cleanup ignora processo não registrado e PID com identidade divergente', async () => {
  const { root, script, manifest } = makeProject();
  let child: ChildProcess | undefined;
  try {
    child = startSleeper();
    const pid = child.pid;
    assert.ok(pid);
    const exited = waitForExit(child);

    const noManifest = runTool(script, root, ['cleanup']);
    assert.equal(noManifest.status, 0, noManifest.stderr);
    assert.equal(isAlive(pid), true);

    fs.mkdirSync(path.dirname(manifest), { recursive: true });
    fs.writeFileSync(
      manifest,
      `process\t${pid}\tidentidade-antiga\t3000\tprocesso pré-existente\n`,
    );
    const cleaned = runTool(script, root, ['cleanup']);
    assert.equal(cleaned.status, 0, cleaned.stderr);
    assert.match(cleaned.stdout, /pid=\d+ foi reutilizado/);
    assert.equal(isAlive(pid), true);
    assert.equal(fs.existsSync(manifest), false);

    assert.equal(isAlive(pid), true);
    child.kill('SIGKILL');
    await exited;
  } finally {
    if (child?.pid && isAlive(child.pid)) {
      child.kill('SIGKILL');
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('register recusa caminho protegido', () => {
  const { root, script, manifest } = makeProject();
  try {
    const result = runTool(script, root, ['register-file', '/', 'raiz']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /caminho recusado/);
    assert.equal(fs.existsSync(manifest), false);

    const project = runTool(script, root, ['register-dir', root, 'projeto']);
    assert.notEqual(project.status, 0);
    assert.match(project.stderr, /caminho recusado/);
    assert.equal(fs.existsSync(manifest), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
