import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNewPlan } from '../src/plan.js';

test('buildNewPlan descreve a stack NestJS com comandos e smoke', () => {
  const { plan } = buildNewPlan({
    name: 'demo-api',
    description: 'API de pedidos',
    stackKey: 'ts::nest',
    gitInit: false,
  });

  assert.equal(plan.project.name, 'demo-api');
  assert.equal(plan.project.stack, 'TypeScript + Node · NestJS');
  assert.equal(plan.project.gitInit, false);
  assert.equal(plan.project.internalLanguage, 'en');
  assert.equal(plan.project.externalLanguage, 'pt-BR');
  assert.equal(plan.project.referenceSystem, 'nenhum');
  assert.equal(plan.project.parityDocument, 'nenhum');
  assert.ok(plan.commands[0]?.display.includes('@nestjs/cli@latest'));
  assert.ok(plan.commands[0]?.display.includes('--no-interactive'));
  assert.deepEqual(
    plan.recipe.smoke.map((command) => command.display),
    ['pnpm build'],
  );
  assert.ok(plan.components.skills.includes('framework-rest-api'));
  assert.ok(plan.components.agents.includes('backend-developer'));

  const supplied = buildNewPlan({
    name: 'demo-idiomas',
    description: 'Projeto com contrato',
    stackKey: 'ts::nest',
    gitInit: false,
    internalLanguage: 'en',
    externalLanguage: 'pt-BR',
    referenceSystem: 'sistema-legado',
    parityDocument: 'docs/specs/0001-paridade.md',
  });
  assert.equal(supplied.plan.project.internalLanguage, 'en');
  assert.equal(supplied.plan.project.externalLanguage, 'pt-BR');
  assert.equal(supplied.plan.project.referenceSystem, 'sistema-legado');
  assert.equal(supplied.plan.project.parityDocument, 'docs/specs/0001-paridade.md');
});

test('buildNewPlan inclui receita de linguagem quando não há framework', () => {
  const { plan } = buildNewPlan({
    name: 'sem-framework',
    description: 'API mínima',
    stackKey: 'python::nenhum',
    gitInit: true,
  });

  assert.equal(plan.project.stack, 'Python · nenhum framework');
  assert.ok(plan.commands[0]?.display.startsWith('uv init sem-framework'));
  assert.ok(plan.recipe.smoke.length === 0);
});

test('buildNewPlan recusa stack inválida', () => {
  assert.throws(
    () =>
      buildNewPlan({
        name: 'demo',
        description: 'API',
        stackKey: 'ts::inexistente',
        gitInit: false,
      }),
    /Framework não encontrado/,
  );
});

test('buildNewPlan web React com Tailwind inclui receita de estilização e smoke', () => {
  const { plan } = buildNewPlan({
    name: 'demo-web',
    description: 'Web',
    stackKey: 'ts::react',
    projectType: 'web',
    styling: 'tailwind',
    gitInit: false,
  });

  assert.equal(plan.project.projectTypeLabel, 'Frontend (Web)');
  assert.equal(plan.project.stylingLabel, 'Tailwind CSS');
  assert.ok(plan.commands.some((cmd) => cmd.display.includes('create vite@latest demo-web --template react-ts')));
  assert.ok(plan.commands.some((cmd) => cmd.display === 'pnpm add tailwindcss @tailwindcss/vite'));
  assert.ok(plan.recipe.verify.includes('src/*.css'));
  assert.ok(plan.components.agents.includes('frontend-developer'));
});

test('buildNewPlan web Nuxt no estilo padrão não instala Tailwind', () => {
  const { plan } = buildNewPlan({
    name: 'demo-nuxt',
    description: 'Web',
    stackKey: 'ts::nuxt',
    projectType: 'web',
    styling: 'standard',
    gitInit: false,
  });

  assert.equal(plan.project.stylingLabel, 'CSS padrão do framework');
  assert.equal(
    plan.commands.some((cmd) => cmd.display.includes('tailwindcss')),
    false,
  );
  assert.ok(plan.commands[0]?.display.includes('nuxi@latest init demo-nuxt'));
});

test('buildNewPlan web React com shadcn inclui comandos e arquivos esperados', () => {
  const { plan } = buildNewPlan({
    name: 'demo-shadcn',
    description: 'Web',
    stackKey: 'ts::react',
    projectType: 'web',
    styling: 'tailwind',
    uiLibrary: 'shadcn',
    gitInit: false,
  });

  assert.equal(plan.project.uiLibrary, 'shadcn');
  assert.equal(plan.project.uiLibraryLabel, 'shadcn/ui');
  assert.ok(plan.commands.some((cmd) => cmd.display === 'pnpm add -D @types/node'));
  assert.ok(
    plan.commands.some((cmd) => cmd.display.includes('shadcn@4.24.1 init --yes')),
  );
  assert.ok(
    plan.commands.some((cmd) =>
      cmd.display.includes('shadcn@4.24.1 add button --yes'),
    ),
  );
  assert.ok(plan.recipe.verify.includes('components.json'));
  assert.ok(plan.recipe.verify.includes('src/lib/utils.ts'));
  assert.ok(plan.recipe.verify.includes('src/components/ui/button.tsx'));
});

