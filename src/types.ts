export type ProjectTypeId = 'api' | 'web' | 'monorepo' | 'cli' | 'lib' | 'docs';
export type StylingId = 'tailwind' | 'standard';
export type DatabaseId = 'none' | 'postgres' | 'sqlite' | 'mongo';
export type UiLibraryId = 'none' | 'shadcn';
export type ArchitectureId = 'simple' | 'layered' | 'clean' | 'ddd';
export type ExtraId = 'docker' | 'ci' | 'integration-tests' | 'ui-ux' | 'security-asvs';

export interface ProjectType {
  id: ProjectTypeId;
  label: string;
}

export interface Language {
  id: string;
  label: string;
  packageManager: string;
  noneLabel: string;
  projectTypes: ProjectTypeId[];
}

export interface Framework {
  id: string;
  label: string;
  languageId: string;
  projectTypes: ProjectTypeId[];
}

export interface StackSelection {
  language: Language;
  framework: Framework | null;
}

export interface CommandSpec {
  command: string;
  args: string[];
  cwd: 'staging' | 'project';
}

export interface RecipeContext {
  projectName: string;
  projectType: ProjectTypeId;
  styling: StylingId | null;
  uiLibrary: UiLibraryId;
  database: DatabaseId;
  architecture: ArchitectureId;
  extras: ExtraId[];
}

export interface InstallRecipe {
  tools: string[];
  buildCommands(ctx: RecipeContext): CommandSpec[];
  verify: string[];
  stylingVerify?: Partial<Record<StylingId, string[]>>;
  uiLibraryVerify?: Partial<Record<UiLibraryId, string[]>>;
  extraVerify?: (ctx: RecipeContext) => string[];
  configure?: (projectDir: string, ctx: RecipeContext) => void;
  postConfigure?: (ctx: RecipeContext) => CommandSpec[];
  smoke?: CommandSpec[];
}

export interface MonorepoConfig {
  apiStackKey: string;
  webStackKey: string;
}

export interface ProjectConfig {
  name: string;
  description: string;
  stackKey: string;
  projectType: ProjectTypeId;
  styling: StylingId | null;
  uiLibrary: UiLibraryId;
  database: DatabaseId;
  architecture: ArchitectureId;
  extras: ExtraId[];
  harnesses: string[];
  gitInit: boolean;
  internalLanguage?: string;
  externalLanguage?: string;
  referenceSystem?: string;
  parityDocument?: string;
  monorepo?: MonorepoConfig;
}

export interface SelectedComponents {
  skills: string[];
  stackSkills: string[];
  agents: string[];
}
