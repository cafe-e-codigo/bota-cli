import fs from 'node:fs';
import path from 'node:path';
import {
  architectureVerify,
  configureArchitecture,
} from './architecture.js';
import {
  configureDatabase,
  databaseCommands,
  databaseVerify,
} from './database.js';
import {
  configureAngularStyling,
  configureNextStyling,
  configureNuxtTailwind,
  configureViteShadcnAliases,
  configureViteTailwind,
} from './styling.js';
import type {
  CommandSpec,
  InstallRecipe,
  RecipeContext,
  StackSelection,
} from './types.js';
import { SHADCN_VERSION } from './version.js';

function mkdirProject(ctx: RecipeContext): CommandSpec {
  return { command: 'mkdir', args: ['-p', ctx.projectName], cwd: 'staging' };
}

function configureTsStarter(projectDir: string, ctx: RecipeContext): void {
  if (ctx.projectType !== 'cli' && ctx.projectType !== 'lib') return;

  fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(projectDir, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          rootDir: 'src',
          outDir: 'dist',
          strict: true,
          skipLibCheck: true,
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(projectDir, 'src', 'index.ts'),
    ctx.projectType === 'cli'
      ? "console.log('Hello from BOTA CLI');\n"
      : "export function hello(name: string): string {\n  return `Hello, ${name}!`;\n}\n",
  );

  const packagePath = path.join(projectDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as {
    type?: string;
    scripts?: Record<string, string>;
  };
  pkg.type = 'module';
  pkg.scripts = {
    ...(pkg.scripts ?? {}),
    build: 'tsc',
    ...(ctx.projectType === 'cli' ? { start: 'node dist/index.js' } : {}),
  };
  fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
}

function configureGoStarter(projectDir: string, ctx: RecipeContext): void {
  if (ctx.projectType === 'cli') {
    fs.writeFileSync(
      path.join(projectDir, 'main.go'),
      'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello from BOTA CLI")\n}\n',
    );
    return;
  }
  const packageName = ctx.projectName.replace(/[^A-Za-z0-9_]/g, '_');
  fs.writeFileSync(
    path.join(projectDir, 'lib.go'),
    `package ${packageName}\n\nfunc Hello() string {\n\treturn "Hello from BOTA"\n}\n`,
  );
}

export const languageRecipes: Record<string, InstallRecipe> = {
  ts: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => {
      const commands: CommandSpec[] = [
        mkdirProject(ctx),
        { command: 'pnpm', args: ['init'], cwd: 'project' },
      ];
      if (ctx.projectType === 'cli' || ctx.projectType === 'lib') {
        commands.push({
          command: 'pnpm',
          args: ['add', '-D', 'typescript', '@types/node'],
          cwd: 'project',
        });
      }
      return commands;
    },
    verify: ['package.json'],
    configure: configureTsStarter,
  },
  php: {
    tools: ['php', 'composer'],
    buildCommands: (ctx) => [
      mkdirProject(ctx),
      {
        command: 'composer',
        args: ['init', '--no-interaction', '--name=bota/project'],
        cwd: 'project',
      },
    ],
    verify: ['composer.json'],
  },
  python: {
    tools: ['uv'],
    buildCommands: (ctx) => [
      { command: 'uv', args: ['init', ctx.projectName, '--vcs', 'none'], cwd: 'staging' },
    ],
    verify: ['pyproject.toml'],
  },
  go: {
    tools: ['go'],
    buildCommands: (ctx) => [
      mkdirProject(ctx),
      { command: 'go', args: ['mod', 'init', ctx.projectName], cwd: 'project' },
    ],
    verify: ['go.mod'],
    configure: configureGoStarter,
    smoke: [{ command: 'go', args: ['build', './...'], cwd: 'project' }],
  },
  rust: {
    tools: ['cargo'],
    buildCommands: (ctx) => [
      {
        command: 'cargo',
        args: [
          'new',
          ctx.projectName,
          ...(ctx.projectType === 'lib' ? ['--lib'] : []),
        ],
        cwd: 'staging',
      },
    ],
    verify: ['Cargo.toml'],
    smoke: [{ command: 'cargo', args: ['check'], cwd: 'project' }],
  },
  markdown: {
    tools: [],
    buildCommands: (ctx) => [
      {
        command: 'mkdir',
        args: ['-p', path.join(ctx.projectName, 'docs')],
        cwd: 'staging',
      },
    ],
    verify: ['README.md', 'docs/index.md'],
    configure: (projectDir, ctx) => {
      fs.writeFileSync(
        path.join(projectDir, 'README.md'),
        `# ${ctx.projectName}\n\nDocumentação inicial do projeto.\n`,
      );
      fs.writeFileSync(
        path.join(projectDir, 'docs', 'index.md'),
        `# ${ctx.projectName}\n\n- [README](../README.md)\n`,
      );
    },
  },
};

