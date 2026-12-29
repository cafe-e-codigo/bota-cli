import {
  architectureLabels,
  databaseLabels,
  defaultStackKey,
  extraLabels,
  frameworksFor,
  getProjectType,
  inferProjectTypeForStack,
  languagesForProjectType,
  parseStackKey,
  projectTypes,
  stackKeyFor,
  stylingLabelFor,
  uiLibraryLabels,
} from './catalog.js';
import { supportedDatabasesFor } from './compatibility.js';
import {
  installProject,
  PreflightError,
  validateProjectName,
  type ExecutorDeps,
  type InstallEvent,
  type InstallRequest,
} from './installer.js';
import {
  DEFAULT_HARNESSES,
  getHarness,
  harnesses as HARNESSES,
} from './harnesses.js';
import { buildNewPlan, type NewPlan } from './plan.js';
import { formatCommand } from './recipes.js';
import { coreAgents, coreSkills } from './selection.js';
import { Tui, type MenuEntry } from './tui.js';
import type {
  ArchitectureId,
  DatabaseId,
  ExtraId,
  ProjectConfig,
  ProjectTypeId,
  StylingId,
  UiLibraryId,
} from './types.js';

export interface WizardOptions {
  plain?: boolean;
  noColor?: boolean;
  dryRun?: boolean;
  name?: string;
  description?: string;
  internalLanguage?: string;
  externalLanguage?: string;
  referenceSystem?: string;
  parityDocument?: string;
  stack?: string;
  type?: ProjectTypeId;
  backendStack?: string;
  frontendStack?: string;
  styling?: StylingId;
  uiLibrary?: UiLibraryId;
  database?: DatabaseId;
  architecture?: ArchitectureId;
  extras?: ExtraId[];
  harnesses?: string[];
  gitInit?: boolean;
  yes?: boolean;
  json?: boolean;
  smoke?: boolean;
}

export interface WizardUi {
  header(): void;
  ask(message: string, defaultValue?: string): Promise<string>;
  select<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T,
  ): Promise<T>;
  multiselect<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T[],
  ): Promise<T[]>;
  close(): void;
  step(text: string): void;
  ok(text: string): void;
  bold(text: string): string;
  dim(text: string): string;
  cyan(text: string): string;
  red(text: string): string;
  readonly separator: string;
}

export interface WizardDeps {
  ui?: WizardUi;
  cwd?: string;
  installProjectImpl?: typeof installProject;
  now?: () => Date;
}

export interface WizardResult {
  exitCode: number;
  cancelled?: boolean;
  projectDir?: string;
  plan?: NewPlan;
}

const ALL_EXTRAS: ExtraId[] = [
  'docker',
  'ci',
  'integration-tests',
  'ui-ux',
  'security-asvs',
];

function allowedExtras(projectType: ProjectTypeId): ExtraId[] {
  if (
    projectType === 'api' ||
    projectType === 'web' ||
    projectType === 'monorepo'
  ) {
    return ALL_EXTRAS;
  }
  return ALL_EXTRAS.filter((extra) => extra !== 'docker');
}

function defaultExtras(projectType: ProjectTypeId): ExtraId[] {
  if (
    projectType === 'api' ||
    projectType === 'web' ||
    projectType === 'monorepo'
  ) {
    return ['docker', 'ci'];
  }
  return ['ci'];
}

function wrapWords(text: string, width = 72): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= width) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

function printList(label: string, items: string[]): void {
  if (items.length === 0) {
    console.log(`    ${label}: nenhum`);
    return;
  }
  const lines = wrapWords(items.join(', '));
  console.log(`    ${label}: ${lines[0] ?? ''}`);
  for (let i = 1; i < lines.length; i++) {
    console.log(`      ${lines[i] ?? ''}`);
  }
}

