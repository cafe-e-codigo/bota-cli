import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { validateDocumentation } from './doctor.js';
import { ensureDocsIndexes } from './extras.js';

export interface DocsSyncResult {
  ok: boolean;
  projectDir: string;
  synced: string[];
  errors: string[];
  warnings: string[];
}

export interface ReportOptions {
  slug: string;
  base?: string;
  force?: boolean;
  now?: Date;
}

export interface ReportResult {
  path: string;
  relativePath: string;
  commits: string;
  changedFiles: string[];
  testCount: string;
  matrixRows: Array<{ id: string; tests: string[] }>;
}

function readProjectType(root: string): string | null {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(root, '.bota', 'project.json'), 'utf8'),
    ) as { project?: { projectType?: unknown } };
    return typeof raw.project?.projectType === 'string'
      ? raw.project.projectType
      : null;
  } catch {
    return null;
  }
}

export function docsSync(projectDir: string): DocsSyncResult {
  const root = path.resolve(projectDir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return {
      ok: false,
      projectDir: root,
      synced: [],
      errors: ['Diretório do projeto não encontrado'],
      warnings: [],
    };
  }
  const projectType = readProjectType(root);
  if (projectType === null) {
    return {
      ok: false,
      projectDir: root,
      synced: [],
      errors: ['.bota/project.json ausente ou inválido'],
      warnings: [],
    };
  }
  const synced = projectType === 'docs' ? [] : ensureDocsIndexes(root);
  const validation = validateDocumentation(root, projectType !== 'docs');
  return {
    ok: validation.errors.length === 0,
    projectDir: root,
    synced,
    errors: [...new Set(validation.errors)],
    warnings: [...new Set(validation.warnings)],
  };
}

function gitOutput(
  root: string,
  args: string[],
): { ok: boolean; output: string } {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return {
    ok: result.status === 0,
    output: (result.stdout ?? '').trim(),
  };
}

function worktreeFiles(root: string): string[] {
  const diff = gitOutput(root, ['diff', '--name-only', 'HEAD']);
  const untracked = gitOutput(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
  ]);
  return [
    ...new Set([
      ...diff.output.split('\n').filter(Boolean),
      ...untracked.output.split('\n').filter(Boolean),
    ]),
  ].sort();
}

function changedFiles(root: string, base?: string): string[] {
  if (base) {
    const diff = gitOutput(root, ['diff', '--name-only', `${base}...HEAD`]);
    if (!diff.ok) {
      throw new Error(`Base Git inválida para relatório: ${base}`);
    }
    return [
      ...new Set([
        ...diff.output.split('\n').filter(Boolean),
        ...worktreeFiles(root),
      ]),
    ].sort();
  }
  return worktreeFiles(root);
}

function testFiles(root: string): string[] {
  const tracked = gitOutput(root, ['ls-files', '--', '*.test.*']);
  const untracked = gitOutput(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '--',
    '*.test.*',
  ]);
  return [
    ...new Set([
      ...tracked.output.split('\n').filter(Boolean),
      ...untracked.output.split('\n').filter(Boolean),
    ]),
  ].sort();
}

function testCount(root: string): string {
  let count = 0;
  for (const relative of testFiles(root)) {
    let content = '';
    try {
      content = fs.readFileSync(path.join(root, relative), 'utf8');
    } catch {
      continue;
    }
    for (const line of content.split(/\r?\n/)) {
      if (/^\s*(test|it)\s*\(/.test(line)) count += 1;
    }
  }
  return String(count);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function specIds(root: string, dirRelative: string): string[] {
  const dir = path.join(root, dirRelative);
  if (!fs.existsSync(dir)) return [];
  const ids = new Set<string>();
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.md') || name.toLowerCase() === 'readme.md') continue;
    const content = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const match of content.matchAll(/\b(?:RF|CA)-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\b/g)) {
      ids.add(match[0]);
    }
  }
  return [...ids].sort((a, b) => {
    const aNum = Number(a.split('-')[1] ?? Number.MAX_SAFE_INTEGER);
    const bNum = Number(b.split('-')[1] ?? Number.MAX_SAFE_INTEGER);
    if (a.startsWith(b.slice(0, 2)) && aNum !== bNum) return aNum - bNum;
    return a.localeCompare(b);
  });
}

