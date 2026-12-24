import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getProjectType,
  parseStackKey,
  stackLabelFor,
  stylingLabelFor,
  uiLibraryLabelFor,
} from './catalog.js';
import { configureArchitecture } from './architecture.js';
import {
  prepareMonorepoWorkspace,
  renderProjectExtras,
} from './extras.js';
import { renderHarnesses } from './harnesses.js';
import { formatCommand, getInstallRecipe } from './recipes.js';
import { buildSelection } from './selection.js';
import type {
  CommandSpec,
  InstallRecipe,
  ProjectConfig,
  RecipeContext,
  SelectedComponents,
  StackSelection,
  StylingId,
} from './types.js';
import { BOTA_VERSION } from './version.js';

export interface InstallRequest {
  parentDir: string;
  config: ProjectConfig;
  stack?: StackSelection;
  recipe?: InstallRecipe;
}

export interface InstallResult {
  projectDir: string;
  stack?: StackSelection;
  components: SelectedComponents;
}

export type InstallEvent =
  | { type: 'preflight'; tools: string[] }
  | { type: 'staging'; stagingDir: string }
  | { type: 'command'; spec: CommandSpec; cwd: string }
  | { type: 'verify'; files: string[] }
  | { type: 'configure'; styling: StylingId | null }
  | { type: 'overlay' }
  | { type: 'extras'; files: string[] }
  | { type: 'harnesses'; ids: string[] }
  | { type: 'smoke'; spec: CommandSpec }
  | { type: 'git' }
  | { type: 'move'; targetDir: string };

export interface ExecutorDeps {
  runCommand?: (spec: CommandSpec, cwd: string) => number;
  toolChecker?: (tool: string) => boolean;
  onEvent?: (event: InstallEvent) => void;
  now?: () => Date;
  runSmoke?: boolean;
  captureOutput?: boolean;
}

