import fs from 'node:fs';
import path from 'node:path';
import type { StylingId } from './types.js';

function readFile(projectDir: string, relativePath: string): string {
  const fullPath = path.join(projectDir, relativePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Arquivo esperado para estilização não encontrado: ${relativePath}`);
  }
  return fs.readFileSync(fullPath, 'utf8');
}

function writeFile(projectDir: string, relativePath: string, content: string): void {
  const fullPath = path.join(projectDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function packageHasTailwind(projectDir: string): boolean {
  const pkgPath = path.join(projectDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  const keys = [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ];
  return keys.some((key) => key.includes('tailwindcss'));
}

function addViteTailwindPlugin(config: string): string {
  const hasImport = config.includes('@tailwindcss/vite');
  const withImport = hasImport
    ? config
    : `import tailwindcss from '@tailwindcss/vite'\n${config}`;

  const match = withImport.match(/plugins\s*:\s*\[([\s\S]*?)\]/);
  if (!match) {
    throw new Error('vite.config.ts não contém um array plugins para o Tailwind');
  }

  const currentPlugins = (match[1] ?? '').trim();
  if (currentPlugins.includes('tailwindcss()')) return withImport;

  const replacement = `plugins: [${currentPlugins ? `${currentPlugins}, ` : ''}tailwindcss()]`;
  return withImport.replace(match[0], replacement);
}

export function configureViteTailwind(
  projectDir: string,
  cssFile: 'src/index.css' | 'src/style.css',
): void {
  const viteConfig = readFile(projectDir, 'vite.config.ts');
  writeFile(projectDir, 'vite.config.ts', addViteTailwindPlugin(viteConfig));

  let css = readFile(projectDir, cssFile);
  if (!css.includes('tailwindcss')) {
    css = `@import "tailwindcss";\n\n${css}`;
  }
  writeFile(projectDir, cssFile, css);
}

export function configureNuxtTailwind(projectDir: string): void {
  let config = readFile(projectDir, 'nuxt.config.ts');
  if (!config.includes('@tailwindcss/vite')) {
    config = `import tailwindcss from '@tailwindcss/vite'\n${config}`;
  }

  if (!config.includes('tailwindcss()')) {
    const trimmed = config.trimEnd();
    if (!trimmed.endsWith('})')) {
      throw new Error('nuxt.config.ts com formato inesperado');
    }

    let body = trimmed.slice(0, -2).trimEnd();
    if (!body.endsWith('{') && !body.endsWith(',')) {
      body += ',';
    }

    config = `${body}\n  css: ['~/assets/css/main.css'],\n  vite: {\n    plugins: [tailwindcss()]\n  }\n})\n`;
  }

  writeFile(projectDir, 'nuxt.config.ts', config);
  writeFile(
    projectDir,
    'app/assets/css/main.css',
    '@import "tailwindcss";\n',
  );
}

export function configureViteShadcnAliases(projectDir: string): void {
  const tsconfigPath = path.join(projectDir, 'tsconfig.json');
  if (fs.existsSync(tsconfigPath)) {
    try {
      const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf8')) as {
        compilerOptions?: Record<string, unknown>;
      };
      tsconfig.compilerOptions = {
        ...(tsconfig.compilerOptions ?? {}),
        paths: { '@/*': ['./src/*'] },
      };
      fs.writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);
    } catch {
      // tsconfig com comentários: tenta ajustar o app config abaixo
    }
  }

  const appConfigPath = path.join(projectDir, 'tsconfig.app.json');
  if (fs.existsSync(appConfigPath)) {
    let appConfig = fs.readFileSync(appConfigPath, 'utf8');
    if (!appConfig.includes('"paths"')) {
      appConfig = appConfig.replace(
        /("compilerOptions"\s*:\s*\{)/,
        '$1\n    "paths": { "@/*": ["./src/*"] },',
      );
      fs.writeFileSync(appConfigPath, appConfig);
    }
  }

  const viteConfigPath = path.join(projectDir, 'vite.config.ts');
  if (fs.existsSync(viteConfigPath)) {
    let viteConfig = fs.readFileSync(viteConfigPath, 'utf8');
    if (!viteConfig.includes("from 'node:path'") && !viteConfig.includes("from 'path'")) {
      viteConfig = `import path from 'node:path'\n${viteConfig}`;
    }
    if (!/resolve\s*:/.test(viteConfig)) {
      viteConfig = viteConfig.replace(
        /\n\}\)\s*$/,
        "\n  resolve: {\n    alias: {\n      '@': path.resolve(import.meta.dirname, './src'),\n    },\n  },\n})\n",
      );
    }
    fs.writeFileSync(viteConfigPath, viteConfig);
  }
}

export function configureNextStyling(
  projectDir: string,
  styling: StylingId,
): void {
  const hasTailwind = packageHasTailwind(projectDir);
  if (styling === 'tailwind' && !hasTailwind) {
    throw new Error('Next.js deveria ter Tailwind, mas a dependência não foi encontrada');
  }
  if (styling === 'standard' && hasTailwind) {
    throw new Error('Next.js deveria estar sem Tailwind no estilo padrão');
  }
}

export function configureAngularStyling(
  projectDir: string,
  styling: StylingId,
): void {
  const hasTailwind = packageHasTailwind(projectDir);
  const hasPostcss = fs.existsSync(path.join(projectDir, '.postcssrc.json'));

  if (styling === 'tailwind' && (!hasTailwind || !hasPostcss)) {
    throw new Error('Angular com Tailwind deveria ter tailwindcss e .postcssrc.json');
  }
  if (styling === 'standard' && (hasTailwind || hasPostcss)) {
    throw new Error('Angular no estilo padrão não deveria ter configuração de Tailwind');
  }
}