function matrixRows(root: string): Array<{ id: string; tests: string[] }> {
  const contents = testFiles(root).map((relative) => {
    try {
      return {
        relative,
        content: fs.readFileSync(path.join(root, relative), 'utf8'),
      };
    } catch {
      return null;
    }
  });
  return specIds(root, path.join('docs', 'specs')).map((id) => {
    const pattern = new RegExp(
      `(^|[^A-Za-z0-9-])${escapeRegExp(id)}([^A-Za-z0-9-]|$)`,
    );
    return {
      id,
      tests: contents
        .filter((entry): entry is { relative: string; content: string } =>
          entry !== null && pattern.test(entry.content),
        )
        .map((entry) => entry.relative),
    };
  });
}

export function generateReport(
  projectDir: string,
  options: ReportOptions,
): ReportResult {
  const root = path.resolve(projectDir);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(options.slug)) {
    throw new Error(
      'Slug de relatório inválido: use letras minúsculas, números e hífen',
    );
  }
  const commitsResult = gitOutput(root, ['rev-list', '--count', 'HEAD']);
  if (!commitsResult.ok) {
    throw new Error('Relatório exige um repositório Git com histórico');
  }
  const commits = commitsResult.output;
  const files = changedFiles(root, options.base);
  const tests = testCount(root);
  const matrix = matrixRows(root);
  const now = options.now ?? new Date();
  const date = now.toISOString().slice(0, 10);
  const relativePath = path.join(
    'docs',
    'temp',
    'reports',
    `${date}-${options.slug}.md`,
  );
  const target = path.join(root, relativePath);
  if (fs.existsSync(target) && !options.force) {
    throw new Error(`Relatório já existe: ${relativePath} (use --force para sobrescrever)`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const rows =
    matrix.length > 0
      ? matrix
          .map(
            (row) =>
              `| ${row.id} | ${row.tests.length > 0 ? row.tests.map((file) => `\`${file}\``).join(', ') : 'pendente de evidência em testes'} |`,
          )
          .join('\n')
      : '| nenhum RF/CA encontrado em docs/specs | — |';
  const content = `# Relatório de fatia — ${options.slug}

- Data: ${date}
- Status: Draft (decisão e achados exigem revisão humana)

## Contagens verificadas

- Commits no histórico: ${commits} — comando: \`git rev-list --count HEAD\`
- Arquivos alterados na fatia: ${files.length} — comando: \`${
    options.base
      ? `git diff --name-only ${options.base}...HEAD + git diff --name-only HEAD + git ls-files --others --exclude-standard`
      : 'git diff --name-only HEAD + git ls-files --others --exclude-standard'
  }\`
- Testes declarados em arquivos \`*.test.*\`: ${tests} — comando: \`git ls-files -- '*.test.*' + git ls-files --others --exclude-standard -- '*.test.*' (contagem por linhas test(/it( em Node)\`

## Arquivos alterados

${files.length > 0 ? files.map((file) => `- \`${file}\``).join('\n') : '- nenhum'}

## Evidências e comandos

- Preencher com comandos executados, códigos de saída e resultados relevantes.
- Achados, riscos e decisões pendentes exigem julgamento humano.

## Matriz RF/CA → testes (rascunho)

| Requisito/Critério | Evidências em testes |
| --- | --- |
${rows}
`;
  fs.writeFileSync(target, content, 'utf8');
  return {
    path: target,
    relativePath,
    commits,
    changedFiles: files,
    testCount: tests,
    matrixRows: matrix,
  };
}
