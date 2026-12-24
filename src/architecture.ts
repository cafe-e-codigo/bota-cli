import fs from 'node:fs';
import path from 'node:path';
import { architectureLabelFor } from './catalog.js';
import type {
  ArchitectureId,
  ProjectTypeId,
  RecipeContext,
  StackSelection,
} from './types.js';

interface LayerPlan {
  base: string;
  layers: string[];
  packageDirs: boolean;
  readmeFiles: boolean;
}

function layerNames(
  architecture: ArchitectureId,
  projectType: ProjectTypeId,
  languageId: string,
): string[] {
  if (architecture === 'simple') return [];

  const uppercase = languageId === 'php';
  const clean = uppercase
    ? ['Domain', 'Application', 'Infrastructure', 'Presentation']
    : ['domain', 'application', 'infrastructure', 'presentation'];

  if (architecture === 'clean') return clean;

  if (architecture === 'layered') {
    if (projectType === 'web') {
      return uppercase
        ? ['Http/Controllers', 'Services', 'Repositories']
        : ['components', 'services', 'state'];
    }
    if (projectType === 'cli' || projectType === 'lib') {
      return uppercase
        ? ['Commands', 'Services', 'Repositories']
        : ['commands', 'services', 'adapters'];
    }
    return uppercase
      ? ['Http/Controllers', 'Services', 'Repositories']
      : ['controllers', 'services', 'repositories'];
  }

  if (architecture === 'ddd') {
    const d = uppercase ? 'Domain' : 'domain';
    const a = uppercase ? 'Application' : 'application';
    const i = uppercase ? 'Infrastructure' : 'infrastructure';
    const p = uppercase ? 'Presentation' : 'presentation';
    const contexts = uppercase ? 'Contexts' : 'contexts';
    const shared = uppercase ? 'Shared' : 'shared';
    const example = uppercase ? 'Example' : 'example';
    return [
      `${contexts}/${shared}/${d}`,
      `${contexts}/${shared}/${a}`,
      `${contexts}/${shared}/${i}`,
      `${contexts}/${example}/${d}`,
      `${contexts}/${example}/${a}`,
      `${contexts}/${example}/${i}`,
      `${contexts}/${example}/${p}`,
    ];
  }

  return [];
}

function planLayers(
  stack: StackSelection,
  projectType: ProjectTypeId,
  architecture: ArchitectureId,
): LayerPlan {
  const languageId = stack.language.id;
  const frameworkId = stack.framework?.id ?? '';
  const layers = layerNames(architecture, projectType, languageId);

  let base = 'src';
  if (languageId === 'php' && frameworkId === 'laravel') base = 'app';
  else if (languageId === 'python' && projectType === 'api') base = 'app';
  else if (languageId === 'python' && (projectType === 'cli' || projectType === 'lib')) {
    base = 'app';
  } else if (languageId === 'go') base = 'internal';

  return {
    base,
    layers,
    packageDirs: languageId === 'python',
    readmeFiles: true,
  };
}

export function architectureVerify(ctx: RecipeContext): string[] {
  if (ctx.projectType === 'docs') return [];
  return ['docs/architecture/README.md'];
}

export function configureArchitecture(
  projectDir: string,
  stack: StackSelection,
  ctx: RecipeContext,
): void {
  if (ctx.projectType === 'docs') return;
  const isMonorepoRoot = ctx.projectType === 'monorepo';
  const plan = planLayers(stack, ctx.projectType, ctx.architecture);
  const label = architectureLabelFor(ctx.architecture);

  for (const layer of isMonorepoRoot ? [] : plan.layers) {
    const dir = path.join(projectDir, plan.base, layer);
    fs.mkdirSync(dir, { recursive: true });
    if (plan.readmeFiles) {
      fs.writeFileSync(
        path.join(dir, 'README.md'),
        `# ${layer}\n\nCamada do esqueleto de arquitetura (${label}).\nMantenha dependências apontando para dentro e registre exceções em \`docs/architecture/README.md\`.\n`,
        'utf8',
      );
    }
    if (plan.packageDirs) {
      const initPath = path.join(dir, '__init__.py');
      if (!fs.existsSync(initPath)) fs.writeFileSync(initPath, '', 'utf8');
    }
  }

  const layerList = isMonorepoRoot
    ? '- Esqueletos por app em `apps/api/docs/architecture/README.md` e `apps/web/docs/architecture/README.md`.'
    : plan.layers.length > 0
      ? plan.layers.map((layer) => `- \`${plan.base}/${layer}/\``).join('\n')
      : '- Estrutura padrão do framework (sem camadas extras).';
  const doc = `# Arquitetura — ${ctx.projectName}

- Arquitetura escolhida: ${label}
- Stack: ${stack.framework?.label ?? stack.language.label}
- Tipo: ${ctx.projectType}

## Camadas

${layerList}

## Regra de dependência

Dependências apontam para dentro: apresentação/interface depende de aplicação; aplicação depende de domínio; infraestrutura implementa portas definidas pelo domínio/aplicação. Não importe detalhes de infraestrutura diretamente na apresentação.
`;
  const target = path.join(projectDir, 'docs', 'architecture', 'README.md');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, doc, 'utf8');
}