function viteBuildCommands(
  ctx: RecipeContext,
  template: 'react-ts' | 'vue-ts',
): CommandSpec[] {
  const commands: CommandSpec[] = [
    {
      command: 'pnpm',
      args: [
        'create',
        'vite@latest',
        ctx.projectName,
        '--template',
        template,
        '--no-interactive',
      ],
      cwd: 'staging',
    },
    { command: 'pnpm', args: ['install', '--no-frozen-lockfile'], cwd: 'project' },
  ];

  if (ctx.styling === 'tailwind') {
    commands.push({
      command: 'pnpm',
      args: ['add', 'tailwindcss', '@tailwindcss/vite'],
      cwd: 'project',
    });
  }
  if (ctx.uiLibrary === 'shadcn') {
    commands.push({
      command: 'pnpm',
      args: ['add', '-D', '@types/node'],
      cwd: 'project',
    });
  }

  return commands;
}

function shadcnCommands(ctx: RecipeContext): CommandSpec[] {
  if (ctx.uiLibrary !== 'shadcn' || ctx.styling !== 'tailwind') return [];
  return [
    {
      command: 'pnpm',
      args: [
        'dlx',
        `shadcn@${SHADCN_VERSION}`,
        'init',
        '--yes',
        '--base',
        'radix',
        '--preset',
        'nova',
      ],
      cwd: 'project',
    },
    {
      command: 'pnpm',
      args: ['dlx', `shadcn@${SHADCN_VERSION}`, 'add', 'button', '--yes'],
      cwd: 'project',
    },
  ];
}

