import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { docsSync, generateReport } from '../src/docs.js';
import { validateWebAccessibility } from '../src/doctor.js';

function tempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeDocs(root: string): void {
  fs.mkdirSync(path.join(root, '.bota'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.bota', 'project.json'),
    JSON.stringify({ project: { projectType: 'api' } }),
  );
  fs.mkdirSync(path.join(root, 'docs', 'adr'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'specs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'architecture'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'architecture', 'README.md'), '# Arquitetura\n');
  fs.writeFileSync(
    path.join(root, 'docs', 'adr', '0001-architecture.md'),
    `# ADR 0001 — Arquitetura inicial

- Status: Accepted

## Contexto e problema
Contexto.

## Decisão
Decisão.

## Alternativas consideradas
Alternativas.

## Consequências
Consequências.
`,
  );
  fs.writeFileSync(
    path.join(root, 'docs', 'specs', '0001-fatia.md'),
    `# Spec 0001 — Fatia

- Status: Accepted

## Objetivo
Objetivo.

## Requisitos
- RF-1: primeiro requisito.
- RF-2: segundo requisito.

## Critérios de aceite
- CA-1: primeiro critério.
`,
  );
}

test('docs sync sincroniza índices e falha com link ou status inválido', () => {
  const root = tempDir('bota-docs-sync-');
  try {
    writeDocs(root);
    const synced = docsSync(root);
    assert.equal(synced.ok, true, JSON.stringify(synced));
    assert.ok(synced.synced.includes('docs/adr/README.md'));
    assert.ok(synced.synced.includes('docs/specs/README.md'));
    const adrIndex = fs.readFileSync(path.join(root, 'docs', 'adr', 'README.md'), 'utf8');
    assert.match(adrIndex, /0001-architecture\.md/);
    const specIndex = fs.readFileSync(path.join(root, 'docs', 'specs', 'README.md'), 'utf8');
    assert.match(specIndex, /0001-fatia\.md/);

    fs.writeFileSync(
      path.join(root, 'docs', 'adr', '0002-quebrada.md'),
      `# ADR 0002 — Quebrada

- Status: Inventado

## Contexto e problema
x

## Decisão
x

## Alternativas consideradas
x

## Consequências
x
`,
    );
    const broken = docsSync(root);
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((error) => error.includes('Status inválido')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('docs sync não cria índices de ADR/Spec em projeto docs', () => {
  const root = tempDir('bota-docs-type-');
  try {
    fs.mkdirSync(path.join(root, '.bota'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.bota', 'project.json'),
      JSON.stringify({ project: { projectType: 'docs' } }),
    );
    const result = docsSync(root);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.synced, []);
    assert.equal(fs.existsSync(path.join(root, 'docs', 'adr')), false);
    assert.equal(fs.existsSync(path.join(root, 'docs', 'specs')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('report gera contagens conferidas e matriz RF/CA a partir da Spec e testes', () => {
  const root = tempDir('bota-report-');
  try {
    writeDocs(root);
    fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'tests', 'fatia.test.ts'),
      `test('RF-1 funciona', () => {});
test('CA-1 validado', () => {});
`,
    );
    assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root }).status, 0);
    assert.equal(spawnSync('git', ['add', '-A'], { cwd: root }).status, 0);
    assert.equal(
      spawnSync(
        'git',
        ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.com', 'commit', '--quiet', '--no-verify', '-m', 'chore: init'],
        { cwd: root },
      ).status,
      0,
    );
    fs.writeFileSync(path.join(root, 'novo.txt'), 'alteração\n');
    fs.writeFileSync(
      path.join(root, 'tests', 'extra.test.ts'),
      "test('RF-10 caso dez', () => {});\n",
    );

    const result = generateReport(root, {
      slug: 'fatia-1',
      now: new Date('2026-12-29T12:00:00Z'),
    });
    assert.equal(result.relativePath, path.join('docs', 'temp', 'reports', '2026-12-29-fatia-1.md'));
    const report = fs.readFileSync(result.path, 'utf8');
    assert.match(report, /Commits no histórico: 1/);
    assert.match(report, /Arquivos alterados na fatia: 2/);
    assert.match(report, /novo\.txt/);
    assert.match(report, /tests\/extra\.test\.ts/);
    assert.match(report, /Testes declarados em arquivos `\*\.test\.\*`: 3/);
    assert.match(report, /\| RF-1 \| `tests\/fatia\.test\.ts` \|/);
    assert.doesNotMatch(report, /\| RF-1 \|[^\n]*extra\.test\.ts/);
    assert.match(report, /\| CA-1 \| `tests\/fatia\.test\.ts` \|/);
    assert.match(report, /Status: Draft/);
    assert.throws(
      () => generateReport(root, { slug: 'fatia-1', now: new Date('2026-12-29T12:00:00Z') }),
      /já existe/,
    );

    const withBase = generateReport(root, {
      slug: 'fatia-base',
      base: 'HEAD',
      now: new Date('2026-12-29T12:00:00Z'),
    });
    const baseReport = fs.readFileSync(withBase.path, 'utf8');
    assert.match(baseReport, /testes\/extra|extra\.test\.ts/);
    assert.match(baseReport, /novo\.txt/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('validateWebAccessibility aponta diálogo, aria e alvos mínimos', () => {
  const root = tempDir('bota-a11y-');
  try {
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'src', 'Dialog.tsx'),
      'export function Dialog(){ return <div role="dialog">conteudo</div>; }\n',
    );
    fs.writeFileSync(
      path.join(root, 'src', 'Form.tsx'),
      'export function Form(){ return <form><input error={true} aria-invalid="true" /></form>; }\n',
    );
    fs.writeFileSync(
      path.join(root, 'src', 'styles.css'),
      'button { min-height: 16px; }\n',
    );
    const warnings = validateWebAccessibility(root, 'web');
    assert.ok(warnings.some((warning) => warning.includes('diálogo')));
    assert.ok(warnings.some((warning) => warning.includes('aria-describedby')));
    assert.ok(warnings.some((warning) => warning.includes('alvo de toque')));
    assert.deepEqual(validateWebAccessibility(root, 'api'), []);

    const nuxt = tempDir('bota-a11y-nuxt-');
    try {
      fs.writeFileSync(
        path.join(nuxt, 'app.vue'),
        '<template><div role="dialog">sem fechamento</div></template>\n',
      );
      const nuxtWarnings = validateWebAccessibility(nuxt, 'web');
      assert.ok(nuxtWarnings.some((warning) => warning.includes('diálogo')));
    } finally {
      fs.rmSync(nuxt, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
