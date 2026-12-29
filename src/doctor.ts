import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderAgentsMd } from './agents.js';
import { getHarness, renderHarnesses } from './harnesses.js';
import { matchesPattern } from './installer.js';
import { ensureDocsIndexes } from './extras.js';
import { formatKitDrift, kitDrift } from './kit.js';
import { isSafeSegment, resolveInside } from './paths.js';
import { upgradeProject } from './project-ops.js';
import type {
  ArchitectureId,
  DatabaseId,
  ProjectTypeId,
  SelectedComponents,
  StylingId,
  UiLibraryId,
} from './types.js';
import { PNPM_VERSION } from './version.js';

interface ProjectManifest {
  bota?: { version?: string };
  project?: {
    name?: string;
    description?: string;
    projectType?: string;
    styling?: string | null;
    uiLibrary?: string;
    language?: string;
    stackKey?: string;
    stack?: string;
    database?: string;
    architecture?: string;
    internalLanguage?: string;
    externalLanguage?: string;
    referenceSystem?: string;
    parityDocument?: string;
    extras?: string[];
    harnesses?: string[];
    monorepo?: {
      apps?: Array<{ id: string; path: string; stackKey: string }>;
    };
  };
  components?: SelectedComponents;
  recipe?: { verify?: string[] };
}

interface HarnessManifestEntry {
  id: string;
  fallback?: boolean;
  status?: string;
  outputs?: string[];
}

interface HarnessManifest {
  harnesses?: HarnessManifestEntry[];
}

export interface DoctorResult {
  ok: boolean;
  projectDir: string;
  errors: string[];
  warnings: string[];
  fixed: string[];
  harnesses: string[];
}

export interface DoctorOptions {
  fix?: boolean;
  adopt?: boolean;
}

function untrackedBotaArtifacts(
  root: string,
  harnessIds: string[],
  components: SelectedComponents,
  extras: string[],
): string[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8' },
  );
  if (listed.status !== 0) return [];
  let commandFiles: string[] = [];
  try {
    commandFiles = fs
      .readdirSync(path.join(root, '.bota', 'kit', 'commands'))
      .filter((entry) => fs.statSync(path.join(root, '.bota', 'kit', 'commands', entry)).isFile());
  } catch {
    commandFiles = [];
  }
  const allowedPrefixes = new Set<string>(['.bota/kit/']);
  const allowedExact = new Set<string>([
    '.gitignore',
    'AGENTS.md',
    '.bota/project.json',
    '.bota/harnesses.json',
  ]);
  if (harnessIds.includes('opencode')) {
    for (const skill of components.skills) {
      allowedPrefixes.add(`.opencode/skills/${skill}/`);
      allowedExact.add(`.opencode/skills/${skill}`);
    }
    for (const agent of components.agents) {
      allowedExact.add(`.opencode/agents/${agent}.md`);
    }
    for (const command of commandFiles) {
      allowedExact.add(`.opencode/commands/${command}`);
    }
  }
  if (harnessIds.includes('claude-code')) {
    allowedExact.add('CLAUDE.md');
    for (const skill of components.skills) {
      allowedPrefixes.add(`.claude/skills/${skill}/`);
      allowedExact.add(`.claude/skills/${skill}`);
    }
    for (const agent of components.agents) {
      allowedExact.add(`.claude/agents/${agent}.md`);
    }
    for (const command of commandFiles) {
      allowedExact.add(`.claude/commands/${command}`);
    }
  }
  if (harnessIds.includes('antigravity')) {
    allowedExact.add('.agents/rules/bota-core.md');
    for (const agent of components.agents) {
      allowedExact.add(`.agents/agents/${agent}.md`);
    }
  }
  if (
    harnessIds.some((id) => ['antigravity', 'codex', 'commandcode', 'deepcode'].includes(id))
  ) {
    for (const skill of components.skills) {
      allowedPrefixes.add(`.agents/skills/${skill}/`);
      allowedExact.add(`.agents/skills/${skill}`);
    }
  }
  if (extras.includes('ci')) {
    allowedExact.add('.github/workflows/ci.yml');
  }
  const isBotaArtifact = (file: string): boolean => {
    if (file.startsWith('.bota/tmp/') || file === '.bota/finish-check.local.sh') {
      return false;
    }
    if (allowedExact.has(file)) return true;
    return [...allowedPrefixes].some((prefix) => file.startsWith(prefix));
  };
  return (listed.stdout ?? '')
    .split('\0')
    .filter(Boolean)
    .filter(isBotaArtifact)
    .sort();
}

function readJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function walkSymlinks(rootDir: string, startRelative: string, broken: string[]): void {
  const start = path.join(rootDir, startRelative);
  if (!fs.existsSync(start)) return;
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) {
      if (!fs.existsSync(current)) {
        broken.push(path.relative(rootDir, current));
      }
      continue;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current)) {
        stack.push(path.join(current, entry));
      }
    }
  }
}

function collectMarkdownFiles(root: string, relativeDir: string): string[] {
  const start = path.join(root, relativeDir);
  if (!fs.existsSync(start)) return [];
  const files: string[] = [];
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      let entries: string[] = [];
      try {
        entries = fs.readdirSync(current);
      } catch {
        continue;
      }
      for (const entry of entries) {
        stack.push(path.join(current, entry));
      }
    } else if (stat.isFile() && current.endsWith('.md')) {
      files.push(current);
    }
  }
  return files.sort();
}

function expectedHarnessChecks(
  harnessId: string,
  projectDir: string,
  components: SelectedComponents,
): string[] {
  const checks: string[] = [];
  if (harnessId === 'opencode') {
    checks.push('.opencode/skills', '.opencode/agents', '.opencode/commands');
    for (const skill of components.skills) {
      checks.push(`.opencode/skills/${skill}`);
    }
    for (const agent of components.agents) {
      checks.push(`.opencode/agents/${agent}.md`);
    }
  } else if (harnessId === 'claude-code') {
    checks.push('CLAUDE.md', '.claude/skills', '.claude/agents', '.claude/commands');
    for (const skill of components.skills) {
      checks.push(`.claude/skills/${skill}`);
    }
    for (const agent of components.agents) {
      checks.push(`.claude/agents/${agent}.md`);
    }
  } else if (harnessId === 'antigravity') {
    checks.push('.agents/rules/bota-core.md', '.agents/skills', '.agents/agents');
    for (const skill of components.skills) {
      checks.push(`.agents/skills/${skill}`);
    }
    for (const agent of components.agents) {
      checks.push(`.agents/agents/${agent}.md`);
    }
  } else if (['codex', 'commandcode', 'deepcode'].includes(harnessId)) {
    checks.push('.agents/skills');
    for (const skill of components.skills) {
      checks.push(`.agents/skills/${skill}`);
    }
  }
  return checks.filter((item) => !item.startsWith('/') && !fs.existsSync(path.join(projectDir, item)));
}

function packageJsonPaths(projectDir: string, manifest: ProjectManifest): string[] {
  const paths: string[] = [];
  if (fs.existsSync(path.join(projectDir, 'package.json'))) {
    paths.push('package.json');
  }
  const monorepo = manifest.project?.monorepo;
  if (monorepo?.apps) {
    for (const app of monorepo.apps) {
      if (app.path !== 'apps/api' && app.path !== 'apps/web') continue;
      const pkgPath = `${app.path}/package.json`;
      if (fs.existsSync(path.join(projectDir, pkgPath))) paths.push(pkgPath);
    }
  }
  return paths;
}

function fixPackageManager(projectDir: string, paths: string[], fixed: string[]): void {
  for (const relative of paths) {
    let full: string;
    try {
      full = resolveInside(projectDir, relative);
    } catch {
      continue;
    }
    try {
      const pkg = JSON.parse(fs.readFileSync(full, 'utf8')) as {
        packageManager?: string;
      };
      if (pkg.packageManager === `pnpm@${PNPM_VERSION}`) continue;
      pkg.packageManager = `pnpm@${PNPM_VERSION}`;
      fs.writeFileSync(full, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      fixed.push(`packageManager atualizado em ${relative}`);
    } catch {
      // package.json inválido é reportado pela verificação
    }
  }
}

const DOC_FILE_PATTERN = /^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

function parseIndexLinks(
  filePath: string,
  content: string,
): Array<{ raw: string; target: string }> {
  const links: Array<{ raw: string; target: string }> = [];
  const pattern =
    /\[(?:\\.|[^\]\\])*\]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
  for (const match of content.matchAll(pattern)) {
    const raw = (match[1] ?? match[2] ?? '').trim();
    if (!raw) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('#') || raw.startsWith('//')) {
      continue;
    }
    const withoutSuffix = raw.split('#')[0]?.split('?')[0] ?? '';
    if (!withoutSuffix) continue;
    let decoded = withoutSuffix;
    try {
      decoded = decodeURIComponent(withoutSuffix);
    } catch {
      // mantém o texto original para reportar link inválido
    }
    if (path.isAbsolute(decoded)) {
      links.push({ raw, target: path.resolve(decoded) });
      continue;
    }
    links.push({
      raw,
      target: path.resolve(path.dirname(filePath), decoded),
    });
  }
  return links;
}

