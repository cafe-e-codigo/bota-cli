import type {
  ArchitectureId,
  DatabaseId,
  ExtraId,
  Framework,
  Language,
  ProjectType,
  ProjectTypeId,
  StackSelection,
  StylingId,
  UiLibraryId,
} from './types.js';

export const projectTypes: ProjectType[] = [
  { id: 'api', label: 'Backend (API)' },
  { id: 'web', label: 'Frontend (Web)' },
  { id: 'monorepo', label: 'Monorepo (frontend + backend)' },
  { id: 'cli', label: 'CLI' },
  { id: 'lib', label: 'Biblioteca' },
  { id: 'docs', label: 'Documentação' },
];

export const languages: Language[] = [
  {
    id: 'ts',
    label: 'TypeScript + Node',
    packageManager: 'pnpm',
    noneLabel: 'nenhum framework',
    projectTypes: ['api', 'web', 'cli', 'lib'],
  },
  {
    id: 'php',
    label: 'PHP',
    packageManager: 'composer',
    noneLabel: 'nenhum framework',
    projectTypes: ['api'],
  },
  {
    id: 'python',
    label: 'Python',
    packageManager: 'uv',
    noneLabel: 'nenhum framework',
    projectTypes: ['api', 'cli', 'lib'],
  },
  {
    id: 'go',
    label: 'Go',
    packageManager: 'go',
    noneLabel: 'nenhum framework',
    projectTypes: ['cli', 'lib'],
  },
  {
    id: 'rust',
    label: 'Rust',
    packageManager: 'cargo',
    noneLabel: 'nenhum framework',
    projectTypes: ['cli', 'lib'],
  },
  {
    id: 'markdown',
    label: 'Markdown / Docs',
    packageManager: '',
    noneLabel: 'somente Markdown',
    projectTypes: ['docs'],
  },
];

export const frameworks: Framework[] = [
  { id: 'nest', label: 'NestJS', languageId: 'ts', projectTypes: ['api'] },
  { id: 'fastify', label: 'Fastify', languageId: 'ts', projectTypes: ['api'] },
  { id: 'react', label: 'React + Vite', languageId: 'ts', projectTypes: ['web'] },
  { id: 'vue', label: 'Vue + Vite', languageId: 'ts', projectTypes: ['web'] },
  { id: 'angular', label: 'Angular', languageId: 'ts', projectTypes: ['web'] },
  { id: 'next', label: 'Next.js', languageId: 'ts', projectTypes: ['web'] },
  { id: 'nuxt', label: 'Nuxt', languageId: 'ts', projectTypes: ['web'] },
  { id: 'laravel', label: 'Laravel', languageId: 'php', projectTypes: ['api'] },
  { id: 'symfony', label: 'Symfony', languageId: 'php', projectTypes: ['api'] },
  { id: 'fastapi', label: 'FastAPI', languageId: 'python', projectTypes: ['api'] },
  { id: 'django', label: 'Django', languageId: 'python', projectTypes: ['api'] },
];

export const stylingLabels: Record<StylingId, string> = {
  tailwind: 'Tailwind CSS',
  standard: 'CSS padrão do framework',
};

export const uiLibraryLabels: Record<UiLibraryId, string> = {
  none: 'nenhuma',
  shadcn: 'shadcn/ui',
};

export const databaseLabels: Record<DatabaseId, string> = {
  none: 'nenhum',
  postgres: 'PostgreSQL',
  sqlite: 'SQLite',
  mongo: 'MongoDB',
};

export const architectureLabels: Record<ArchitectureId, string> = {
  simple: 'simples',
  layered: 'em camadas',
  clean: 'Clean Architecture + Hexagonal',
  ddd: 'DDD',
};

export const extraLabels: Record<ExtraId, string> = {
  docker: 'Docker (Dockerfile + docker-compose)',
  ci: 'CI (GitHub Actions)',
  'integration-tests': 'testes de integração',
  'ui-ux': 'UI/UX',
  'security-asvs': 'segurança/ASVS',
};

export function stylingLabelFor(styling: StylingId): string {
  return stylingLabels[styling];
}

export function uiLibraryLabelFor(uiLibrary: UiLibraryId): string {
  return uiLibraryLabels[uiLibrary];
}

export function databaseLabelFor(database: DatabaseId): string {
  return databaseLabels[database];
}

export function architectureLabelFor(architecture: ArchitectureId): string {
  return architectureLabels[architecture];
}

export function extraLabelFor(extra: ExtraId): string {
  return extraLabels[extra];
}

export function getProjectType(id: ProjectTypeId): ProjectType {
  const type = projectTypes.find((item) => item.id === id);
  if (!type) throw new Error(`Tipo de projeto não suportado: ${id}`);
  return type;
}

export function languagesForProjectType(projectType: ProjectTypeId): Language[] {
  return languages.filter((language) => language.projectTypes.includes(projectType));
}

export function frameworksFor(
  languageId: string,
  projectType: ProjectTypeId,
): Framework[] {
  return frameworks.filter(
    (framework) =>
      framework.languageId === languageId &&
      framework.projectTypes.includes(projectType),
  );
}

export function stackKeyFor(
  languageId: string,
  frameworkId: string | null,
): string {
  return `${languageId}::${frameworkId ?? 'nenhum'}`;
}

export function defaultStackKey(projectType: ProjectTypeId): string {
  if (projectType === 'api') return stackKeyFor('ts', 'nest');
  if (projectType === 'web') return stackKeyFor('ts', 'react');
  if (projectType === 'cli' || projectType === 'lib') {
    return stackKeyFor('ts', null);
  }
  if (projectType === 'docs') return stackKeyFor('markdown', null);
  throw new Error(`Tipo de projeto não suportado: ${projectType}`);
}

export function inferProjectTypeForStack(
  stackKey: string,
): ProjectTypeId | undefined {
  const [, frameworkId] = stackKey.split('::');
  if (!frameworkId || frameworkId === 'nenhum') return 'api';
  const framework = frameworks.find((item) => item.id === frameworkId);
  const type = framework?.projectTypes[0];
  return type && (type === 'api' || type === 'web') ? type : undefined;
}

export function parseStackKey(
  stackKey: string,
  projectType: ProjectTypeId = 'api',
): StackSelection {
  const [languageId, frameworkId] = stackKey.split('::');
  if (!languageId) throw new Error(`Stack inválida: ${stackKey}`);

  const language = languages.find((item) => item.id === languageId);
  if (!language) throw new Error(`Linguagem não encontrada: ${languageId}`);
  if (!language.projectTypes.includes(projectType)) {
    throw new Error(
      `Linguagem ${language.label} não está disponível para o tipo ${projectType}`,
    );
  }

  if (!frameworkId || frameworkId === 'nenhum') {
    if (projectType === 'web') {
      throw new Error('Aplicação web exige um framework front-end');
    }
    return { language, framework: null };
  }

  const framework = frameworks.find(
    (item) => item.id === frameworkId && item.languageId === languageId,
  );
  if (!framework) {
    throw new Error(`Framework não encontrado para ${languageId}: ${frameworkId}`);
  }
  if (!framework.projectTypes.includes(projectType)) {
    throw new Error(
      `Framework ${framework.label} não está disponível para o tipo ${projectType}`,
    );
  }

  return { language, framework };
}

export function stackLabelFor(
  stack: StackSelection,
  separator = ' · ',
): string {
  return stack.framework
    ? `${stack.language.label}${separator}${stack.framework.label}`
    : `${stack.language.label}${separator}${stack.language.noneLabel}`;
}