test('buildNewPlan monta monorepo React com shadcn apenas em apps/web', () => {
  const built = buildNewPlan({
    name: 'demo-mono-shadcn',
    description: 'Monorepo',
    projectType: 'monorepo',
    backendStack: 'ts::nest',
    frontendStack: 'ts::react',
    styling: 'tailwind',
    uiLibrary: 'shadcn',
    gitInit: false,
  });

  const webCommands = built.plan.apps?.[1]?.commands.map((cmd) => cmd.display) ?? [];
  const apiCommands = built.plan.apps?.[0]?.commands.map((cmd) => cmd.display) ?? [];
  assert.equal(built.plan.project.uiLibrary, 'shadcn');
  assert.ok(webCommands.some((cmd) => cmd.includes('shadcn@4.24.1 init')));
  assert.equal(apiCommands.some((cmd) => cmd.includes('shadcn')), false);
  assert.ok(built.plan.apps?.[1]?.verify.includes('components.json'));
});

test('buildNewPlan recusa shadcn/ui fora de React/Next ou sem Tailwind', () => {
  assert.throws(
    () =>
      buildNewPlan({
        name: 'demo-shadcn-vue',
        description: 'Web',
        stackKey: 'ts::vue',
        projectType: 'web',
        styling: 'tailwind',
        uiLibrary: 'shadcn',
        gitInit: false,
      }),
    /shadcn\/ui exige|shadcn\/ui está disponível/,
  );
  assert.throws(
    () =>
      buildNewPlan({
        name: 'demo-shadcn-standard',
        description: 'Web',
        stackKey: 'ts::react',
        projectType: 'web',
        styling: 'standard',
        uiLibrary: 'shadcn',
        gitInit: false,
      }),
    /Tailwind/,
  );
  assert.throws(
    () =>
      buildNewPlan({
        name: 'demo-shadcn-api',
        description: 'API',
        stackKey: 'ts::nest',
        projectType: 'api',
        uiLibrary: 'shadcn',
        gitInit: false,
      }),
    /shadcn\/ui exige/,
  );
});

test('buildNewPlan recusa estilização em projeto API', () => {
  assert.throws(
    () =>
      buildNewPlan({
        name: 'demo-api',
        description: 'API',
        stackKey: 'ts::nest',
        projectType: 'api',
        styling: 'tailwind',
        gitInit: false,
      }),
    /só se aplica a projetos com frontend/,
  );
});

test('buildNewPlan monta monorepo com apps/api e apps/web separados', () => {
  const built = buildNewPlan({
    name: 'demo-mono',
    description: 'Monorepo',
    projectType: 'monorepo',
    backendStack: 'ts::nest',
    frontendStack: 'ts::react',
    styling: 'tailwind',
    database: 'postgres',
    architecture: 'clean',
    extras: ['docker', 'ci'],
    harnesses: ['opencode'],
    gitInit: false,
  });

  assert.equal(built.plan.project.projectTypeLabel, 'Monorepo (frontend + backend)');
  assert.equal(built.plan.project.projectType, 'monorepo');
  assert.equal(built.plan.apps?.length, 2);
  assert.equal(built.plan.apps?.[0]?.path, 'apps/api');
  assert.equal(built.plan.apps?.[1]?.path, 'apps/web');
  assert.ok(
    built.plan.apps?.[0]?.commands.some((cmd) =>
      cmd.display.includes('@nestjs/cli@latest new api'),
    ),
  );
  assert.ok(
    built.plan.apps?.[1]?.commands.some((cmd) =>
      cmd.display.includes('create vite@latest web --template react-ts'),
    ),
  );
  assert.ok(built.plan.components.agents.includes('backend-developer'));
  assert.ok(built.plan.components.agents.includes('frontend-developer'));
  assert.equal(built.apps?.length, 2);
});

test('buildNewPlan cobre CLI TypeScript e documentação Markdown', () => {
  const cli = buildNewPlan({
    name: 'demo-cli',
    description: 'CLI',
    stackKey: 'ts::nenhum',
    projectType: 'cli',
    gitInit: false,
  });
  assert.equal(cli.plan.project.projectTypeLabel, 'CLI');
  assert.ok(
    cli.plan.commands.some(
      (cmd) => cmd.display === 'pnpm add -D typescript @types/node',
    ),
  );
  assert.ok(cli.plan.components.agents.includes('fullstack-developer'));

  const docs = buildNewPlan({
    name: 'demo-docs',
    description: 'Docs',
    stackKey: 'markdown::nenhum',
    projectType: 'docs',
    gitInit: false,
  });
  assert.equal(docs.plan.project.stack, 'Markdown / Docs · somente Markdown');
  assert.deepEqual(docs.plan.recipe.verify, ['README.md', 'docs/index.md']);
});
