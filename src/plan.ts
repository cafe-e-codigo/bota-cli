import {
  architectureLabelFor,
  databaseLabelFor,
  extraLabelFor,
  getProjectType,
  parseStackKey,
  stackLabelFor,
  stylingLabelFor,
  uiLibraryLabelFor,
} from './catalog.js';
import { assertDatabaseSupported } from './compatibility.js';
import { DEFAULT_HARNESSES } from './harnesses.js';
import { formatCommand, getInstallRecipe } from './recipes.js';
import { buildSelection } from './selection.js';
import type {
  ArchitectureId,
  CommandSpec,
  DatabaseId,
  ExtraId,
  InstallRecipe,
  ProjectTypeId,
  SelectedComponents,
  StackSelection,
  StylingId,
  UiLibraryId,
} from './types.js';

export interface PlannedCommand {
  command: string;
  args: string[];
  cwd: 'staging' | 'project';
  display: string;
}

export interface PlanApp {
  id: 'api' | 'web';
  path: 'apps/api' | 'apps/web';
  stackKey: string;
  stack: string;
  commands: PlannedCommand[];
  verify: string[];
  smoke: PlannedCommand[];
  components: SelectedComponents;
}

export interface NewPlan {
  project: {
    name: string;
    description: string;
    projectType: ProjectTypeId;
    projectTypeLabel: string;
    styling: StylingId | null;
    stylingLabel: string | null;
    uiLibrary: UiLibraryId;
    uiLibraryLabel: string;
    database: DatabaseId;
    databaseLabel: string;
    architecture: ArchitectureId;
    architectureLabel: string;
    extras: ExtraId[];
    extrasLabels: string[];
    harnesses: string[];
    stackKey: string;
    stack: string;
    gitInit: boolean;
    internalLanguage: string;
    externalLanguage: string;
    referenceSystem: string;
    parityDocument: string;
  };
  apps?: PlanApp[];
  recipe: {
    tools: string[];
    verify: string[];
    smoke: PlannedCommand[];
  };
  commands: PlannedCommand[];
  components: SelectedComponents;
}

export interface PlanInput {
  name: string;
  description: string;
  stackKey?: string;
  backendStack?: string;
  frontendStack?: string;
  projectType?: ProjectTypeId;
  styling?: StylingId | null;
  uiLibrary?: UiLibraryId;
  database?: DatabaseId;
  architecture?: ArchitectureId;
  extras?: ExtraId[];
  harnesses?: string[];
  gitInit: boolean;
  internalLanguage?: string;
  externalLanguage?: string;
  referenceSystem?: string;
  parityDocument?: string;
}

export interface BuiltApp {
  id: 'api' | 'web';
  path: 'apps/api' | 'apps/web';
  stack: StackSelection;
  recipe: InstallRecipe;
  components: SelectedComponents;
  projectType: 'api' | 'web';
  styling: StylingId | null;
}

export interface BuiltPlan {
  plan: NewPlan;
  stack?: StackSelection;
  recipe?: InstallRecipe;
  apps?: BuiltApp[];
}

