import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderAgentsMd } from './agents.js';
import { getHarness, renderHarnesses } from './harnesses.js';
import { matchesPattern } from './installer.js';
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
    if (!fs.existsSync(path.join(root, 'docs', 'architecture', 'README.md'))) {
      errors.push('docs/architecture/README.md ausente');
    }
    if (!fs.existsSync(path.join(root, 'docs', 'adr', '0001-architecture.md'))) {
      errors.push('docs/adr/0001-architecture.md ausente');
    }
  }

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

  for (const pattern of manifest.recipe?.verify ?? []) {
    if (!matchesPattern(root, pattern)) {
      errors.push(`Arquivo de verificação ausente: ${pattern}`);
    }
  }

  if (options.fix) {
    if (errors.some((error) => error.includes('packageManager')) || pkgPaths.length > 0) {
      fixPackageManager(root, pkgPaths, fixed);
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
      const remaining = doctorProject(root, { fix: false });
      return {
        ...remaining,
        fixed: [...fixed, ...remaining.fixed],
      };
    }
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