function isRegularFileInside(root: string, target: string): boolean {
  try {
    if (!fs.lstatSync(target).isFile()) return false;
    const rootReal = fs.realpathSync(root);
    const targetReal = fs.realpathSync(target);
    return targetReal.startsWith(`${rootReal}${path.sep}`);
  } catch {
    return false;
  }
}

function safeExistingDocDir(root: string, relative: string): string | null {
  const segments = relative.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === '..' || segment === '.')) {
    return null;
  }
  try {
    const rootReal = fs.realpathSync(root);
    let current = rootReal;
    for (const segment of segments) {
      current = path.join(current, segment);
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return null;
    }
    const real = fs.realpathSync(current);
    if (!real.startsWith(`${rootReal}${path.sep}`)) return null;
    return current;
  } catch {
    return null;
  }
}

function safeExistingDocFile(root: string, relative: string): string | null {
  const segments = relative.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === '..' || segment === '.')) {
    return null;
  }
  try {
    const rootReal = fs.realpathSync(root);
    let current = rootReal;
    for (let index = 0; index < segments.length; index += 1) {
      current = path.join(current, segments[index]!);
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) return null;
      if (index < segments.length - 1 ? !stat.isDirectory() : !stat.isFile()) return null;
    }
    const real = fs.realpathSync(current);
    if (!real.startsWith(`${rootReal}${path.sep}`)) return null;
    return current;
  } catch {
    return null;
  }
}

function validateDocsIndex(
  root: string,
  relative: string,
  dirRelative: string,
  errors: string[],
  warnings: string[],
): void {
  const filePath = path.join(root, relative);
  if (!fs.existsSync(filePath)) return;
  const safeFile = safeExistingDocFile(root, relative);
  if (!safeFile) {
    errors.push(`${relative} não é arquivo regular (symlink ou diretório)`);
    return;
  }
  let content: string;
  try {
    content = fs.readFileSync(safeFile, 'utf8');
  } catch {
    errors.push(`${relative} não pôde ser lido`);
    return;
  }
  if (!content.includes('<!-- bota:docs-index:start -->')) {
    warnings.push(
      `${relative} sem bloco gerenciado do BOTA; bota doctor --fix adicionará o índice gerenciado`,
    );
  }
  const links = parseIndexLinks(safeFile, content);
  const indexedTargets = new Set<string>();
  for (const link of links) {
    if (
      !link.target.startsWith(`${path.resolve(root)}${path.sep}`) ||
      !isRegularFileInside(root, link.target)
    ) {
      errors.push(`${relative} contém link quebrado: ${link.raw}`);
      continue;
    }
    indexedTargets.add(path.resolve(link.target));
  }
  if (!fs.existsSync(path.join(root, dirRelative))) return;
  const dir = safeExistingDocDir(root, dirRelative);
  if (!dir) return;
  let names: string[];
  try {
    names = fs.readdirSync(dir).sort();
  } catch {
    errors.push(`${dirRelative} não pôde ser listado`);
    return;
  }
  for (const name of names) {
    if (!name.endsWith('.md') || name.toLowerCase() === 'readme.md') continue;
    const full = path.resolve(dir, name);
    if (isRegularFileInside(root, full) && !indexedTargets.has(full)) {
      errors.push(`${relative} não indexa ${name}`);
    }
  }
}

function docStatus(content: string): string | null {
  const match = content.match(
    /^\s*[-*]?\s*\*{0,2}Status\*{0,2}\s*:\s*\*{0,2}([^*\r\n]+?)\*{0,2}\s*$/im,
  );
  return match ? (match[1] ?? '').trim() : null;
}

