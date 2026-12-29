import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderAgentsMd } from './agents.js';
import { parseStackKey, stackLabelFor } from './catalog.js';
import { ensureDocsIndexes, renderProjectExtras } from './extras.js';
import { getHarness, renderHarnesses } from './harnesses.js';
import { syncKitExact } from './kit.js';
import { isSafeSegment } from './paths.js';
import { buildSelection } from './selection.js';
import type {
  ExtraId,
  ProjectConfig,
  ProjectTypeId,
  SelectedComponents,
  StylingId,
  UiLibraryId,
  DatabaseId,
  ArchitectureId,
} from './types.js';
import { BOTA_VERSION } from './version.js';

const ALL_EXTRAS: ExtraId[] = [
  'docker',
  'ci',
  'integration-tests',
  'ui-ux',
  'security-asvs',
];

interface StoredProject {
  name: string;
  description: string;
  projectType: ProjectTypeId;
  styling: StylingId | null;
  uiLibrary?: UiLibraryId;
  database: DatabaseId;
  architecture: ArchitectureId;
  extras: ExtraId[];
  harnesses: string[];
  stackKey: string;
  stack: string;
  language: string;
  framework: string | null;
  internalLanguage?: string;
  externalLanguage?: string;
  referenceSystem?: string;
  parityDocument?: string;
  monorepo?: {
    apps: Array<{ id: 'api' | 'web'; path: string; stackKey: string; stack: string }>;
  };
}

interface StoredManifest {
  bota: { version: string; acronym: string };
  project: StoredProject;
  components: SelectedComponents;
  recipe: { verify: string[] };
  createdAt: string;
}

export interface OperationResult {
  changed: boolean;
  message: string;
}

function manifestPath(projectDir: string): string {
  return path.join(path.resolve(projectDir), '.bota', 'project.json');
}

const PROJECT_TYPES: ProjectTypeId[] = [
  'api',
  'web',
  'monorepo',
  'cli',
  'lib',
  'docs',
];

function validateManifest(raw: unknown, file: string): StoredManifest {
  const fail = (reason: string): never => {
    throw new Error(`Manifesto inválido em ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== 'object') return fail('raiz não é objeto');
  const data = raw as {
    bota?: { version?: unknown; acronym?: unknown };
    project?: Record<string, unknown>;
    components?: Record<string, unknown>;
    recipe?: { verify?: unknown };
    createdAt?: unknown;
  };
  if (!data.project || typeof data.project !== 'object') return fail('project ausente');
  const project = data.project;
  if (typeof project.name !== 'string' || !project.name) return fail('project.name inválido');
  if (!PROJECT_TYPES.includes(project.projectType as ProjectTypeId)) {
    return fail('project.projectType inválido');
  }
  const rawExtras = project.extras ?? [];
  if (!Array.isArray(rawExtras) || !rawExtras.every((item) => ALL_EXTRAS.includes(item as ExtraId))) {
    return fail('project.extras inválido');
  }
  const rawHarnesses = project.harnesses ?? [];
  if (!Array.isArray(rawHarnesses) || !rawHarnesses.every((item) => typeof item === 'string')) {
    return fail('project.harnesses inválido');
  }
  if (typeof project.stackKey !== 'string') return fail('project.stackKey inválido');

  const rawComponents = data.components ?? {};
  const normalizeList = (value: unknown, label: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((item) => isSafeSegment(item))) {
      return fail(`components.${label} inválido`);
    }
    return value as string[];
  };
  const components: SelectedComponents = {
    skills: normalizeList(rawComponents.skills, 'skills'),
    stackSkills: normalizeList(rawComponents.stackSkills, 'stackSkills'),
    agents: normalizeList(rawComponents.agents, 'agents'),
  };

  return {
    bota: {
      version:
        typeof data.bota?.version === 'string' ? data.bota.version : '0.0.0',
      acronym:
        typeof data.bota?.acronym === 'string'
          ? data.bota.acronym
          : 'Bootstrap Orientado a Templates e Agentes',
    },
    project: {
      name: project.name,
      description: typeof project.description === 'string' ? project.description : '',
      projectType: project.projectType as ProjectTypeId,
      styling: (project.styling as StylingId | null | undefined) ?? null,
      uiLibrary: (project.uiLibrary as UiLibraryId | undefined) ?? 'none',
      database: (project.database as DatabaseId | undefined) ?? 'none',
      architecture: (project.architecture as ArchitectureId | undefined) ?? 'simple',
      extras: rawExtras as ExtraId[],
      harnesses: rawHarnesses as string[],
      stackKey: project.stackKey,
      stack: typeof project.stack === 'string' ? project.stack : project.stackKey,
      language: typeof project.language === 'string' ? project.language : '',
      framework: typeof project.framework === 'string' ? project.framework : null,
      internalLanguage:
        typeof project.internalLanguage === 'string'
          ? project.internalLanguage
          : undefined,
      externalLanguage:
        typeof project.externalLanguage === 'string'
          ? project.externalLanguage
          : undefined,
      referenceSystem:
        typeof project.referenceSystem === 'string'
          ? project.referenceSystem
          : undefined,
      parityDocument:
        typeof project.parityDocument === 'string'
          ? project.parityDocument
          : undefined,
      ...(project.monorepo
        ? {
            monorepo: (() => {
              const mono = project.monorepo as { apps?: unknown };
              if (!Array.isArray(mono.apps)) return fail('project.monorepo.apps inválido');
              const apps = mono.apps.map((item) => {
                const app = item as {
                  id?: unknown;
                  path?: unknown;
                  stackKey?: unknown;
                  stack?: unknown;
                };
                if (app.id !== 'api' && app.id !== 'web') {
                  return fail('project.monorepo.apps[].id inválido');
                }
                if (app.path !== `apps/${app.id}`) {
                  return fail('project.monorepo.apps[].path inválido');
                }
                if (typeof app.stackKey !== 'string') {
                  return fail('project.monorepo.apps[].stackKey inválido');
                }
                return {
                  id: app.id as 'api' | 'web',
                  path: app.path as string,
                  stackKey: app.stackKey,
                  stack: typeof app.stack === 'string' ? app.stack : app.stackKey,
                };
              });
              return { apps };
            })(),
          }
        : {}),
    },
    components,
    recipe: {
      verify: Array.isArray(data.recipe?.verify)
        ? (data.recipe?.verify as unknown[]).filter(
            (item): item is string => typeof item === 'string',
          )
        : [],
    },
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
  };
}

function readManifest(projectDir: string): StoredManifest {
  const file = manifestPath(projectDir);
  if (!fs.existsSync(file)) {
    throw new Error(`Projeto BOTA não encontrado: ${file}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`Manifesto inválido: ${file}`);
  }
  return validateManifest(parsed, file);
}