export const frameworkRecipes: Record<string, InstallRecipe> = {
  nest: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => [
      {
        command: 'pnpm',
        args: [
          'dlx',
          '@nestjs/cli@latest',
          'new',
          ctx.projectName,
          '--package-manager',
          'pnpm',
          '--skip-git',
          '--no-interactive',
          '--no-observe',
          '--skip-skills',
        ],
        cwd: 'staging',
      },
    ],
    verify: ['package.json', 'nest-cli.json', 'src/main.ts'],
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  fastify: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => [
      mkdirProject(ctx),
      { command: 'pnpm', args: ['dlx', 'create-fastify@latest'], cwd: 'project' },
      { command: 'pnpm', args: ['install', '--no-frozen-lockfile'], cwd: 'project' },
    ],
    verify: ['package.json', 'app.js'],
    smoke: [{ command: 'pnpm', args: ['test'], cwd: 'project' }],
  },
  react: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => viteBuildCommands(ctx, 'react-ts'),
    verify: ['package.json', 'vite.config.*', 'index.html', 'src/main.tsx', 'src/index.css'],
    stylingVerify: { tailwind: [], standard: [] },
    uiLibraryVerify: {
      shadcn: ['components.json', 'src/lib/utils.ts', 'src/components/ui/button.tsx'],
    },
    configure: (projectDir, ctx) => {
      if (ctx.styling === 'tailwind') {
        configureViteTailwind(projectDir, 'src/index.css');
      }
      if (ctx.uiLibrary === 'shadcn') {
        configureViteShadcnAliases(projectDir);
      }
    },
    postConfigure: shadcnCommands,
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  vue: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => viteBuildCommands(ctx, 'vue-ts'),
    verify: ['package.json', 'vite.config.*', 'index.html', 'src/main.ts', 'src/style.css'],
    stylingVerify: { tailwind: [], standard: [] },
    configure: (projectDir, ctx) => {
      if (ctx.styling === 'tailwind') {
        configureViteTailwind(projectDir, 'src/style.css');
      }
    },
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  angular: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => [
      {
        command: 'pnpm',
        args: [
          'dlx',
          '@angular/cli@latest',
          'new',
          ctx.projectName,
          '--defaults',
          '--skip-git',
          '--package-manager',
          'pnpm',
          '--style',
          ctx.styling === 'tailwind' ? 'tailwind' : 'css',
          '--ai-config',
          'none',
          '--ssr=false',
          '--routing=false',
        ],
        cwd: 'staging',
      },
    ],
    verify: ['package.json', 'angular.json', 'src/main.ts', 'src/styles.css'],
    stylingVerify: { tailwind: ['.postcssrc.json'] },
    configure: (projectDir, ctx) => {
      if (ctx.styling) configureAngularStyling(projectDir, ctx.styling);
    },
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  next: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => [
      {
        command: 'pnpm',
        args: [
          'dlx',
          'create-next-app@latest',
          ctx.projectName,
          '--typescript',
          '--eslint',
          '--app',
          '--src-dir',
          '--import-alias',
          '@/*',
          '--use-pnpm',
          '--disable-git',
          '--no-agents-md',
          '--yes',
          ctx.styling === 'tailwind' ? '--tailwind' : '--no-tailwind',
        ],
        cwd: 'staging',
      },
    ],
    verify: ['package.json', 'next.config.*', 'tsconfig.json', 'src/app/globals.css'],
    uiLibraryVerify: {
      shadcn: ['components.json', 'src/lib/utils.ts', 'src/components/ui/button.tsx'],
    },
    configure: (projectDir, ctx) => {
      if (ctx.styling) configureNextStyling(projectDir, ctx.styling);
    },
    postConfigure: shadcnCommands,
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  nuxt: {
    tools: ['node', 'pnpm'],
    buildCommands: (ctx) => {
      const commands: CommandSpec[] = [
        {
          command: 'pnpm',
          args: [
            'dlx',
            'nuxi@latest',
            'init',
            ctx.projectName,
            '--template',
            'minimal',
            '--packageManager',
            'pnpm',
            '--no-gitInit',
            '--no-install',
          ],
          cwd: 'staging',
        },
        {
          command: process.execPath,
          args: [
            '-e',
            "const fs=require('node:fs');const p='pnpm-workspace.yaml';if(!fs.existsSync(p)){fs.writeFileSync(p,'allowBuilds:\\n  esbuild: true\\n');}else{const s=fs.readFileSync(p,'utf8');fs.writeFileSync(p,s.replace('esbuild: set this to true or false','esbuild: true'));}",
          ],
          cwd: 'project',
        },
        { command: 'pnpm', args: ['install', '--no-frozen-lockfile'], cwd: 'project' },
      ];
      if (ctx.styling === 'tailwind') {
        commands.push({
          command: 'pnpm',
          args: ['add', 'tailwindcss', '@tailwindcss/vite'],
          cwd: 'project',
        });
      }
      return commands;
    },
    verify: ['package.json', 'nuxt.config.ts', 'app/app.vue'],
    stylingVerify: { tailwind: ['app/assets/css/main.css'] },
    configure: (projectDir, ctx) => {
      if (ctx.styling === 'tailwind') {
        configureNuxtTailwind(projectDir);
      }
    },
    smoke: [{ command: 'pnpm', args: ['build'], cwd: 'project' }],
  },
  laravel: {
    tools: ['php', 'composer', 'php-xml'],
    buildCommands: (ctx) => {
      const commands: CommandSpec[] = [
        {
          command: 'composer',
          args: [
            'create-project',
            'laravel/laravel',
            ctx.projectName,
            '--no-interaction',
          ],
          cwd: 'staging',
        },
      ];
      if (ctx.extras.includes('docker')) {
        commands.push(
          {
            command: 'composer',
            args: ['require', 'laravel/sail', '--dev', '--no-interaction'],
            cwd: 'project',
          },
          {
            command: 'php',
            args: [
              'artisan',
              'sail:install',
              ...(ctx.database === 'postgres' ? ['--with=pgsql'] : []),
              '--no-interaction',
            ],
            cwd: 'project',
          },
        );
      }
      return commands;
    },
    configure: (projectDir, ctx) => {
      if (!ctx.extras.includes('docker')) return;
      const hasCompose =
        fs.existsSync(path.join(projectDir, 'compose.yaml')) ||
        fs.existsSync(path.join(projectDir, 'docker-compose.yml'));
      if (!hasCompose) {
        throw new Error('Laravel Sail não gerou compose.yaml/docker-compose.yml');
      }
    },
    verify: ['composer.json', 'artisan', 'bootstrap/app.php'],
    smoke: [{ command: 'php', args: ['artisan', '--version'], cwd: 'project' }],
  },
  symfony: {
    tools: ['php', 'composer', 'php-xml'],
    buildCommands: (ctx) => [
      {
        command: 'composer',
        args: [
          'create-project',
          'symfony/skeleton',
          ctx.projectName,
          '--no-interaction',
        ],
        cwd: 'staging',
      },
    ],
    verify: ['composer.json', 'bin/console'],
    smoke: [{ command: 'php', args: ['bin/console', '--version'], cwd: 'project' }],
  },
  fastapi: {
    tools: ['uv'],
    buildCommands: (ctx) => [
      { command: 'uv', args: ['init', ctx.projectName, '--vcs', 'none'], cwd: 'staging' },
      {
        command: 'uv',
        args: ['add', 'fastapi', 'uvicorn[standard]'],
        cwd: 'project',
      },
    ],
    configure: (projectDir) => {
      fs.writeFileSync(
        path.join(projectDir, 'main.py'),
        'from fastapi import FastAPI\n\napp = FastAPI()\n\n\n@app.get("/")\ndef read_root() -> dict[str, str]:\n    return {"status": "ok"}\n',
      );
    },
    verify: ['pyproject.toml', 'main.py'],
    smoke: [
      {
        command: 'uv',
        args: ['run', 'python', '-c', 'from main import app; print(app.title)'],
        cwd: 'project',
      },
    ],
  },
  django: {
    tools: ['uv'],
    buildCommands: (ctx) => [
      { command: 'uv', args: ['init', ctx.projectName, '--vcs', 'none'], cwd: 'staging' },
      { command: 'uv', args: ['add', 'django'], cwd: 'project' },
      {
        command: 'uv',
        args: ['run', 'django-admin', 'startproject', 'config', '.'],
        cwd: 'project',
      },
    ],
    verify: ['pyproject.toml', 'manage.py'],
    smoke: [
      { command: 'uv', args: ['run', 'python', 'manage.py', 'check'], cwd: 'project' },
    ],
  },
};