function validateDocFiles(
  root: string,
  dirRelative: string,
  kind: 'adr' | 'spec',
  errors: string[],
): void {
  const dir = path.join(root, dirRelative);
  if (!fs.existsSync(dir)) return;
  const safeDir = safeExistingDocDir(root, dirRelative);
  if (!safeDir) {
    errors.push(`${dirRelative} não é diretório regular (symlink ou arquivo)`);
    return;
  }
  let names: string[];
  try {
    names = fs.readdirSync(safeDir).sort();
  } catch {
    errors.push(`${dirRelative} não pôde ser listado`);
    return;
  }
  const allowedStatuses =
    kind === 'adr'
      ? ['proposed', 'accepted', 'superseded', 'deprecated', 'rejected']
      : ['proposed', 'accepted', 'superseded', 'deprecated'];
  for (const name of names) {
    if (!name.endsWith('.md') || name.toLowerCase() === 'readme.md') continue;
    const relative = `${dirRelative}/${name}`;
    if (name.includes('/') || name.includes('\\')) continue;
    const full = safeExistingDocFile(root, relative);
    if (!full) {
      errors.push(`${relative} não é arquivo regular (symlink ou diretório)`);
      continue;
    }
    if (!DOC_FILE_PATTERN.test(name)) {
      errors.push(`${relative} fora do padrão NNNN-slug.md`);
      continue;
    }
    let content: string;
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      errors.push(`${relative} não pôde ser lido`);
      continue;
    }
    if (!/^# /m.test(content)) {
      errors.push(`${relative} sem título (#)`);
    }
    const status = docStatus(content);
    if (status === null) {
      errors.push(`${relative} sem campo Status`);
    } else if (!allowedStatuses.includes(status.toLowerCase())) {
      errors.push(`${relative} com Status inválido: ${status}`);
    }
    if (!/^## /m.test(content)) {
      errors.push(`${relative} sem seções (##)`);
    }
    if (kind === 'adr') {
      for (const section of [
        'Contexto e problema',
        'Decisão',
        'Alternativas consideradas',
        'Consequências',
      ]) {
        const sectionPattern = new RegExp(
          `^##\\s+${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
          'im',
        );
        if (!sectionPattern.test(content)) {
          errors.push(`${relative} sem seção obrigatória: ## ${section}`);
        }
      }
    } else {
      for (const section of ['Objetivo', 'Requisitos', 'Critérios de aceite']) {
        const sectionPattern = new RegExp(
          `^##\\s+${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
          'im',
        );
        if (!sectionPattern.test(content)) {
          errors.push(`${relative} sem seção obrigatória: ## ${section}`);
        }
      }
      if (!/^\s*[-*]\s+\*{0,2}RF-\d+\*{0,2}\s*:/m.test(content)) {
        errors.push(`${relative} sem requisitos (RF-*)`);
      }
      if (!/^\s*[-*]\s+\*{0,2}CA-\d+\*{0,2}\s*:/m.test(content)) {
        errors.push(`${relative} sem critérios de aceite (CA-*)`);
      }
    }
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function validateWebAccessibility(
  root: string,
  projectType?: string,
): string[] {
  if (projectType !== 'web' && projectType !== 'monorepo') return [];
  const start = projectType === 'monorepo' ? path.join(root, 'apps', 'web') : root;
  if (!fs.existsSync(start)) return [];
  const excluded = new Set([
    'node_modules',
    '.git',
    '.bota',
    'dist',
    'build',
    '.output',
    '.nuxt',
    '.next',
    'coverage',
    'docs',
    'tests',
    '.github',
  ]);
  const files: string[] = [];
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      let entries: string[] = [];
      try {
        entries = fs.readdirSync(current);
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (excluded.has(entry)) continue;
        stack.push(path.join(current, entry));
      }
    } else if (stat.isFile()) {
      files.push(current);
    }
  }
  const warnings: string[] = [];
  for (const file of files.sort()) {
    const relative = path.relative(root, file);
    if (/\.css$/i.test(file)) {
      let content = '';
      try {
        content = fs.readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      for (const match of content.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = match[1] ?? '';
        const declarations = match[2] ?? '';
        if (!/(^|[\s,>+~])(button|a|\.btn|\.button)\b/i.test(selector)) continue;
        for (const dimension of declarations.matchAll(
          /(?:min-)?(?:width|height)\s*:\s*(\d+(?:\.\d+)?)px/gi,
        )) {
          const value = Number(dimension[1]);
          if (value > 0 && value < 24) {
            warnings.push(
              `Acessibilidade web: alvo de toque menor que 24px em ${relative} (${dimension[0]})`,
            );
          }
        }
      }
      continue;
    }
    if (!/\.(tsx|jsx|vue|html|js|ts)$/i.test(file)) continue;
    let content = '';
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const dialog = /<dialog\b|role\s*=\s*["'](?:alert)?dialog["']/i.test(content);
    if (
      dialog &&
      !/['"]Escape['"]|keydown|keyup|onKeyDown|showModal/i.test(content)
    ) {
      warnings.push(
        `Acessibilidade web: diálogo sem tratamento explícito de Escape/foco em ${relative}`,
      );
    }
    if (/aria-invalid/i.test(content) && !/aria-describedby/i.test(content)) {
      warnings.push(
        `Acessibilidade web: aria-invalid sem aria-describedby em ${relative}`,
      );
    }
    if (
      /<(?:input|select|textarea)\b/i.test(content) &&
      /error|invalid/i.test(content) &&
      !/aria-invalid/i.test(content)
    ) {
      warnings.push(
        `Acessibilidade web: campo com erro sem aria-invalid em ${relative}`,
      );
    }
  }
  return warnings;
}

export function validateDocumentation(
  root: string,
  requireStructure = true,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (requireStructure) {
    if (!fs.existsSync(path.join(root, 'docs', 'architecture', 'README.md'))) {
      errors.push('docs/architecture/README.md ausente');
    }
    if (!fs.existsSync(path.join(root, 'docs', 'adr', '0001-architecture.md'))) {
      errors.push('docs/adr/0001-architecture.md ausente');
    }
    if (!fs.existsSync(path.join(root, 'docs', 'adr', 'README.md'))) {
      errors.push('docs/adr/README.md ausente');
    }
    if (!fs.existsSync(path.join(root, 'docs', 'specs', 'README.md'))) {
      errors.push('docs/specs/README.md ausente');
    }
  }
  validateDocsIndex(root, 'docs/adr/README.md', 'docs/adr', errors, warnings);
  validateDocsIndex(root, 'docs/specs/README.md', 'docs/specs', errors, warnings);
  validateDocFiles(root, 'docs/adr', 'adr', errors);
  validateDocFiles(root, 'docs/specs', 'spec', errors);
  return { errors, warnings };
}

export function doctorProject(
  projectDir: string,
  options: DoctorOptions = {},
): DoctorResult {
  const root = path.resolve(projectDir);
  const errors: string[] = [];
  const warnings: string[] = [];
  const fixed: string[] = [];
  const manifestPath = path.join(root, '.bota', 'project.json');

  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return {
      ok: false,
      projectDir: root,
      errors: ['Diretório do projeto não encontrado'],
      warnings: [],
      fixed: [],
      harnesses: [],
    };
  }

  const manifest = readJson<ProjectManifest>(manifestPath);
  if (!manifest) {
    return {
      ok: false,
      projectDir: root,
      errors: ['.bota/project.json ausente ou inválido'],
      warnings: [],
      fixed: [],
      harnesses: [],
    };
  }

  const project = manifest.project ?? {};
  const rawComponents = manifest.components;
  const sanitizeComponentList = (value: unknown, label: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((item) => isSafeSegment(item))) {
      errors.push(`Manifesto com components.${label} inválido`);
      return [];
    }
    return value as string[];
  };
  const components: SelectedComponents = {
    skills: sanitizeComponentList(rawComponents?.skills, 'skills'),
    stackSkills: sanitizeComponentList(rawComponents?.stackSkills, 'stackSkills'),
    agents: sanitizeComponentList(rawComponents?.agents, 'agents'),
  };
  if (project.monorepo?.apps) {
    for (const app of project.monorepo.apps) {
      if (app.path !== 'apps/api' && app.path !== 'apps/web') {
        errors.push(`Manifesto com caminho de app inválido: ${String(app.path)}`);
      }
    }
  }
  const manifestHarnessIds =
    project.harnesses ??
    (readJson<HarnessManifest>(path.join(root, '.bota', 'harnesses.json'))
      ?.harnesses?.map((entry) => entry.id) ?? []);
  const harnessIds: string[] = [];
  for (const id of Array.isArray(manifestHarnessIds) ? manifestHarnessIds : []) {
    try {
      getHarness(String(id));
      harnessIds.push(String(id));
    } catch {
      errors.push(`Harness desconhecido ou inválido no manifesto: ${String(id)}`);
    }
  }

  if (!fs.existsSync(path.join(root, 'AGENTS.md'))) {
    errors.push('AGENTS.md ausente');
  } else {
    const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
    const unresolved = agents.match(/\{\{[A-Z0-9_]+\}\}/g);
    if (unresolved) {
      errors.push(`AGENTS.md contém placeholders não resolvidos: ${[...new Set(unresolved)].join(', ')}`);
    }
    if (agents.includes('Manifesto do BOTA')) {
      try {
        const expectedAgents = renderAgentsMd({
          name: project.name ?? '',
          description: project.description ?? '',
          stack: project.stack ?? project.stackKey ?? '',
          projectType: project.projectType as ProjectTypeId,
          styling: (project.styling as StylingId | null | undefined) ?? null,
          uiLibrary: (project.uiLibrary as UiLibraryId | undefined) ?? 'none',
          database: (project.database as DatabaseId | undefined) ?? 'none',
          architecture: (project.architecture as ArchitectureId | undefined) ?? 'simple',
          internalLanguage: project.internalLanguage,
          externalLanguage: project.externalLanguage,
          referenceSystem: project.referenceSystem,
          parityDocument: project.parityDocument,
        });
        if (expectedAgents !== agents) {
          errors.push('AGENTS.md desatualizado em relação ao BOTA (rode `bota upgrade`)');
        }
      } catch {
        // tipo ou campo inválido é reportado pelas demais verificações
      }
    }
  }

  const kitDir = path.join(root, '.bota', 'kit');
  if (!fs.existsSync(path.join(kitDir, 'catalog.json'))) {
    errors.push('.bota/kit/catalog.json ausente');
  }
  if (!fs.existsSync(path.join(kitDir, 'skills'))) {
    errors.push('.bota/kit/skills ausente');
  }
  if (fs.existsSync(kitDir)) {
    try {
      const drift = kitDrift(root, components);
      if (drift.length > 0) {
        errors.push(
          `Kit desatualizado em relação ao BOTA: ${formatKitDrift(drift)} (rode \`bota upgrade\`)`,
        );
      }
    } catch (error) {
      errors.push(
        `Falha ao verificar kit: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const harnessManifest = readJson<HarnessManifest>(
    path.join(root, '.bota', 'harnesses.json'),
  );
  if (!harnessManifest) {
    errors.push('.bota/harnesses.json ausente ou inválido');
  } else {
    const entriesById = new Map(
      (harnessManifest.harnesses ?? []).map((entry) => [entry.id, entry]),
    );
    for (const id of harnessIds) {
      const entry = entriesById.get(id);
      if (!entry) {
        errors.push(`Harness ${id} listado no projeto mas ausente em .bota/harnesses.json`);
        continue;
      }
      if (entry.fallback || entry.status === 'fallback') {
        warnings.push(`Harness ${id} está em modo fallback (saídas genéricas em .agents/skills)`);
      }
      for (const output of entry.outputs ?? []) {
        if (!fs.existsSync(path.join(root, output))) {
          errors.push(`Saída do harness ${id} ausente: ${output}`);
        }
      }
      for (const missing of expectedHarnessChecks(id, root, components)) {
        errors.push(`Harness ${id} sem arquivo esperado: ${missing}`);
      }
    }
  }

  for (const dir of ['.opencode', '.claude', '.agents']) {
    const broken: string[] = [];
    walkSymlinks(root, dir, broken);
    for (const link of broken) {
      errors.push(`Symlink quebrado: ${link}`);
    }
  }

  const pkgPaths = packageJsonPaths(root, manifest);
  for (const relative of pkgPaths) {
    const pkg = readJson<{ packageManager?: string }>(path.join(root, relative));
    if (!pkg) continue;
    if (!pkg.packageManager) {
      errors.push(`${relative} sem packageManager`);
    } else if (pkg.packageManager !== `pnpm@${PNPM_VERSION}`) {
      warnings.push(
        `${relative} usa ${pkg.packageManager}, versão atual do BOTA é pnpm@${PNPM_VERSION}`,
      );
    }
  }

  if (fs.existsSync(path.join(root, '.git'))) {
    const hooks = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (
      hooks.status !== 0 ||
      (hooks.stdout ?? '').trim() !== '.bota/kit/hooks'
    ) {
      errors.push(
        'Git hooks do BOTA não ativados (core.hooksPath deve ser .bota/kit/hooks; rode `bota upgrade`)',
      );
    }

  }

  if (project.database && project.database !== 'none') {
    const envTargets =
      project.projectType === 'monorepo' ? ['apps/api/.env.example'] : ['.env.example'];
    for (const envFile of envTargets) {
      if (!fs.existsSync(path.join(root, envFile))) {
        errors.push(`${envFile} ausente para banco ${project.database}`);
      }
    }
  }

  if (project.projectType !== 'docs') {
    const docsValidation = validateDocumentation(root, true);
    errors.push(...docsValidation.errors);
    warnings.push(...docsValidation.warnings);
  }

  warnings.push(...validateWebAccessibility(root, project.projectType));

  const extras = project.extras ?? [];
  if (extras.includes('docker')) {
    const composePath = ['docker-compose.yml', 'compose.yaml']
      .map((name) => path.join(root, name))
      .find((candidate) => fs.existsSync(candidate));
    if (!composePath) {
      errors.push('Extra docker ativo mas nenhum compose encontrado');
    } else if (project.projectType !== 'monorepo') {
      const hasDockerfile = fs.existsSync(path.join(root, 'Dockerfile'));
      if (!hasDockerfile && project.stackKey?.split('::')[1] !== 'laravel') {
        errors.push('Extra docker ativo mas Dockerfile ausente');
      }
    }
  }
  if (extras.includes('ci') && !fs.existsSync(path.join(root, '.github', 'workflows', 'ci.yml'))) {
    errors.push('Extra ci ativo mas .github/workflows/ci.yml ausente');
  }
  if (
    extras.includes('integration-tests') &&
    !fs.existsSync(path.join(root, 'tests', 'integration', 'README.md'))
  ) {
    errors.push('Extra integration-tests ativo mas tests/integration/README.md ausente');
  }

  const devopsExtras = extras.filter((extra) =>
    ['docker', 'ci', 'integration-tests'].includes(extra),
  );
  if (devopsExtras.length > 0 && !components.agents.includes('devops-engineer')) {
    warnings.push(
      `Extras sem papel responsável (${devopsExtras.join(', ')}): instale devops-engineer com \`bota upgrade\``,
    );
  }
  if (
    project.database &&
    project.database !== 'none' &&
    !components.agents.includes('dba-specialist')
  ) {
    warnings.push(
      'Banco configurado sem papel responsável (dba-specialist): rode `bota upgrade`',
    );
  }
  if (extras.includes('ui-ux') && !components.agents.some((agent) => agent === 'ui-designer' || agent === 'ux-designer')) {
    warnings.push('Extra ui-ux sem papel responsável (ui-designer/ux-designer): rode `bota upgrade`');
  }

  const historyFiles = collectMarkdownFiles(root, path.join('docs', 'temp'));
  if (historyFiles.length > 0) {
    const historyText = historyFiles
      .map((file) => {
        try {
          return fs.readFileSync(file, 'utf8');
        } catch {
          return '';
        }
      })
      .join('\n');
    const unreferenced = components.skills.filter((skill) => {
      const pattern = new RegExp(
        `(^|[^a-z0-9-])${escapeRegExp(skill)}([^a-z0-9-]|$)`,
        'i',
      );
      return !pattern.test(historyText);
    });
    if (unreferenced.length > 0) {
      warnings.push(
        `Skills instaladas sem referência em planos/relatórios (docs/temp): ${unreferenced.join(', ')}`,
      );
    }
  }

  for (const pattern of manifest.recipe?.verify ?? []) {
    if (!matchesPattern(root, pattern)) {
      errors.push(`Arquivo de verificação ausente: ${pattern}`);
    }
  }

  if (options.fix) {
    if (errors.some((error) => error.includes('packageManager')) || pkgPaths.length > 0) {
      fixPackageManager(root, pkgPaths, fixed);
    }
    if (project.projectType !== 'docs') {
      const docsFixed = ensureDocsIndexes(root);
      if (docsFixed.length > 0) {
        fixed.push(`Documentação sincronizada: ${docsFixed.join(', ')}`);
      }
    }
    const kitExists = fs.existsSync(path.join(root, '.bota', 'kit', 'skills'));
    try {
      const upgraded = upgradeProject(root);
      if (upgraded.changed) {
        fixed.push(
          harnessIds.length > 0
            ? `Kit/AGENTS sincronizados; Harnesses regenerados: ${harnessIds.join(', ')}`
            : 'Kit/AGENTS sincronizados',
        );
      }
    } catch (error) {
      errors.push(
        `Falha ao sincronizar kit/AGENTS: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (harnessIds.length > 0 && kitExists) {
        try {
          renderHarnesses(root, harnessIds, components);
          fixed.push(`Harnesses regenerados: ${harnessIds.join(', ')}`);
        } catch (renderError) {
          errors.push(
            `Falha ao regenerar harnesses: ${
              renderError instanceof Error ? renderError.message : String(renderError)
            }`,
          );
        }
      }
    }
    if (fixed.length > 0) {
      const remaining = doctorProject(root, {
        fix: false,
        adopt: options.adopt,
      });
      return {
        ...remaining,
        fixed: [...fixed, ...remaining.fixed],
      };
    }
  }

  if (fs.existsSync(path.join(root, '.git'))) {
    const untracked = untrackedBotaArtifacts(
      root,
      harnessIds,
      components,
      extras,
    );
    if (untracked.length > 0) {
      if (options.adopt) {
        const added = spawnSync('git', ['add', '--', ...untracked], {
          cwd: root,
          encoding: 'utf8',
        });
        if (added.status !== 0) {
          errors.push(
            `Falha ao adicionar artefatos do BOTA ao Git: ${(added.stderr ?? '').trim()}`,
          );
        } else {
          fixed.push(
            `Artefatos do BOTA adicionados ao Git: ${untracked.join(', ')}`,
          );
        }
      } else {
        errors.push(
          `Artefatos do BOTA fora do Git: ${untracked.join(', ')} (rode \`bota doctor --adopt\`)`,
        );
      }
    }
  } else if (options.adopt) {
    errors.push('Repositório Git ausente; inicialize o repositório antes de usar --adopt');
  }

  return {
    ok: errors.length === 0,
    projectDir: root,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    fixed,
    harnesses: harnessIds,
  };
}

export function formatDoctorResult(
  result: DoctorResult,
  options: { json?: boolean; plain?: boolean; noColor?: boolean } = {},
): string {
  if (options.json) {
    return JSON.stringify(result, null, 2);
  }
  const color = !options.plain && !options.noColor && !process.env.NO_COLOR;
  const green = (text: string) => (color ? `\x1b[32m${text}\x1b[0m` : text);
  const red = (text: string) => (color ? `\x1b[31m${text}\x1b[0m` : text);
  const yellow = (text: string) => (color ? `\x1b[33m${text}\x1b[0m` : text);
  const symbol = options.plain ? '[ok]' : '◇';

  const lines: string[] = [];
  lines.push(`BOTA doctor — ${result.projectDir}`);
  lines.push(
    `${result.ok ? green(symbol) : red('!')} ${
      result.ok
        ? 'Projeto consistente'
        : `${result.errors.length} erro(s), ${result.warnings.length} aviso(s)`
    }`,
  );
  if (result.harnesses.length > 0) {
    lines.push(`  harnesses: ${result.harnesses.join(', ')}`);
  }
  for (const item of result.fixed) {
    lines.push(`  ${green(symbol)} corrigido: ${item}`);
  }
  for (const warning of result.warnings) {
    lines.push(`  ${yellow('!')} ${warning}`);
  }
  for (const error of result.errors) {
    lines.push(`  ${red('!')} ${error}`);
  }
  return lines.join('\n');
}
