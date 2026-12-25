import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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

function makeProjectWithFinishScript(): {
  root: string;
  finishScript: string;
  logFile: string;
  fakeBota: string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-finish-'));
  const finishScript = copyScript(
    'finish-check.sh',
    path.join(root, '.bota', 'kit', 'scripts'),
  );
  const logFile = path.join(root, 'bota-calls.log');
  const fakeBota = path.join(root, 'fake-bota');
  fs.writeFileSync(
    fakeBota,
    `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(logFile)}\nexit "\${FAKE_BOTA_EXIT:-0}"\n`,
  );
  fs.chmodSync(fakeBota, 0o755);
  return { root, finishScript, logFile, fakeBota };
}

test('check-commit-msg aceita Conventional Commits e recusa co-autoria', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-commit-msg-'));
  try {
    const script = copyScript('check-commit-msg.sh', dir);
    const msg = path.join(dir, 'COMMIT_EDITMSG');
    const run = (content: string) => {
      fs.writeFileSync(msg, content);
      return spawnSync('sh', [script, msg], { encoding: 'utf8' });
    };

    assert.equal(run('feat(api): adiciona endpoint de agenda\n').status, 0);
    assert.equal(run('fix: corrige validação\n\nCorpo do commit.\n').status, 0);
    assert.equal(run('Merge branch "main"\n').status, 0);

    const invalid = run('ajustes gerais\n');
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /Conventional Commits/);

    const coAuthored = run(
      'feat(api): adiciona endpoint\n\nCo-Authored-By: Alguém <a@example.com>\n',
    );
    assert.notEqual(coAuthored.status, 0);
    assert.match(coAuthored.stderr, /Co-Authored-By/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('finish-check bloqueia imediatamente quando o doctor falha', () => {
  const { root, finishScript, fakeBota } = makeProjectWithFinishScript();
  try {
    const marker = path.join(root, 'local-ran.txt');
    const localHook = path.join(root, '.bota', 'finish-check.local.sh');
    fs.writeFileSync(localHook, `#!/bin/sh\ntouch ${JSON.stringify(marker)}\n`);
    fs.chmodSync(localHook, 0o755);

    const result = spawnSync('sh', [finishScript], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, BOTA_BIN: fakeBota, FAKE_BOTA_EXIT: '1' },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /BLOQUEADO/);
    assert.equal(fs.existsSync(marker), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finish-check executa doctor e checks locais quando tudo passa', () => {
  const { root, finishScript, fakeBota, logFile } = makeProjectWithFinishScript();
  try {
    const marker = path.join(root, 'local-ran.txt');
    const localHook = path.join(root, '.bota', 'finish-check.local.sh');
    fs.writeFileSync(
      localHook,
      `#!/bin/sh\nprintf 'local\\n' >> ${JSON.stringify(logFile)}\ntouch ${JSON.stringify(marker)}\n`,
    );
    fs.chmodSync(localHook, 0o755);

    const result = spawnSync('sh', [finishScript], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, BOTA_BIN: fakeBota },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(fs.existsSync(marker), true);
    const calls = fs.readFileSync(logFile, 'utf8');
    assert.match(calls, /^doctor /m);
    assert.match(calls, /^local$/m);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finish-check bloqueia quando um check de projeto falha', () => {
  const { root, finishScript, fakeBota } = makeProjectWithFinishScript();
  try {
    const localHook = path.join(root, '.bota', 'finish-check.local.sh');
    fs.writeFileSync(localHook, '#!/bin/sh\nexit 42\n');
    fs.chmodSync(localHook, 0o755);

    const result = spawnSync('sh', [finishScript], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, BOTA_BIN: fakeBota },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /BLOQUEADO/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finish-check limpa recursos registrados mesmo após falha e avisa', () => {
  const { root, finishScript, fakeBota } = makeProjectWithFinishScript();
  try {
    const resourcesScript = copyScript(
      'test-resources.sh',
      path.join(root, '.bota', 'kit', 'scripts'),
    );
    const leftover = path.join(root, 'leftover.tmp');
    fs.writeFileSync(leftover, 'temporário');
    const register = spawnSync(
      'sh',
      [resourcesScript, 'register-file', leftover, 'fixture'],
      { cwd: root, encoding: 'utf8' },
    );
    assert.equal(register.status, 0, register.stderr);

    const localHook = path.join(root, '.bota', 'finish-check.local.sh');
    fs.writeFileSync(localHook, '#!/bin/sh\nexit 42\n');
    fs.chmodSync(localHook, 0o755);

    const result = spawnSync('sh', [finishScript], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, BOTA_BIN: fakeBota },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /BLOQUEADO/);
    assert.match(result.stdout, /limpeza de recursos de teste/);
    assert.match(result.stdout, /limpo: file /);
    assert.equal(fs.existsSync(leftover), false);
    assert.equal(
      fs.existsSync(path.join(root, '.bota', 'tmp', 'test-resources.tsv')),
      false,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