function stackEntries(ui: WizardUi, projectType: ProjectTypeId): MenuEntry<string>[] {
  const entries: MenuEntry<string>[] = [];

  for (const language of languagesForProjectType(projectType)) {
    entries.push({
      type: 'group',
      label: `${language.label}${ui.separator}${language.packageManager}`,
    });

    for (const framework of frameworksFor(language.id, projectType)) {
      entries.push({
        type: 'option',
        value: stackKeyFor(language.id, framework.id),
        label: framework.label,
        answerLabel: `${language.label}${ui.separator}${framework.label}`,
      });
    }

    if (projectType !== 'web') {
      entries.push({
        type: 'option',
        value: stackKeyFor(language.id, null),
        label: language.noneLabel,
        answerLabel: `${language.label}${ui.separator}${language.noneLabel}`,
      });
    }
  }

  return entries;
}

function printPlan(ui: WizardUi, plan: NewPlan): void {
  console.log('');
  console.log(`  ${ui.bold('Resumo do projeto')}`);
  console.log(`    projeto:     ${plan.project.name}`);
  console.log(`    descrição:   ${plan.project.description}`);
  console.log(`    tipo:        ${plan.project.projectTypeLabel}`);
  console.log(`    stack:       ${plan.project.stack}`);
  console.log(`    banco:       ${plan.project.databaseLabel}`);
  console.log(`    arquitetura: ${plan.project.architectureLabel}`);
  console.log(`    idioma interno: ${plan.project.internalLanguage}`);
  console.log(`    idioma externo: ${plan.project.externalLanguage}`);
  console.log(`    referência/paridade: ${plan.project.referenceSystem}`);
  console.log(`    documento de paridade: ${plan.project.parityDocument}`);
  if (
    plan.project.projectType === 'web' ||
    plan.project.projectType === 'monorepo'
  ) {
    console.log(`    estilização: ${plan.project.stylingLabel ?? 'não se aplica'}`);
    console.log(`    biblioteca UI: ${plan.project.uiLibraryLabel}`);
  }
  console.log(
    `    extras:      ${plan.project.extrasLabels.length ? plan.project.extrasLabels.join(', ') : 'nenhum'}`,
  );
  console.log(
    `    harnesses:   ${plan.project.harnesses.length ? plan.project.harnesses.join(', ') : 'nenhum'}`,
  );
  console.log(`    git init:    ${plan.project.gitInit ? 'sim' : 'não'}`);
  console.log('');
  console.log(`  ${ui.bold('Instalação e verificação')}`);
  console.log(
    `    pré-requisitos: ${plan.recipe.tools.length > 0 ? plan.recipe.tools.join(', ') : 'nenhum'}`,
  );

  if (plan.apps && plan.apps.length > 0) {
    for (const app of plan.apps) {
      console.log('');
      console.log(`    ${ui.bold(app.path)} — ${app.stack}`);
      for (const command of app.commands) {
        console.log(`      comando: ${command.display}`);
      }
      console.log(`      validar: ${app.verify.join(', ')}`);
      for (const smoke of app.smoke) {
        console.log(`      smoke:   ${smoke.display}`);
      }
    }
  } else {
    for (const command of plan.commands) {
      const lines = wrapWords(command.display, 64);
      console.log(`    comando:        ${lines[0] ?? ''}`);
      for (let i = 1; i < lines.length; i++) {
        console.log(`                    ${lines[i] ?? ''}`);
      }
    }

    console.log(`    validar:        ${plan.recipe.verify.join(', ')}`);
    for (const smoke of plan.recipe.smoke) {
      console.log(`    smoke:          ${smoke.display}`);
    }
  }
  console.log(
    `    ${ui.dim('staging isolado; se a receita falhar, o projeto parcial é descartado')}`,
  );
  console.log('');
  console.log(`  ${ui.bold('Skills e agentes que serão incluídos')}`);
  printList('skills core', coreSkills);
  printList('skills da stack', plan.components.stackSkills);
  printList('agentes', plan.components.agents);
  console.log('');
}