function writeManifest(projectDir: string, manifest: StoredManifest): void {
  fs.writeFileSync(
    manifestPath(projectDir),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
}

function allowedExtrasFor(projectType: ProjectTypeId): ExtraId[] {
  if (projectType === 'api' || projectType === 'web' || projectType === 'monorepo') {
    return ALL_EXTRAS;
  }
  return ALL_EXTRAS.filter((extra) => extra !== 'docker');
}

function mergeComponents(list: SelectedComponents[]): SelectedComponents {
  const skills = new Set<string>();
  const stackSkills = new Set<string>();
  const agents = new Set<string>();
  for (const item of list) {
    for (const skill of item.skills) {
      skills.add(skill);
      if (item.stackSkills.includes(skill)) stackSkills.add(skill);
    }
    for (const agent of item.agents) agents.add(agent);
  }
  return {
    skills: [...skills],
    stackSkills: [...stackSkills],
    agents: [...agents],
  };
}

function renderManifestAgents(manifest: StoredManifest): string {
  const project = manifest.project;
  return renderAgentsMd({
    name: project.name,
    description: project.description,
    stack: project.stack,
    projectType: project.projectType,
    styling: project.styling,
    uiLibrary: project.uiLibrary ?? 'none',
    database: project.database,
    architecture: project.architecture,
    internalLanguage: project.internalLanguage,
    externalLanguage: project.externalLanguage,
    referenceSystem: project.referenceSystem,
    parityDocument: project.parityDocument,
  });
}

function configureGitHooks(projectDir: string): boolean {
  if (!fs.existsSync(path.join(projectDir, '.git'))) return false;
  const current = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
    cwd: projectDir,
    encoding: 'utf8',
  });
  if (
    current.status === 0 &&
    (current.stdout ?? '').trim() === '.bota/kit/hooks'
  ) {
    return false;
  }
  const result = spawnSync(
    'git',
    ['config', 'core.hooksPath', '.bota/kit/hooks'],
    { cwd: projectDir, encoding: 'utf8' },
  );
  if (result.error) {
    throw new Error(`Falha ao ativar git hooks: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `Falha ao ativar git hooks: ${(result.stderr ?? '').trim() || `exit ${result.status}`}`,
    );
  }
  return true;
}

function snapshotHarnessState(projectDir: string): string {
  const entries: string[] = [];
  const record = (relative: string): void => {
    const absolute = path.join(projectDir, relative);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(absolute);
    } catch {
      entries.push(`missing:${relative}`);
      return;
    }
    if (stat.isSymbolicLink()) {
      entries.push(`link:${relative}:${fs.readlinkSync(absolute)}`);
      return;
    }
    if (stat.isDirectory()) {
      entries.push(`dir:${relative}`);
      let children: string[] = [];
      try {
        children = fs.readdirSync(absolute).sort();
      } catch {
        return;
      }
      for (const child of children) {
        record(`${relative}/${child}`);
      }
      return;
    }
    if (stat.isFile()) {
      const hash = crypto
        .createHash('sha256')
        .update(fs.readFileSync(absolute))
        .digest('hex');
      entries.push(`file:${relative}:${hash}`);
    }
  };

  for (const relative of [
    '.bota/harnesses.json',
    'CLAUDE.md',
    '.agents/rules/bota-core.md',
    '.opencode',
    '.claude',
    '.agents',
  ]) {
    record(relative);
  }
  return entries.join('\n');
}

function selectionFor(manifest: StoredManifest, extras: ExtraId[]): SelectedComponents {
  const project = manifest.project;
  if (project.monorepo) {
    const api = project.monorepo.apps.find((app) => app.id === 'api');
    const web = project.monorepo.apps.find((app) => app.id === 'web');
    if (!api || !web) throw new Error('Manifesto de monorepo inválido');
    return mergeComponents([
      buildSelection(
        parseStackKey(api.stackKey, 'api'),
        'api',
        extras,
        project.database,
      ),
      buildSelection(parseStackKey(web.stackKey, 'web'), 'web', extras, 'none'),
    ]);
  }
  const stack = parseStackKey(project.stackKey, project.projectType);
  return buildSelection(stack, project.projectType, extras, project.database);
}

export function addHarness(projectDir: string, harnessId: string): OperationResult {
  getHarness(harnessId);
  const root = path.resolve(projectDir);
  const manifest = readManifest(root);
  const current = manifest.project.harnesses ?? [];
  if (current.includes(harnessId)) {
    return { changed: false, message: `Harness ${harnessId} já está configurado` };
  }
  const next = [...current, harnessId];
  if (!fs.existsSync(path.join(root, '.bota', 'kit', 'skills'))) {
    throw new Error('Kit ausente em .bota/kit/skills; rode `bota upgrade` antes');
  }
  renderHarnesses(root, next, manifest.components);
  manifest.project.harnesses = next;
  writeManifest(root, manifest);
  return {
    changed: true,
    message: `Harness ${harnessId} adicionado. Saídas: ${getHarness(harnessId).native}`,
  };
}

export function addExtra(projectDir: string, extra: ExtraId): OperationResult {
  if (!ALL_EXTRAS.includes(extra)) {
    throw new Error(`Extra desconhecido: ${extra}`);
  }
  const root = path.resolve(projectDir);
  const manifest = readManifest(root);
  const project = manifest.project;
  const allowed = allowedExtrasFor(project.projectType);
  if (!allowed.includes(extra)) {
    throw new Error(`Extra ${extra} não é permitido para ${project.projectType}`);
  }
  if ((project.extras ?? []).includes(extra)) {
    return { changed: false, message: `Extra ${extra} já está ativo` };
  }

  const frameworkId =
    project.monorepo?.apps.find((app) => app.id === 'api')?.stackKey.split('::')[1] ??
    project.framework;
  if (extra === 'docker' && project.projectType !== 'monorepo' && frameworkId === 'laravel') {
    throw new Error(
      'Docker para Laravel é configurado na criação via Sail; regenere o projeto para ativar',
    );
  }

  const nextExtras = [...(project.extras ?? []), extra];
  const config: ProjectConfig = {
    name: project.name,
    description: project.description,
    stackKey: project.stackKey,
    projectType: project.projectType,
    styling: project.styling,
    uiLibrary: project.uiLibrary ?? 'none',
    database: project.database,
    architecture: project.architecture,
    extras: nextExtras,
    harnesses: project.harnesses,
    gitInit: true,
    internalLanguage: project.internalLanguage,
    externalLanguage: project.externalLanguage,
    referenceSystem: project.referenceSystem,
    parityDocument: project.parityDocument,
    ...(project.monorepo
      ? {
          monorepo: {
            apiStackKey:
              project.monorepo.apps.find((app) => app.id === 'api')?.stackKey ?? '',
            webStackKey:
              project.monorepo.apps.find((app) => app.id === 'web')?.stackKey ?? '',
          },
        }
      : {}),
  };

  const stack = project.monorepo
    ? parseStackKey(
        project.monorepo.apps.find((app) => app.id === 'web')?.stackKey ?? '',
        'web',
      )
    : parseStackKey(project.stackKey, project.projectType);

  const extraFiles = renderProjectExtras(root, config, stack);
  const nextComponents = mergeComponents([
    manifest.components,
    selectionFor(manifest, nextExtras),
  ]);
  syncKitExact(root, nextComponents);
  renderHarnesses(root, project.harnesses, nextComponents);
  manifest.components = nextComponents;
  project.extras = nextExtras;
  writeManifest(root, manifest);

  const files = extraFiles.length > 0 ? ` (${extraFiles.join(', ')})` : '';
  return { changed: true, message: `Extra ${extra} adicionado${files}` };
}

export function upgradeProject(projectDir: string): OperationResult {
  const root = path.resolve(projectDir);
  const manifest = readManifest(root);
  const previousComponents = manifest.components ?? {
    skills: [],
    stackSkills: [],
    agents: [],
  };
  const agentsPath = path.join(root, 'AGENTS.md');
  const agentsBefore = fs.existsSync(agentsPath)
    ? fs.readFileSync(agentsPath, 'utf8')
    : '';
  const agentsAfter = renderManifestAgents(manifest);
  const agentsChanged = agentsBefore !== agentsAfter;
  const harnessBefore = snapshotHarnessState(root);
  const components = mergeComponents([
    previousComponents,
    selectionFor(manifest, manifest.project.extras ?? []),
  ]);
  const kitChanges = syncKitExact(root, components);
  if (agentsChanged) {
    fs.writeFileSync(agentsPath, agentsAfter, 'utf8');
  }
  renderHarnesses(root, manifest.project.harnesses ?? [], components);
  const harnessChanged = harnessBefore !== snapshotHarnessState(root);
  const docsChanged =
    manifest.project.projectType !== 'docs' ? ensureDocsIndexes(root).length > 0 : false;
  const hooksChanged = configureGitHooks(root);
  const versionChanged = manifest.bota.version !== BOTA_VERSION;
  const componentsChanged =
    JSON.stringify(previousComponents) !== JSON.stringify(components);
  manifest.components = components;
  manifest.bota = {
    ...(manifest.bota ?? { acronym: 'Bootstrap Orientado a Templates e Agentes' }),
    version: BOTA_VERSION,
  };
  writeManifest(root, manifest);
  const changed =
    versionChanged ||
    componentsChanged ||
    kitChanges.length > 0 ||
    agentsChanged ||
    harnessChanged ||
    docsChanged ||
    hooksChanged;
  const version = manifest.bota.version;
  return {
    changed,
    message: changed
      ? `Projeto atualizado para BOTA ${version}; kit sincronizado (${
          kitChanges.length > 0 ? `${kitChanges.length} ajuste(s)` : 'sem ajustes'
        }), AGENTS.md ${agentsChanged ? 'atualizado' : 'em dia'}, harnesses ${
          harnessChanged ? 'regenerados' : 'em dia'
        } e git hooks ${hooksChanged ? 'ativados' : 'em dia'}. Código do app não foi alterado.`
      : `Projeto já está atualizado em BOTA ${version}; nenhuma alteração necessária.`,
  };
}

export function projectSummary(projectDir: string): {
  name: string;
  stack: string;
  harnesses: string[];
  extras: string[];
} {
  const manifest = readManifest(projectDir);
  const project = manifest.project;
  let stack = project.stack;
  if (project.monorepo) {
    stack = project.monorepo.apps
      .map((app) => `${app.path}: ${stackLabelFor(parseStackKey(app.stackKey, app.id))}`)
      .join(' | ');
  }
  return {
    name: project.name,
    stack,
    harnesses: project.harnesses ?? [],
    extras: project.extras ?? [],
  };
}