function withProjectFeatures(
  base: InstallRecipe,
  stack: StackSelection,
): InstallRecipe {
  return {
    ...base,
    buildCommands: (ctx) => [
      ...base.buildCommands(ctx),
      ...databaseCommands(ctx, stack),
    ],
    extraVerify: (ctx) => [
      ...databaseVerify(stack, ctx),
      ...architectureVerify(ctx),
    ],
    configure: (projectDir, ctx) => {
      base.configure?.(projectDir, ctx);
      configureDatabase(projectDir, stack, ctx);
      configureArchitecture(projectDir, stack, ctx);
    },
  };
}

export function getInstallRecipe(stack: StackSelection): InstallRecipe {
  if (stack.framework) {
    const recipe = frameworkRecipes[stack.framework.id];
    if (!recipe) {
      throw new Error(`Receita ainda não implementada para: ${stack.framework.id}`);
    }
    return withProjectFeatures(recipe, stack);
  }

  const recipe = languageRecipes[stack.language.id];
  if (!recipe) {
    throw new Error(`Receita ainda não implementada para: ${stack.language.id}`);
  }
  return withProjectFeatures(recipe, stack);
}

function quoteArg(arg: string): string {
  return /^[a-zA-Z0-9_./:@=-]+$/.test(arg) ? arg : JSON.stringify(arg);
}

export function formatCommand(spec: CommandSpec): string {
  return [spec.command, ...spec.args.map(quoteArg)].join(' ');
}