function printEvent(ui: WizardUi, event: InstallEvent): void {
  switch (event.type) {
    case 'preflight':
      ui.step(
        `Checando pré-requisitos: ${event.tools.length > 0 ? event.tools.join(', ') : 'nenhum'}`,
      );
      break;
    case 'staging':
      ui.step('Criando diretório de staging isolado');
      break;
    case 'command':
      ui.step(`Executando: ${formatCommand(event.spec)}`);
      break;
    case 'verify':
      ui.step(`Validando arquivos esperados: ${event.files.join(', ')}`);
      break;
    case 'configure':
      ui.step(
        `Aplicando estilização: ${
          event.styling ? stylingLabelFor(event.styling) : 'configuração do framework'
        }`,
      );
      break;
    case 'overlay':
      ui.step('Aplicando overlay: AGENTS.md, .bota/project.json e .bota/kit/');
      break;
    case 'extras':
      ui.step(
        `Gerando extras: ${event.files.length > 0 ? event.files.join(', ') : 'nenhum'}`,
      );
      break;
    case 'harnesses':
      ui.step(
        `Renderizando harnesses: ${event.ids.length ? event.ids.join(', ') : 'nenhum'}`,
      );
      break;
    case 'smoke':
      ui.step(`Rodando smoke check: ${formatCommand(event.spec)}`);
      break;
    case 'git':
      ui.step('Inicializando repositório git');
      break;
    case 'move':
      ui.step(`Promovendo staging para ${event.targetDir}`);
      break;
  }
}