export class PreflightError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Pré-requisitos ausentes: ${missing.join(', ')}`);
    this.name = 'PreflightError';
  }
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, '..', '..');
const AGENTS_TEMPLATE = path.join(REPO_ROOT, 'templates', 'base', 'AGENTS.md');
const KIT_TEMPLATE = path.join(REPO_ROOT, 'templates', 'kit');
const KIT_SHARED_DIRS = [
  'guardrails',
  'roles',
  'guidelines',
  'workflows',
  'commands',
  'licenses',
];

export function validateProjectName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name === '.' || name === '..') {
    throw new Error(
      'Nome de projeto inválido: use apenas letras, números, ponto, hífen e underscore.',
    );
  }
}

export function toolExists(tool: string): boolean {
  if (tool === 'php-xml') {
    const result = spawnSync('php', ['-m'], { encoding: 'utf8' });
    if (result.error) return false;
    return (result.stdout ?? '')
      .split(/\r?\n/)
      .some((line) => line.trim().toLowerCase() === 'xml');
  }

  const result = spawnSync(tool, ['--version'], { stdio: 'ignore' });
  const error = result.error as NodeJS.ErrnoException | undefined;
  return error?.code !== 'ENOENT';
}

function defaultRunCommand(
  spec: CommandSpec,
  cwd: string,
  captureOutput = false,
): number {
  const result = spawnSync(spec.command, spec.args, {
    cwd,
    stdio: captureOutput ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: {
      ...process.env,
      ...(spec.command === 'pnpm' ? {} : { CI: '1' }),
    },
  });
  if (result.error) {
    if (!captureOutput) console.error(result.error.message);
    return 127;
  }
  if (captureOutput && result.status !== 0) {
    const stderr = typeof result.stderr === 'string' ? result.stderr : '';
    const stdout = typeof result.stdout === 'string' ? result.stdout : '';
    if (stderr) process.stderr.write(stderr);
    if (stdout) process.stderr.write(stdout);
  }
  return result.status ?? 1;
}

function escapeRegex(part: string): string {
  return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesPattern(rootDir: string, pattern: string): boolean {
  if (!pattern.includes('*')) {
    return fs.existsSync(path.join(rootDir, pattern));
  }

  const directory = path.dirname(pattern);
  const basename = path.basename(pattern);
  const fullDirectory = path.join(rootDir, directory);
  if (!fs.existsSync(fullDirectory)) return false;

  const regex = new RegExp(
    `^${basename.split('*').map(escapeRegex).join('.*')}$`,
  );
  return fs
    .readdirSync(fullDirectory)
    .some((entry) => regex.test(entry));
}

function copyKit(projectDir: string, components: SelectedComponents): void {
  const kitDest = path.join(projectDir, '.bota', 'kit');
  fs.mkdirSync(kitDest, { recursive: true });

  const catalogSource = path.join(KIT_TEMPLATE, 'catalog.json');
  if (fs.existsSync(catalogSource)) {
    fs.copyFileSync(catalogSource, path.join(kitDest, 'catalog.json'));
  }

  for (const dir of KIT_SHARED_DIRS) {
    const source = path.join(KIT_TEMPLATE, dir);
    if (!fs.existsSync(source)) {
      throw new Error(`Diretório canônico ausente no kit: ${dir}`);
    }
    fs.cpSync(source, path.join(kitDest, dir), { recursive: true });
  }

  fs.mkdirSync(path.join(kitDest, 'skills'), { recursive: true });
  for (const skill of components.skills) {
    const source = path.join(KIT_TEMPLATE, 'skills', skill);
    if (!fs.existsSync(source)) {
      throw new Error(`Skill canônica ausente no kit: ${skill}`);
    }
    fs.cpSync(source, path.join(kitDest, 'skills', skill), { recursive: true });
  }

  fs.mkdirSync(path.join(kitDest, 'agents'), { recursive: true });
  for (const agent of components.agents) {
    const source = path.join(KIT_TEMPLATE, 'agents', `${agent}.md`);
    if (!fs.existsSync(source)) {
      throw new Error(`Agente canônico ausente no kit: ${agent}`);
    }
    fs.copyFileSync(source, path.join(kitDest, 'agents', `${agent}.md`));
  }
}

function writeOverlay(
  projectDir: string,
  config: ProjectConfig,
  stackLabel: string,
  languageId: string,
  frameworkId: string | null,
  recipe: InstallRecipe,
  verifyPatterns: string[],
  components: SelectedComponents,
  now: Date,
): void {
  const template = fs.readFileSync(AGENTS_TEMPLATE, 'utf8');
  const replacements: Record<string, string> = {
    PROJECT_NAME: config.name,
    DESCRIPTION: config.description,
    STACK: stackLabel,
    PROJECT_TYPE: getProjectType(config.projectType).label,
    STYLING: config.styling ? stylingLabelFor(config.styling) : 'não se aplica',
    UI_LIBRARY: uiLibraryLabelFor(config.uiLibrary),
    DATABASE: config.database,
    ARCHITECTURE: config.architecture,
  };
  const agentsFile = template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key: string) => {
    return replacements[key] ?? match;
  });

  fs.writeFileSync(path.join(projectDir, 'AGENTS.md'), agentsFile, 'utf8');

  const manifestDir = path.join(projectDir, '.bota');
  fs.mkdirSync(manifestDir, { recursive: true });

  const manifest = {
    bota: {
      version: BOTA_VERSION,
      acronym: 'Bootstrap Orientado a Templates e Agentes',
    },
    project: {
      name: config.name,
      description: config.description,
      projectType: config.projectType,
      styling: config.styling,
      uiLibrary: config.uiLibrary,
      database: config.database,
      architecture: config.architecture,
      extras: config.extras,
      harnesses: config.harnesses,
      stackKey: config.stackKey,
      stack: stackLabel,
      language: languageId,
      framework: frameworkId,
      ...(config.monorepo
        ? {
            monorepo: {
              apps: [
                {
                  id: 'api',
                  path: 'apps/api',
                  stackKey: config.monorepo.apiStackKey,
                  stack: stackLabelFor(parseStackKey(config.monorepo.apiStackKey, 'api')),
                },
                {
                  id: 'web',
                  path: 'apps/web',
                  stackKey: config.monorepo.webStackKey,
                  stack: stackLabelFor(parseStackKey(config.monorepo.webStackKey, 'web')),
                },
              ],
            },
          }
        : {}),
    },
    components: {
      skills: components.skills,
      stackSkills: components.stackSkills,
      agents: components.agents,
    },
    recipe: {
      verify: verifyPatterns,
    },
    createdAt: now.toISOString(),
  };

  fs.writeFileSync(
    path.join(manifestDir, 'project.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  copyKit(projectDir, components);
}

function cleanBuildArtifacts(projectDir: string): void {
  for (const name of ['dist', '.next', '.nuxt', '.output', 'coverage']) {
    fs.rmSync(path.join(projectDir, name), { recursive: true, force: true });
  }
  if (!fs.existsSync(projectDir)) return;
  for (const entry of fs.readdirSync(projectDir)) {
    if (entry.endsWith('.tsbuildinfo')) {
      fs.rmSync(path.join(projectDir, entry), { force: true });
    }
  }
}

function mergeSelectedComponents(list: SelectedComponents[]): SelectedComponents {
  const skills = new Set<string>();
  const stackSkills = new Set<string>();
  const agents = new Set<string>();
  for (const item of list) {
    for (const skill of item.skills) skills.add(skill);
    for (const skill of item.stackSkills) stackSkills.add(skill);
    for (const agent of item.agents) agents.add(agent);
  }
  return { skills: [...skills], stackSkills: [...stackSkills], agents: [...agents] };
}

function installMonorepoProject(
  request: InstallRequest,
  deps: ExecutorDeps,
): InstallResult {
  const { config } = request;
  if (!config.monorepo) {
    throw new Error('Configuração de monorepo ausente');
  }

  const apiStack = parseStackKey(config.monorepo.apiStackKey, 'api');
  const webStack = parseStackKey(config.monorepo.webStackKey, 'web');
  const apiRecipe = getInstallRecipe(apiStack);
  const webRecipe = getInstallRecipe(webStack);

  const appDefs = [
    {
      id: 'api' as const,
      projectType: 'api' as const,
      stack: apiStack,
      recipe: apiRecipe,
      styling: null as StylingId | null,
      components: buildSelection(apiStack, 'api', config.extras),
    },
    {
      id: 'web' as const,
      projectType: 'web' as const,
      stack: webStack,
      recipe: webRecipe,
      styling: config.styling,
      components: buildSelection(webStack, 'web', config.extras),
    },
  ];

  const parentDir = path.resolve(request.parentDir);
  const targetDir = path.join(parentDir, config.name);
  if (fs.existsSync(targetDir)) {
    throw new Error(`Destino já existe: ${targetDir}`);
  }

  const runCommand =
    deps.runCommand ??
    ((spec: CommandSpec, cwd: string) =>
      defaultRunCommand(spec, cwd, Boolean(deps.captureOutput)));
  const checker = deps.toolChecker ?? toolExists;
  const now = deps.now ?? (() => new Date());

  const requiredTools = [
    ...new Set([
      ...apiRecipe.tools,
      ...webRecipe.tools,
      ...(config.gitInit ? ['git'] : []),
    ]),
  ];
  const missing = requiredTools.filter((tool) => !checker(tool));
  if (missing.length > 0) throw new PreflightError(missing);
  deps.onEvent?.({ type: 'preflight', tools: requiredTools });

  const stagingDir = fs.mkdtempSync(path.join(parentDir, `.${config.name}.tmp-`));
  deps.onEvent?.({ type: 'staging', stagingDir });

  const rootDir = path.join(stagingDir, config.name);
  const appsRoot = path.join(rootDir, 'apps');
  fs.mkdirSync(appsRoot, { recursive: true });
  prepareMonorepoWorkspace(rootDir, config);
  const workspaceAware =
    apiStack.language.id === 'ts' && webStack.language.id === 'ts';
  const monorepoVerifyPatterns: string[] = [];

  try {
    for (const app of appDefs) {
      const appDir = path.join(appsRoot, app.id);
      const appUiLibrary = app.id === 'web' ? config.uiLibrary : 'none';
      const appDatabase = app.id === 'api' ? config.database : 'none';
      const recipeCtx: RecipeContext = {
        projectName: app.id,
        projectType: app.projectType,
        styling: app.styling,
        uiLibrary: appUiLibrary,
        database: appDatabase,
        architecture: config.architecture,
        extras: config.extras.filter((extra) => extra !== 'docker'),
      };
      const commands = app.recipe.buildCommands(recipeCtx);

      for (const spec of commands) {
        const cwd = spec.cwd === 'staging' ? appsRoot : appDir;
        deps.onEvent?.({ type: 'command', spec, cwd });
        const status = runCommand(spec, cwd);
        if (status !== 0) {
          throw new Error(
            `[${app.id}] Comando falhou (exit ${status}): ${formatCommand(spec)}`,
          );
        }
      }

      if (app.recipe.configure) {
        deps.onEvent?.({ type: 'configure', styling: app.styling });
        app.recipe.configure(appDir, recipeCtx);
      }

      for (const spec of app.recipe.postConfigure?.(recipeCtx) ?? []) {
        deps.onEvent?.({ type: 'command', spec, cwd: appDir });
        const status = runCommand(spec, appDir);
        if (status !== 0) {
          throw new Error(
            `[${app.id}] Comando falhou (exit ${status}): ${formatCommand(spec)}`,
          );
        }
      }

      const verifyPatterns = [
        ...app.recipe.verify,
        ...(app.styling
          ? (app.recipe.stylingVerify?.[app.styling] ?? [])
          : []),
        ...(app.recipe.uiLibraryVerify?.[appUiLibrary] ?? []),
        ...(app.recipe.extraVerify?.(recipeCtx) ?? []),
      ];
      const missingFiles = verifyPatterns.filter(
        (pattern) => !matchesPattern(appDir, pattern),
      );
      if (missingFiles.length > 0) {
        throw new Error(
          `[${app.id}] Arquivos esperados não encontrados: ${missingFiles.join(', ')}`,
        );
      }
      deps.onEvent?.({ type: 'verify', files: verifyPatterns });
      monorepoVerifyPatterns.push(
        ...verifyPatterns.map((pattern) => `apps/${app.id}/${pattern}`),
      );

      if (!config.gitInit) {
        fs.rmSync(path.join(appDir, '.git'), { recursive: true, force: true });
      }

      if (deps.runSmoke && !workspaceAware) {
        for (const spec of app.recipe.smoke ?? []) {
          deps.onEvent?.({ type: 'smoke', spec });
          const status = runCommand(spec, appDir);
          if (status !== 0) {
            throw new Error(
              `[${app.id}] Smoke check falhou (exit ${status}): ${formatCommand(spec)}`,
            );
          }
        }
        cleanBuildArtifacts(appDir);
      }
    }

    const components = mergeSelectedComponents(
      appDefs.map((app) => app.components),
    );
    configureArchitecture(rootDir, apiStack, {
      projectName: config.name,
      projectType: 'monorepo',
      styling: config.styling,
      uiLibrary: config.uiLibrary,
      database: config.database,
      architecture: config.architecture,
      extras: config.extras.filter((extra) => extra !== 'docker'),
    });
    monorepoVerifyPatterns.push('docs/architecture/README.md');
    const stackLabel = `apps/api: ${stackLabelFor(apiStack)} | apps/web: ${stackLabelFor(webStack)}`;

    if (!config.gitInit) {
      fs.rmSync(path.join(rootDir, '.git'), { recursive: true, force: true });
    }

    writeOverlay(
      rootDir,
      config,
      stackLabel,
      'monorepo',
      null,
      apiRecipe,
      monorepoVerifyPatterns,
      components,
      now(),
    );
    deps.onEvent?.({ type: 'overlay' });

    const extraFiles = renderProjectExtras(rootDir, config, webStack);
    deps.onEvent?.({ type: 'extras', files: extraFiles });
    deps.onEvent?.({ type: 'harnesses', ids: config.harnesses });
    renderHarnesses(rootDir, config.harnesses, components);

    if (workspaceAware) {
      const installSpec: CommandSpec = {
        command: 'pnpm',
        args: ['install'],
        cwd: 'project',
      };
      deps.onEvent?.({ type: 'command', spec: installSpec, cwd: rootDir });
      const installStatus = runCommand(installSpec, rootDir);
      if (installStatus !== 0) {
        throw new Error(
          `Instalação do workspace falhou (exit ${installStatus}): ${formatCommand(installSpec)}`,
        );
      }
      if (deps.runSmoke) {
        for (const app of appDefs) {
          const appDir = path.join(appsRoot, app.id);
          for (const spec of app.recipe.smoke ?? []) {
            deps.onEvent?.({ type: 'smoke', spec });
            const status = runCommand(spec, appDir);
            if (status !== 0) {
              throw new Error(
                `[${app.id}] Smoke check falhou (exit ${status}): ${formatCommand(spec)}`,
              );
            }
          }
          cleanBuildArtifacts(appDir);
        }
      }
    } else {
      for (const app of appDefs) {
        const appDir = path.join(appsRoot, app.id);
        if (
          app.stack.language.id === 'ts' &&
          fs.existsSync(path.join(appDir, 'pnpm-lock.yaml'))
        ) {
          const installSpec: CommandSpec = {
            command: 'pnpm',
            args: ['install'],
            cwd: 'project',
          };
          deps.onEvent?.({ type: 'command', spec: installSpec, cwd: appDir });
          const status = runCommand(installSpec, appDir);
          if (status !== 0) {
            throw new Error(
              `[${app.id}] Sincronização do lockfile falhou (exit ${status}): ${formatCommand(installSpec)}`,
            );
          }
        }
      }
    }

    if (config.gitInit) {
      deps.onEvent?.({ type: 'git' });
      const status = runCommand(
        { command: 'git', args: ['init', '--quiet'], cwd: 'project' },
        rootDir,
      );
      if (status !== 0) throw new Error('git init falhou');
    }

    if (fs.existsSync(targetDir)) {
      throw new Error(`Destino já existe: ${targetDir}`);
    }
    deps.onEvent?.({ type: 'move', targetDir });
    fs.renameSync(rootDir, targetDir);
    fs.rmSync(stagingDir, { recursive: true, force: true });

    return { projectDir: targetDir, components };
  } catch (error) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

export function installProject(
  request: InstallRequest,
  deps: ExecutorDeps = {},
): InstallResult {
  const { config } = request;
  validateProjectName(config.name);

  if (config.projectType === 'monorepo') {
    return installMonorepoProject(request, deps);
  }

  const stack = request.stack;
  if (!stack) {
    throw new Error('Stack obrigatória para projetos de app único');
  }

  const recipe = request.recipe ?? getInstallRecipe(stack);
  const parentDir = path.resolve(request.parentDir);
  const targetDir = path.join(parentDir, config.name);

  if (fs.existsSync(targetDir)) {
    throw new Error(`Destino já existe: ${targetDir}`);
  }

  const runCommand =
    deps.runCommand ??
    ((spec: CommandSpec, cwd: string) =>
      defaultRunCommand(spec, cwd, Boolean(deps.captureOutput)));
  const checker = deps.toolChecker ?? toolExists;
  const now = deps.now ?? (() => new Date());

  const requiredTools = [...recipe.tools];
  if (config.gitInit) requiredTools.push('git');

  const missing = requiredTools.filter((tool) => !checker(tool));
  if (missing.length > 0) {
    throw new PreflightError(missing);
  }
  deps.onEvent?.({ type: 'preflight', tools: requiredTools });

  const stagingDir = fs.mkdtempSync(path.join(parentDir, `.${config.name}.tmp-`));
  deps.onEvent?.({ type: 'staging', stagingDir });

  const stagedProjectDir = path.join(stagingDir, config.name);

  try {
    const recipeCtx: RecipeContext = {
      projectName: config.name,
      projectType: config.projectType,
      styling: config.styling,
      uiLibrary: config.uiLibrary,
      database: config.database,
      architecture: config.architecture,
      extras: config.extras,
    };
    const commands = recipe.buildCommands(recipeCtx);

    for (const spec of commands) {
      const cwd = spec.cwd === 'staging' ? stagingDir : stagedProjectDir;
      deps.onEvent?.({ type: 'command', spec, cwd });
      const status = runCommand(spec, cwd);
      if (status !== 0) {
        throw new Error(
          `Comando falhou (exit ${status}): ${formatCommand(spec)}`,
        );
      }
    }

    if (recipe.configure) {
      deps.onEvent?.({ type: 'configure', styling: config.styling });
      recipe.configure(stagedProjectDir, recipeCtx);
    }

    for (const spec of recipe.postConfigure?.(recipeCtx) ?? []) {
      deps.onEvent?.({ type: 'command', spec, cwd: stagedProjectDir });
      const status = runCommand(spec, stagedProjectDir);
      if (status !== 0) {
        throw new Error(
          `Comando falhou (exit ${status}): ${formatCommand(spec)}`,
        );
      }
    }

    const verifyPatterns = [
      ...recipe.verify,
      ...(config.styling ? (recipe.stylingVerify?.[config.styling] ?? []) : []),
      ...(recipe.uiLibraryVerify?.[config.uiLibrary] ?? []),
      ...(recipe.extraVerify?.(recipeCtx) ?? []),
    ];
    const missingFiles = verifyPatterns.filter(
      (pattern) => !matchesPattern(stagedProjectDir, pattern),
    );
    if (missingFiles.length > 0) {
      throw new Error(
        `Arquivos esperados não encontrados: ${missingFiles.join(', ')}`,
      );
    }
    deps.onEvent?.({ type: 'verify', files: verifyPatterns });

    if (!config.gitInit) {
      fs.rmSync(path.join(stagedProjectDir, '.git'), { recursive: true, force: true });
    }

    const components = buildSelection(stack, config.projectType, config.extras);
    writeOverlay(
      stagedProjectDir,
      config,
      stackLabelFor(stack),
      stack.language.id,
      stack.framework?.id ?? null,
      recipe,
      verifyPatterns,
      components,
      now(),
    );
    deps.onEvent?.({ type: 'overlay' });
    const extraFiles = renderProjectExtras(stagedProjectDir, config, stack);
    deps.onEvent?.({ type: 'extras', files: extraFiles });
    deps.onEvent?.({ type: 'harnesses', ids: config.harnesses });
    renderHarnesses(stagedProjectDir, config.harnesses, components);

    if (
      stack.language.id === 'ts' &&
      fs.existsSync(path.join(stagedProjectDir, 'pnpm-lock.yaml'))
    ) {
      const installSpec: CommandSpec = {
        command: 'pnpm',
        args: ['install'],
        cwd: 'project',
      };
      deps.onEvent?.({ type: 'command', spec: installSpec, cwd: stagedProjectDir });
      const status = runCommand(installSpec, stagedProjectDir);
      if (status !== 0) {
        throw new Error(
          `Sincronização do lockfile falhou (exit ${status}): ${formatCommand(installSpec)}`,
        );
      }
    }

    if (deps.runSmoke) {
      for (const spec of recipe.smoke ?? []) {
        deps.onEvent?.({ type: 'smoke', spec });
        const cwd = spec.cwd === 'staging' ? stagingDir : stagedProjectDir;
        const status = runCommand(spec, cwd);
        if (status !== 0) {
          throw new Error(
            `Smoke check falhou (exit ${status}): ${formatCommand(spec)}`,
          );
        }
      }
      cleanBuildArtifacts(stagedProjectDir);
    }

    if (config.gitInit) {
      deps.onEvent?.({ type: 'git' });
      const status = runCommand(
        { command: 'git', args: ['init', '--quiet'], cwd: 'project' },
        stagedProjectDir,
      );
      if (status !== 0) {
        throw new Error('git init falhou');
      }
    }

    if (fs.existsSync(targetDir)) {
      throw new Error(`Destino já existe: ${targetDir}`);
    }
    deps.onEvent?.({ type: 'move', targetDir });
    fs.renameSync(stagedProjectDir, targetDir);
    fs.rmSync(stagingDir, { recursive: true, force: true });

    return {
      projectDir: targetDir,
      stack,
      components,
    };
  } catch (error) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw error;
  }
}