function toPlanned(spec: CommandSpec): PlannedCommand {
  return {
    command: spec.command,
    args: spec.args,
    cwd: spec.cwd,
    display: formatCommand(spec),
  };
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

export function buildNewPlan(input: PlanInput): BuiltPlan {
  const projectType = input.projectType ?? 'api';
  const projectTypeInfo = getProjectType(projectType);
  const styling: StylingId | null =
    projectType === 'web' || projectType === 'monorepo'
      ? (input.styling ?? 'tailwind')
      : null;
  if (
    projectType !== 'web' &&
    projectType !== 'monorepo' &&
    input.styling
  ) {
    throw new Error('Estilização só se aplica a projetos com frontend');
  }

  const harnesses = input.harnesses ?? DEFAULT_HARNESSES;
  const uiLibrary: UiLibraryId = input.uiLibrary ?? 'none';
  const database: DatabaseId = input.database ?? 'none';
  const architecture: ArchitectureId = input.architecture ?? 'clean';
  const extras: ExtraId[] = input.extras ?? [];
  const internalLanguage = input.internalLanguage ?? 'en';
  const externalLanguage = input.externalLanguage ?? 'pt-BR';
  const referenceSystem = input.referenceSystem ?? 'nenhum';
  const parityDocument = input.parityDocument ?? 'nenhum';

  if (projectType === 'monorepo') {
    if (!input.backendStack || !input.frontendStack) {
      throw new Error('Monorepo exige backendStack e frontendStack');
    }

    const apiStack = parseStackKey(input.backendStack, 'api');
    const webStack = parseStackKey(input.frontendStack, 'web');
    assertDatabaseSupported(apiStack, 'api', database, extras);
    const apiRecipe = getInstallRecipe(apiStack);
    const webRecipe = getInstallRecipe(webStack);
    const recipeExtras = extras.filter((extra) => extra !== 'docker');

    const apiComponents = buildSelection(apiStack, 'api', extras, database);
    const webComponents = buildSelection(webStack, 'web', extras, 'none');

    if (uiLibrary !== 'none') {
      if (styling !== 'tailwind') {
        throw new Error('shadcn/ui exige Tailwind CSS');
      }
      if (!['react', 'next'].includes(webStack.framework?.id ?? '')) {
        throw new Error(
          'shadcn/ui está disponível apenas para React + Vite e Next.js neste recorte',
        );
      }
    }

    const apiContext = {
      projectName: 'api',
      projectType: 'api' as const,
      styling: null,
      uiLibrary: 'none' as const,
      database,
      architecture,
      extras: recipeExtras,
    };
    const webContext = {
      projectName: 'web',
      projectType: 'web' as const,
      styling,
      uiLibrary,
      database: 'none' as const,
      architecture,
      extras: recipeExtras,
    };

    const apiVerify = [
      ...apiRecipe.verify,
      ...(apiRecipe.stylingVerify?.['standard'] ?? []),
      ...(apiRecipe.extraVerify?.(apiContext) ?? []),
    ];
    const webVerify = [
      ...webRecipe.verify,
      ...(styling ? (webRecipe.stylingVerify?.[styling] ?? []) : []),
      ...(webRecipe.uiLibraryVerify?.[uiLibrary] ?? []),
      ...(webRecipe.extraVerify?.(webContext) ?? []),
    ];

    const apiLabel = stackLabelFor(apiStack);
    const webLabel = stackLabelFor(webStack);

    const apps: PlanApp[] = [
      {
        id: 'api',
        path: 'apps/api',
        stackKey: input.backendStack,
        stack: apiLabel,
        commands: [
          ...apiRecipe.buildCommands(apiContext),
          ...(apiRecipe.postConfigure?.(apiContext) ?? []),
        ].map(toPlanned),
        verify: apiVerify,
        smoke: (apiRecipe.smoke ?? []).map(toPlanned),
        components: apiComponents,
      },
      {
        id: 'web',
        path: 'apps/web',
        stackKey: input.frontendStack,
        stack: webLabel,
        commands: [
          ...webRecipe.buildCommands(webContext),
          ...(webRecipe.postConfigure?.(webContext) ?? []),
        ].map(toPlanned),
        verify: webVerify,
        smoke: (webRecipe.smoke ?? []).map(toPlanned),
        components: webComponents,
      },
    ];

    const components = mergeComponents([apiComponents, webComponents]);
    const tools = [...new Set([...apiRecipe.tools, ...webRecipe.tools])];

    const plan: NewPlan = {
      project: {
        name: input.name,
        description: input.description,
        projectType,
        projectTypeLabel: projectTypeInfo.label,
        styling,
        stylingLabel: styling ? stylingLabelFor(styling) : null,
        uiLibrary,
        uiLibraryLabel: uiLibraryLabelFor(uiLibrary),
        database,
        databaseLabel: databaseLabelFor(database),
        architecture,
        architectureLabel: architectureLabelFor(architecture),
        extras,
        extrasLabels: extras.map((extra) => extraLabelFor(extra)),
        harnesses,
        stackKey: input.backendStack,
        stack: `apps/api: ${apiLabel} | apps/web: ${webLabel}`,
        gitInit: input.gitInit,
        internalLanguage,
        externalLanguage,
        referenceSystem,
        parityDocument,
      },
      apps,
      recipe: {
        tools,
        verify: [],
        smoke: [],
      },
      commands: [],
      components,
    };

    const builtApps: BuiltApp[] = [
      {
        id: 'api',
        path: 'apps/api',
        stack: apiStack,
        recipe: apiRecipe,
        components: apiComponents,
        projectType: 'api',
        styling: null,
      },
      {
        id: 'web',
        path: 'apps/web',
        stack: webStack,
        recipe: webRecipe,
        components: webComponents,
        projectType: 'web',
        styling,
      },
    ];

    return { plan, apps: builtApps };
  }

  if (!input.stackKey) {
    throw new Error('Stack não informada');
  }

  const stack = parseStackKey(input.stackKey, projectType);
  assertDatabaseSupported(stack, projectType, database, extras);
  if (uiLibrary !== 'none') {
    if (projectType !== 'web' || styling !== 'tailwind') {
      throw new Error('shadcn/ui exige projeto Frontend com Tailwind CSS');
    }
    if (!['react', 'next'].includes(stack.framework?.id ?? '')) {
      throw new Error(
        'shadcn/ui está disponível apenas para React + Vite e Next.js neste recorte',
      );
    }
  }

  const recipe = getInstallRecipe(stack);
  const context = {
    projectName: input.name,
    projectType,
    styling,
    uiLibrary,
    database,
    architecture,
    extras,
  };

  const components = buildSelection(stack, projectType, extras, database);
  const commands = [
    ...recipe.buildCommands(context),
    ...(recipe.postConfigure?.(context) ?? []),
  ];
  const verify = [
    ...recipe.verify,
    ...(styling ? (recipe.stylingVerify?.[styling] ?? []) : []),
    ...(recipe.uiLibraryVerify?.[uiLibrary] ?? []),
    ...(recipe.extraVerify?.(context) ?? []),
  ];

  const plan: NewPlan = {
    project: {
      name: input.name,
      description: input.description,
      projectType,
      projectTypeLabel: projectTypeInfo.label,
      styling,
      stylingLabel: styling ? stylingLabelFor(styling) : null,
      uiLibrary,
      uiLibraryLabel: uiLibraryLabelFor(uiLibrary),
      database,
      databaseLabel: databaseLabelFor(database),
      architecture,
      architectureLabel: architectureLabelFor(architecture),
      extras,
      extrasLabels: extras.map((extra) => extraLabelFor(extra)),
      harnesses,
      stackKey: input.stackKey,
      stack: stackLabelFor(stack),
      gitInit: input.gitInit,
      internalLanguage,
      externalLanguage,
      referenceSystem,
      parityDocument,
    },
    recipe: {
      tools: recipe.tools,
      verify,
      smoke: (recipe.smoke ?? []).map(toPlanned),
    },
    commands: commands.map(toPlanned),
    components,
  };

  return { plan, stack, recipe };
}