function validateProvidedName(name: string): string | null {
  try {
    validateProjectName(name);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function runJsonWizard(
  options: WizardOptions,
  deps: WizardDeps,
): Promise<WizardResult> {
  const fail = (message: string): WizardResult => {
    console.log(JSON.stringify({ ok: false, error: message }, null, 2));
    return { exitCode: 1 };
  };

  if (!options.name) return fail('Missing --name');
  const nameError = validateProvidedName(options.name);
  if (nameError) return fail(nameError);

  const projectType: ProjectTypeId =
    options.type ??
    (options.backendStack || options.frontendStack
      ? 'monorepo'
      : options.stack
        ? inferProjectTypeForStack(options.stack)
        : undefined) ??
    'api';

  if (projectType === 'monorepo') {
    if (!options.backendStack || !options.frontendStack) {
      return fail('Missing --backend-stack or --frontend-stack');
    }
  } else if (!options.stack) {
    return fail('Missing --stack');
  }

  const description = options.description ?? 'API';
  const internalLanguage = options.internalLanguage ?? 'en';
  const externalLanguage = options.externalLanguage ?? 'pt-BR';
  const referenceSystem = options.referenceSystem ?? 'nenhum';
  const parityDocument = options.parityDocument ?? 'nenhum';
  const styling: StylingId | null =
    projectType === 'web' || projectType === 'monorepo'
      ? (options.styling ?? 'tailwind')
      : null;
  if (options.uiLibrary === 'shadcn') {
    const frontendStackForUi =
      projectType === 'monorepo' ? options.frontendStack : options.stack;
    let uiSupported = false;
    if (
      (projectType === 'web' || projectType === 'monorepo') &&
      styling === 'tailwind' &&
      frontendStackForUi
    ) {
      try {
        const frameworkId = parseStackKey(frontendStackForUi, 'web').framework?.id;
        uiSupported = ['react', 'next'].includes(frameworkId ?? '');
      } catch {
        uiSupported = false;
      }
    }
    if (!uiSupported) {
      return fail(
        'shadcn/ui está disponível apenas para React + Vite e Next.js com Tailwind CSS',
      );
    }
  }
  const uiLibrary: UiLibraryId = options.uiLibrary ?? 'none';
  const database: DatabaseId =
    projectType === 'docs' ? 'none' : (options.database ?? 'none');
  const architecture: ArchitectureId =
    projectType === 'docs' ? 'simple' : (options.architecture ?? 'clean');
  const extras: ExtraId[] = options.extras ?? defaultExtras(projectType);
  const invalidExtras = extras.filter(
    (extra) => !allowedExtras(projectType).includes(extra),
  );
  if (invalidExtras.length > 0) {
    return fail(
      `Extras não permitidos para ${projectType}: ${invalidExtras.join(', ')}`,
    );
  }
  const harnesses = options.harnesses ?? DEFAULT_HARNESSES;
  for (const harnessId of harnesses) {
    try {
      getHarness(harnessId);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  }
  const gitInit = options.gitInit ?? true;
  const config: ProjectConfig = {
    name: options.name,
    description,
    stackKey: options.stack ?? options.backendStack ?? '',
    projectType,
    styling,
    uiLibrary,
    database,
    architecture,
    extras,
    harnesses,
    gitInit,
    internalLanguage,
    externalLanguage,
    referenceSystem,
    parityDocument,
    ...(projectType === 'monorepo'
      ? {
          monorepo: {
            apiStackKey: options.backendStack as string,
            webStackKey: options.frontendStack as string,
          },
        }
      : {}),
  };

  let built;
  try {
    built = buildNewPlan({
      name: config.name,
      description: config.description,
      stackKey: config.stackKey,
      backendStack: options.backendStack,
      frontendStack: options.frontendStack,
      projectType: config.projectType,
      styling: config.styling,
      uiLibrary: config.uiLibrary,
      database: config.database,
      architecture: config.architecture,
      extras: config.extras,
      harnesses: config.harnesses,
      gitInit: config.gitInit,
      internalLanguage: config.internalLanguage,
      externalLanguage: config.externalLanguage,
      referenceSystem: config.referenceSystem,
      parityDocument: config.parityDocument,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }

  if (options.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, plan: built.plan }, null, 2));
    return { exitCode: 0, plan: built.plan };
  }

  const installImpl = deps.installProjectImpl ?? installProject;
  try {
    const installDeps: ExecutorDeps = {
      captureOutput: true,
      now: deps.now,
      runSmoke: options.smoke,
    };

    const result = installImpl(
      {
        parentDir: deps.cwd ?? process.cwd(),
        config,
        stack: built.stack,
        recipe: built.recipe,
      },
      installDeps,
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          projectDir: result.projectDir,
          stack: built.plan.project.stack,
          components: result.components,
          plan: built.plan,
        },
        null,
        2,
      ),
    );
    return { exitCode: 0, projectDir: result.projectDir, plan: built.plan };
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export async function runNewWizard(
  options: WizardOptions = {},
  deps: WizardDeps = {},
): Promise<WizardResult> {
  if (options.json) {
    return runJsonWizard(options, deps);
  }

  const ui: WizardUi = deps.ui ?? new Tui({ plain: options.plain, noColor: options.noColor });
  const installImpl = deps.installProjectImpl ?? installProject;
  const cwd = deps.cwd ?? process.cwd();

  try {
    ui.header();

    // O header é sempre impresso pelo Tui; a UI falsa decide o que fazer.
    let name: string;
    if (options.name !== undefined) {
      const error = validateProvidedName(options.name);
      if (error) {
        console.error(`  ${ui.red('!')} ${error}`);
        return { exitCode: 1 };
      }
      name = options.name;
    } else {
      while (true) {
        name = await ui.ask('Nome do projeto', 'meu-projeto');
        const error = validateProvidedName(name);
        if (!error) break;
        console.log(`  ${ui.red('!')} ${error}`);
      }
    }

    const description =
      options.description ?? (options.yes ? 'API' : await ui.ask('Descrição em uma linha', 'API'));

    const internalLanguage =
      options.internalLanguage ??
      (options.yes
        ? 'en'
        : await ui.ask('Idioma dos nomes internos (código)', 'en'));
    const externalLanguage =
      options.externalLanguage ??
      (options.yes
        ? 'pt-BR'
        : await ui.ask('Idioma do contrato externo (rotas, JSON, UI)', 'pt-BR'));
    const referenceSystem =
      options.referenceSystem ??
      (options.yes
        ? 'nenhum'
        : await ui.ask('Sistema de referência/paridade', 'nenhum'));
    const parityDocument =
      options.parityDocument ??
      (options.yes
        ? 'nenhum'
        : await ui.ask('Documento que manda em conflito de paridade', 'nenhum'));

    let projectType: ProjectTypeId;
    if (options.type !== undefined) {
      try {
        getProjectType(options.type);
        projectType = options.type;
      } catch (error) {
        console.error(
          `  ${ui.red('!')} ${error instanceof Error ? error.message : String(error)}`,
        );
        return { exitCode: 1 };
      }
    } else if (options.stack !== undefined) {
      projectType = inferProjectTypeForStack(options.stack) ?? 'api';
    } else if (options.yes) {
      projectType = 'api';
    } else {
      projectType = await ui.select<ProjectTypeId>(
        'Estrutura do projeto',
        projectTypes.map((type) => ({
          type: 'option' as const,
          value: type.id,
          label: type.label,
        })),
        'api',
      );
    }

    if (
      projectType !== 'web' &&
      projectType !== 'monorepo' &&
      options.styling !== undefined
    ) {
      console.error(
        `  ${ui.red('!')} Estilização só se aplica a projetos com frontend`,
      );
      return { exitCode: 1 };
    }

    let stackKey: string | undefined;
    let backendStack: string | undefined;
    let frontendStack: string | undefined;

    if (projectType === 'monorepo') {
      if (options.backendStack !== undefined) {
        backendStack = options.backendStack;
      } else if (options.yes) {
        backendStack = defaultStackKey('api');
      } else {
        backendStack = await ui.select(
          'Stack do backend (apps/api)',
          stackEntries(ui, 'api'),
          defaultStackKey('api'),
        );
      }

      if (options.frontendStack !== undefined) {
        frontendStack = options.frontendStack;
      } else if (options.yes) {
        frontendStack = defaultStackKey('web');
      } else {
        frontendStack = await ui.select(
          'Stack do frontend (apps/web)',
          stackEntries(ui, 'web'),
          defaultStackKey('web'),
        );
      }
    } else {
      stackKey =
        options.stack ??
        (await ui.select(
          'Stack (linguagem + framework)',
          stackEntries(ui, projectType),
          defaultStackKey(projectType),
        ));
    }

    let database: DatabaseId = 'none';
    if (projectType === 'api' || projectType === 'monorepo') {
      let dbStack;
      try {
        dbStack =
          projectType === 'monorepo'
            ? parseStackKey(backendStack as string, 'api')
            : parseStackKey(stackKey as string, projectType);
      } catch (error) {
        console.error(
          `  ${ui.red('!')} ${error instanceof Error ? error.message : String(error)}`,
        );
        return { exitCode: 1 };
      }
      const supportedDatabases = supportedDatabasesFor(
        dbStack,
        projectType === 'monorepo' ? 'api' : projectType,
      );
      if (options.database !== undefined) {
        if (!supportedDatabases.includes(options.database)) {
          console.error(
            `  ${ui.red('!')} Banco ${options.database} não é suportado para esta stack. Opções: ${supportedDatabases.join(', ')}`,
          );
          return { exitCode: 1 };
        }
        database = options.database;
      } else if (options.yes) {
        database = 'none';
      } else {
        database = await ui.select<DatabaseId>(
          'Banco de dados',
          supportedDatabases.map((id) => ({
            type: 'option' as const,
            value: id,
            label: databaseLabels[id],
          })),
          'none',
        );
      }
    } else if (options.database !== undefined && options.database !== 'none') {
      console.error(
        `  ${ui.red('!')} Banco de dados só se aplica a projetos Backend (API) ou Monorepo`,
      );
      return { exitCode: 1 };
    }

    let architecture: ArchitectureId = 'simple';
    if (projectType !== 'docs') {
      if (options.architecture !== undefined) {
        architecture = options.architecture;
      } else if (options.yes) {
        architecture = 'clean';
      } else {
        architecture = await ui.select<ArchitectureId>(
          'Arquitetura',
          (['simple', 'layered', 'clean', 'ddd'] as ArchitectureId[]).map((id) => ({
            type: 'option' as const,
            value: id,
            label: architectureLabels[id],
          })),
          'clean',
        );
      }
    }

    let styling: StylingId | null = null;
    if (projectType === 'web' || projectType === 'monorepo') {
      if (options.styling !== undefined) {
        styling = options.styling;
      } else if (options.yes) {
        styling = 'tailwind';
      } else {
        styling = await ui.select<StylingId>(
          'Estilização',
          [
            { type: 'option', value: 'tailwind', label: 'Tailwind CSS' },
            { type: 'option', value: 'standard', label: 'CSS padrão do framework' },
          ],
          'tailwind',
        );
      }
    }

    const frontendStackForUi =
      projectType === 'monorepo'
        ? frontendStack
        : projectType === 'web'
          ? stackKey
          : undefined;
    let uiSupported = false;
    if (
      (projectType === 'web' || projectType === 'monorepo') &&
      styling === 'tailwind' &&
      frontendStackForUi
    ) {
      try {
        const frameworkId = parseStackKey(frontendStackForUi, 'web').framework?.id;
        uiSupported = ['react', 'next'].includes(frameworkId ?? '');
      } catch {
        uiSupported = false;
      }
    }

    let uiLibrary: UiLibraryId = 'none';
    if (options.uiLibrary !== undefined) {
      if (options.uiLibrary === 'shadcn' && !uiSupported) {
        console.error(
          `  ${ui.red('!')} shadcn/ui está disponível apenas para React + Vite e Next.js com Tailwind CSS`,
        );
        return { exitCode: 1 };
      }
      uiLibrary = options.uiLibrary;
    } else if (options.yes) {
      uiLibrary = 'none';
    } else if (uiSupported) {
      uiLibrary = await ui.select<UiLibraryId>(
        'Biblioteca de UI',
        (['none', 'shadcn'] as UiLibraryId[]).map((id) => ({
          type: 'option' as const,
          value: id,
          label: uiLibraryLabels[id],
        })),
        'none',
      );
    }

    const allowed = allowedExtras(projectType);
    let extras: ExtraId[];
    if (options.extras !== undefined) {
      const invalidExtras = options.extras.filter((extra) => !allowed.includes(extra));
      if (invalidExtras.length > 0) {
        console.error(
          `  ${ui.red('!')} Extras não permitidos para ${projectType}: ${invalidExtras.join(', ')}`,
        );
        return { exitCode: 1 };
      }
      extras = options.extras;
    } else if (options.yes) {
      extras = defaultExtras(projectType);
    } else {
      extras = await ui.multiselect<ExtraId>(
        'Extras',
        allowed.map((id) => ({
          type: 'option' as const,
          value: id,
          label: extraLabels[id],
        })),
        defaultExtras(projectType),
      );
    }

    let harnessIds: string[];
    if (options.harnesses !== undefined) {
      try {
        for (const harnessId of options.harnesses) getHarness(harnessId);
      } catch (error) {
        console.error(
          `  ${ui.red('!')} ${error instanceof Error ? error.message : String(error)}`,
        );
        return { exitCode: 1 };
      }
      harnessIds = options.harnesses;
    } else if (options.yes) {
      harnessIds = DEFAULT_HARNESSES;
    } else {
      harnessIds = await ui.multiselect(
        'Harnesses (harness de agente a configurar)',
        HARNESSES.map((harness) => ({
          type: 'option' as const,
          value: harness.id,
          label: harness.fallback ? `${harness.label} (fallback)` : harness.label,
          answerLabel: harness.label,
        })),
        DEFAULT_HARNESSES,
      );
    }

    let built;
    try {
      built = buildNewPlan({
        name,
        description,
        stackKey,
        backendStack,
        frontendStack,
        projectType,
        styling,
        uiLibrary,
        database,
        architecture,
        extras,
        harnesses: harnessIds,
        gitInit: options.gitInit ?? true,
        internalLanguage,
        externalLanguage,
        referenceSystem,
        parityDocument,
      });
    } catch (error) {
      console.error(
        `  ${ui.red('!')} ${error instanceof Error ? error.message : String(error)}`,
      );
      return { exitCode: 1 };
    }

    const { plan, stack, recipe } = built;

    if (options.gitInit === undefined && !options.yes) {
      const gitAnswer = await ui.select(
        'Inicializar git?',
        [
          { type: 'option', value: 'yes', label: 'Sim' },
          { type: 'option', value: 'no', label: 'Não' },
        ],
        'yes',
      );
      plan.project.gitInit = gitAnswer === 'yes';
    }

    const config: ProjectConfig = {
      name,
      description,
      stackKey: stackKey ?? backendStack ?? '',
      projectType,
      styling,
      uiLibrary,
      database,
      architecture,
      extras,
      harnesses: harnessIds,
      gitInit: plan.project.gitInit,
      internalLanguage,
      externalLanguage,
      referenceSystem,
      parityDocument,
      ...(projectType === 'monorepo'
        ? {
            monorepo: {
              apiStackKey: backendStack as string,
              webStackKey: frontendStack as string,
            },
          }
        : {}),
    };

    printPlan(ui, plan);

    let confirmed = Boolean(options.yes);
    if (!confirmed) {
      const confirm = await ui.select(
        'Executar instalação e criar o projeto?',
        [
          { type: 'option', value: 'yes', label: 'Sim, instalar e criar' },
          { type: 'option', value: 'no', label: 'Não, cancelar' },
        ],
        'yes',
      );
      confirmed = confirm === 'yes';
    }

    if (!confirmed) {
      ui.close();
      console.log('\n  Cancelado. Nada foi criado.\n');
      return { exitCode: 0, cancelled: true, plan };
    }

    if (options.dryRun) {
      ui.close();
      console.log(
        `\n  ${ui.dim('Dry-run: nenhum comando foi executado e nada foi gravado.')}\n`,
      );
      return { exitCode: 0, plan };
    }

    ui.close();
    console.log('');

    const onEvent = (event: InstallEvent) => printEvent(ui, event);

    try {
      const result = installImpl(
        {
          parentDir: cwd,
          config,
          stack,
          recipe,
        },
        { onEvent, now: deps.now, runSmoke: options.smoke },
      );

      console.log('');
      ui.ok(`Projeto criado em ${result.projectDir}`);
      console.log('\n  Próximos passos:');
      console.log(`    ${ui.cyan(`cd ${name}`)}`);
      console.log(`    ${ui.cyan('cat AGENTS.md')}`);
      console.log('');
      return { exitCode: 0, projectDir: result.projectDir, plan };
    } catch (error) {
      console.error('');
      if (error instanceof PreflightError) {
        console.error(
          `  ${ui.red('!')} Pré-requisitos ausentes: ${error.missing.join(', ')}`,
        );
        console.error('    Instale as ferramentas ausentes e tente novamente.');
      } else {
        console.error(
          `  ${ui.red('!')} ${error instanceof Error ? error.message : String(error)}`,
        );
        console.error(
          '    O staging foi descartado; nenhum projeto parcial ficou no destino.',
        );
      }
      return { exitCode: 1, plan };
    }
  } finally {
    ui.close();
  }
}

export type { InstallRequest };
