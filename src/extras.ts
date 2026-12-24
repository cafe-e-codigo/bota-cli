import fs from 'node:fs';
import path from 'node:path';
import {
  architectureLabelFor,
  databaseLabelFor,
  parseStackKey,
} from './catalog.js';
import { databaseEnvVars } from './database.js';
import type {
  DatabaseId,
  ProjectConfig,
  ProjectTypeId,
  StackSelection,
} from './types.js';
import { PNPM_VERSION } from './version.js';

const COREPACK_SETUP = `RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate`;

const BASE_GITIGNORE_LINES = [
  'node_modules/',
  'dist/',
  'build/',
  'coverage/',
  '*.tsbuildinfo',
  '.next/',
  '.nuxt/',
  '.output/',
  '.angular/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '*.py[cod]',
  '.pytest_cache/',
  '.mypy_cache/',
  '.ruff_cache/',
  'vendor/',
  'target/',
  '*.log',
  '.env',
  '.env.*',
  '!.env.example',
  '*.db',
  '*.sqlite',
  '*.sqlite3',
  '.DS_Store',
  'Thumbs.db',
  '.idea/',
  '.bota/tmp/',
];

function mergeGitignore(filePath: string): boolean {
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const normalize = (line: string) => line.trim().replace(/\/+$/, '');
  const existingLines = new Set(
    existing
      .split(/\r?\n/)
      .map(normalize)
      .filter(Boolean),
  );
  const missing = BASE_GITIGNORE_LINES.filter(
    (line) => !existingLines.has(normalize(line)),
  );

  if (missing.length === 0) return false;

  const separator = existing.length === 0 ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
  const header = '# BOTA — base\n';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${existing}${separator}${header}${missing.join('\n')}\n`, 'utf8');
  return true;
}

export function ensureGitignoreFiles(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  const targets = [path.join(projectDir, '.gitignore')];
  if (config.monorepo) {
    targets.push(
      path.join(projectDir, 'apps', 'api', '.gitignore'),
      path.join(projectDir, 'apps', 'web', '.gitignore'),
    );
  }
  const written: string[] = [];
  for (const target of targets) {
    if (mergeGitignore(target)) {
      written.push(path.relative(projectDir, target));
    }
  }
  return written;
}

function ensurePnpmPackageManager(packageJsonPath: string): void {
  if (!fs.existsSync(packageJsonPath)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
      packageManager?: string;
    };
    if (pkg.packageManager) return;
    pkg.packageManager = `pnpm@${PNPM_VERSION}`;
    fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`);
  } catch {
    // package.json inválido ou com comentários: não altera
  }
}

function write(projectDir: string, relativePath: string, content: string): void {
  const fullPath = path.join(projectDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function writeIfAbsent(
  projectDir: string,
  relativePath: string,
  content: string,
): boolean {
  if (fs.existsSync(path.join(projectDir, relativePath))) return false;
  write(projectDir, relativePath, content);
  return true;
}

function appPort(projectType: ProjectTypeId, frameworkId: string | null): number {
  if (['fastapi', 'django', 'symfony'].includes(frameworkId ?? '')) return 8000;
  if (['react', 'vue', 'angular'].includes(frameworkId ?? '')) return 8080;
  if (projectType === 'api' || projectType === 'web') return 3000;
  return 3000;
}

function innerPort(frameworkId: string | null): number {
  if (['react', 'vue', 'angular'].includes(frameworkId ?? '')) return 80;
  if (['fastapi', 'django', 'symfony'].includes(frameworkId ?? '')) return 8000;
  return 3000;
}

const APP_DOCKERIGNORE = [
  'node_modules',
  'dist',
  '.git',
  '.env',
  '.env.*',
  '!.env.example',
  '.venv',
  'venv',
  'vendor',
  '__pycache__',
  '*.py[cod]',
  '.bota',
  '*.log',
  '.next',
  '.nuxt',
  '.output',
].join('\n') + '\n';

const ROOT_DOCKERIGNORE = [
  '**/node_modules',
  '**/dist',
  '**/__pycache__',
  '**/.venv',
  '**/vendor',
  '.git',
  '.env',
  '.env.*',
  '!.env.example',
  '.bota',
  '*.log',
  '**/.next',
  '**/.nuxt',
  '**/.output',
].join('\n') + '\n';

function phpDockerfile(frameworkId: 'laravel' | 'symfony'): string {
  const command =
    frameworkId === 'laravel'
      ? 'CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]'
      : 'CMD ["php", "-S", "0.0.0.0:8000", "-t", "public"]';
  return `FROM php:8.3-cli
RUN apt-get update && apt-get install -y --no-install-recommends \\
      libpq-dev libonig-dev libxml2-dev unzip git \\
    && docker-php-ext-install pdo_pgsql pdo_sqlite mbstring xml \\
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app
COPY composer.json composer.lock* ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts
COPY . .
RUN composer dump-autoload --optimize --no-dev
EXPOSE 8000
${command}
`;
}

function dockerfileFor(
  projectType: ProjectTypeId,
  frameworkId: string | null,
  projectName = '',
): string | null {
  if (['cli', 'lib', 'docs'].includes(projectType)) return null;

  if (['react', 'vue', 'angular'].includes(frameworkId ?? '')) {
    const distPath =
      frameworkId === 'angular'
        ? `/app/dist/${projectName || 'app'}/browser`
        : '/app/dist';
    return `FROM node:24-alpine AS build
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM nginx:1.27-alpine
COPY --from=build ${distPath} /usr/share/nginx/html
EXPOSE 80
`;
  }

  if (frameworkId === 'nuxt') {
    return `FROM node:24-alpine AS build
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
`;
  }

  if (frameworkId === 'next') {
    return `FROM node:24-alpine AS build
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
${COREPACK_SETUP}
COPY --from=build /app/package.json /app/pnpm-lock.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
EXPOSE 3000
CMD ["pnpm", "start"]
`;
  }

  if (frameworkId === 'nest') {
    return `FROM node:24-alpine AS build
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
${COREPACK_SETUP}
COPY --from=build /app/package.json /app/pnpm-lock.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["pnpm", "run", "start:prod"]
`;
  }

  if (frameworkId === 'fastify') {
    return `FROM node:24-alpine
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY . .
EXPOSE 3000
CMD ["pnpm", "start"]
`;
  }

  if (frameworkId === 'fastapi') {
    return `FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY . .
EXPOSE 8000
CMD ["uv", "run", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
`;
  }

  if (frameworkId === 'django') {
    return `FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY . .
EXPOSE 8000
CMD ["uv", "run", "python", "manage.py", "runserver", "0.0.0.0:8000"]
`;
  }

  if (frameworkId === 'laravel') {
    return phpDockerfile('laravel');
  }

  if (frameworkId === 'symfony') {
    return phpDockerfile('symfony');
  }

  return null;
}

function buildNetworkLines(): string[] {
  return process.env.BOTA_DOCKER_BUILD_NETWORK === 'host'
    ? ['      network: host']
    : [];
}

function ensureEnvExample(
  projectDir: string,
  database: DatabaseId,
  stack: StackSelection,
): void {
  const vars = databaseEnvVars(stack, database, 'compose');
  const entries = Object.entries(vars);
  if (entries.length === 0) return;

  const envPath = path.join(projectDir, '.env.example');
  let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  for (const [key, value] of entries) {
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    if (pattern.test(content)) {
      content = content.replace(pattern, `${key}=${value}`);
    } else {
      const separator = content === '' || content.endsWith('\n') ? '' : '\n';
      content = `${content}${separator}${key}=${value}\n`;
    }
  }
  fs.writeFileSync(envPath, content, 'utf8');

  if (database === 'sqlite') {
    fs.mkdirSync(path.join(projectDir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, 'data', '.gitkeep'), '');
  }
}

function composeFile(
  port: number,
  inner: number,
  database: DatabaseId,
  stack: StackSelection,
): string {
  const lines = [
    'services:',
    '  app:',
    '    build:',
    '      context: .',
    ...buildNetworkLines(),
    '    ports:',
    `      - "${port}:${inner}"`,
    '    networks:',
    '      - frontend',
    '      - backend',
  ];

  const envLines = Object.entries(databaseEnvVars(stack, database, 'compose')).map(
    ([key, value]) => `      ${key}: "${value}"`,
  );
  if (envLines.length > 0) {
    lines.push('    environment:', ...envLines);
  }
  if (database === 'postgres' || database === 'mongo') {
    lines.push('    depends_on:', '      db:', '        condition: service_healthy');
  } else if (database === 'sqlite') {
    lines.push('    volumes:', '      - ./data:/app/data');
  }

  if (database === 'postgres') {
    lines.push(
      '  db:',
      '    image: postgres:17-alpine',
      '    networks:',
      '      - backend',
      '    environment:',
      '      POSTGRES_USER: app',
      '      POSTGRES_PASSWORD: app',
      '      POSTGRES_DB: app',
      '    volumes:',
      '      - db_data:/var/lib/postgresql/data',
      '    healthcheck:',
      '      test: ["CMD-SHELL", "pg_isready -U app -d app"]',
      '      interval: 5s',
      '      timeout: 5s',
      '      retries: 10',
      'volumes:',
      '  db_data:',
    );
  }

  if (database === 'mongo') {
    lines.push(
      '  db:',
      '    image: mongo:7',
      '    networks:',
      '      - backend',
      '    environment:',
      '      MONGO_INITDB_ROOT_USERNAME: app',
      '      MONGO_INITDB_ROOT_PASSWORD: app',
      '    volumes:',
      '      - db_data:/data/db',
      '    healthcheck:',
      '      test: ["CMD", "mongosh", "--eval", "db.adminCommand(\'ping\')"]',
      '      interval: 5s',
      '      timeout: 5s',
      '      retries: 10',
      'volumes:',
      '  db_data:',
    );
  }

  lines.push('networks:', '  frontend:', '  backend:');
  return `${lines.join('\n')}\n`;
}

function appFilterName(projectDir: string, appPath: string): string {
  const pkgPath = path.join(projectDir, appPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
    if (pkg.name) {
      if (!/^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(pkg.name)) {
        throw new Error(`Nome de pacote inválido para Docker: ${pkg.name}`);
      }
      return pkg.name;
    }
  }
  return `./${appPath}`;
}

function workspaceNodeDockerfile(
  appId: 'api' | 'web',
  frameworkId: string | null,
  filterName: string,
): string | null {
  const otherId = appId === 'api' ? 'web' : 'api';
  const commonBuildHead = `FROM node:24-alpine AS build
WORKDIR /app
${COREPACK_SETUP}
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN pnpm install --frozen-lockfile --filter ${filterName}...
COPY apps/${appId} ./apps/${appId}
COPY packages ./packages
RUN pnpm --filter ${filterName}... build
`;

  if (['react', 'vue', 'angular'].includes(frameworkId ?? '')) {
    const distPath =
      frameworkId === 'angular'
        ? `/app/apps/${appId}/dist/${filterName}/browser`
        : `/app/apps/${appId}/dist`;
    return `${commonBuildHead}
FROM nginx:1.27-alpine
COPY --from=build ${distPath} /usr/share/nginx/html
EXPOSE 80
`;
  }

  if (frameworkId === 'nuxt') {
    return `${commonBuildHead}
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/${appId}/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
`;
  }

  if (frameworkId === 'next') {
    return `${commonBuildHead}
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
${COREPACK_SETUP}
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/${appId} ./apps/${appId}
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/${otherId}/package.json ./apps/${otherId}/package.json
EXPOSE 3000
CMD ["pnpm", "--filter", "${filterName}", "start"]
`;
  }

  if (frameworkId === 'nest' || frameworkId === 'fastify') {
    const startScript = frameworkId === 'nest' ? 'start:prod' : 'start';
    return `${commonBuildHead}
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
${COREPACK_SETUP}
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/${appId} ./apps/${appId}
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/${otherId}/package.json ./apps/${otherId}/package.json
EXPOSE 3000
CMD ["pnpm", "--filter", "${filterName}", "run", "${startScript}"]
`;
  }

  return null;
}

function composeMonorepo(
  apiPort: number,
  apiInner: number,
  webPort: number,
  webInner: number,
  database: DatabaseId,
  workspaceAware: boolean,
  apiStack: StackSelection,
): string {
  const lines = ['services:', '  api:'];
  if (workspaceAware) {
    lines.push(
      '    build:',
      '      context: .',
      '      dockerfile: apps/api/Dockerfile',
      ...buildNetworkLines(),
    );
  } else {
    lines.push(
      '    build:',
      '      context: ./apps/api',
      ...buildNetworkLines(),
    );
  }
  lines.push(
    '    ports:',
    `      - "${apiPort}:${apiInner}"`,
    '    networks:',
    '      - frontend',
    '      - backend',
  );
  const envLines = Object.entries(
    databaseEnvVars(apiStack, database, 'compose'),
  ).map(([key, value]) => `      ${key}: "${value}"`);
  if (envLines.length > 0) {
    lines.push('    environment:', ...envLines);
  }
  if (database === 'postgres' || database === 'mongo') {
    lines.push(
      '    depends_on:',
      '      db:',
      '        condition: service_healthy',
    );
  } else if (database === 'sqlite') {
    lines.push('    volumes:', '      - ./data:/app/data');
  }

  lines.push('  web:');
  if (workspaceAware) {
    lines.push(
      '    build:',
      '      context: .',
      '      dockerfile: apps/web/Dockerfile',
      ...buildNetworkLines(),
    );
  } else {
    lines.push(
      '    build:',
      '      context: ./apps/web',
      ...buildNetworkLines(),
    );
  }
  lines.push(
    '    ports:',
    `      - "${webPort}:${webInner}"`,
    '    networks:',
    '      - frontend',
    '    depends_on:',
    '      - api',
  );

  if (database === 'postgres') {
    lines.push(
      '  db:',
      '    image: postgres:17-alpine',
      '    networks:',
      '      - backend',
      '    environment:',
      '      POSTGRES_USER: app',
      '      POSTGRES_PASSWORD: app',
      '      POSTGRES_DB: app',
      '    volumes:',
      '      - db_data:/var/lib/postgresql/data',
      '    healthcheck:',
      '      test: ["CMD-SHELL", "pg_isready -U app -d app"]',
      '      interval: 5s',
      '      timeout: 5s',
      '      retries: 10',
      'volumes:',
      '  db_data:',
    );
  }

  if (database === 'mongo') {
    lines.push(
      '  db:',
      '    image: mongo:7',
      '    networks:',
      '      - backend',
      '    environment:',
      '      MONGO_INITDB_ROOT_USERNAME: app',
      '      MONGO_INITDB_ROOT_PASSWORD: app',
      '    volumes:',
      '      - db_data:/data/db',
      '    healthcheck:',
      '      test: ["CMD", "mongosh", "--eval", "db.adminCommand(\'ping\')"]',
      '      interval: 5s',
      '      timeout: 5s',
      '      retries: 10',
      'volumes:',
      '  db_data:',
    );
  }

  lines.push('networks:', '  frontend:', '  backend:');
  return `${lines.join('\n')}\n`;
}

function renderMonorepoDocker(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  if (!config.monorepo) return [];
  const apiStack = parseStackKey(config.monorepo.apiStackKey, 'api');
  const webStack = parseStackKey(config.monorepo.webStackKey, 'web');
  const apiFramework = apiStack.framework?.id ?? null;
  const webFramework = webStack.framework?.id ?? null;
  const workspaceAware =
    apiStack.language.id === 'ts' && webStack.language.id === 'ts';

  const written: string[] = [];
  const apiDockerfile = workspaceAware
    ? workspaceNodeDockerfile(
        'api',
        apiFramework,
        appFilterName(projectDir, 'apps/api'),
      )
    : dockerfileFor('api', apiFramework, 'api');
  if (apiDockerfile) {
    if (writeIfAbsent(projectDir, 'apps/api/Dockerfile', apiDockerfile)) {
      written.push('apps/api/Dockerfile');
    }
    if (writeIfAbsent(projectDir, 'apps/api/.dockerignore', APP_DOCKERIGNORE)) {
      written.push('apps/api/.dockerignore');
    }
  }

  const webDockerfile = workspaceAware
    ? workspaceNodeDockerfile(
        'web',
        webFramework,
        appFilterName(projectDir, 'apps/web'),
      )
    : dockerfileFor('web', webFramework, 'web');
  if (webDockerfile) {
    if (writeIfAbsent(projectDir, 'apps/web/Dockerfile', webDockerfile)) {
      written.push('apps/web/Dockerfile');
    }
    if (writeIfAbsent(projectDir, 'apps/web/.dockerignore', APP_DOCKERIGNORE)) {
      written.push('apps/web/.dockerignore');
    }
  }
  if (workspaceAware && writeIfAbsent(projectDir, '.dockerignore', ROOT_DOCKERIGNORE)) {
    written.push('.dockerignore');
  }

  const apiPort = appPort('api', apiFramework);
  const apiInner = innerPort(apiFramework);
  const webPort = appPort('web', webFramework);
  const webInner = innerPort(webFramework);
  if (
    writeIfAbsent(
      projectDir,
      'docker-compose.yml',
      composeMonorepo(
        apiPort,
        apiInner,
        webPort,
        webInner,
        config.database,
        workspaceAware,
        apiStack,
      ),
    )
  ) {
    written.push('docker-compose.yml');
  }
  ensureEnvExample(projectDir, config.database, apiStack);

  return written;
}

function isWorkspaceAware(config: ProjectConfig): boolean {
  if (!config.monorepo) return false;
  const apiStack = parseStackKey(config.monorepo.apiStackKey, 'api');
  const webStack = parseStackKey(config.monorepo.webStackKey, 'web');
  return apiStack.language.id === 'ts' && webStack.language.id === 'ts';
}

function contractsPackageName(projectName: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');
  return `${slug || 'bota'}-contracts`;
}

function ensureWorkspaceDependency(
  projectDir: string,
  appPath: string,
  dependencyName: string,
): boolean {
  const pkgPath = path.join(projectDir, appPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    if (pkg.dependencies?.[dependencyName]) return false;
    pkg.dependencies = {
      ...(pkg.dependencies ?? {}),
      [dependencyName]: 'workspace:*',
    };
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    return true;
  } catch {
    // package.json inválido: não altera
    return false;
  }
}

function writeWorkspaceFiles(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  if (!isWorkspaceAware(config)) return [];

  const written: string[] = [];
  const workspacePath = path.join(projectDir, 'pnpm-workspace.yaml');
  if (!fs.existsSync(workspacePath)) {
    write(
      projectDir,
      'pnpm-workspace.yaml',
      "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    );
    written.push('pnpm-workspace.yaml');
  }

  const rootPackagePath = path.join(projectDir, 'package.json');
  const defaultScripts = {
    build: 'pnpm -r --if-present build',
    test: 'pnpm -r --if-present test',
    typecheck: 'pnpm -r --if-present typecheck',
  };
  if (!fs.existsSync(rootPackagePath)) {
    write(
      projectDir,
      'package.json',
      `${JSON.stringify(
        {
          name: config.name,
          private: true,
          packageManager: `pnpm@${PNPM_VERSION}`,
          scripts: defaultScripts,
        },
        null,
        2,
      )}\n`,
    );
    written.push('package.json');
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(rootPackagePath, 'utf8')) as {
        packageManager?: string;
        scripts?: Record<string, string>;
      };
      let changed = false;
      if (!pkg.packageManager) {
        pkg.packageManager = `pnpm@${PNPM_VERSION}`;
        changed = true;
      }
      pkg.scripts = pkg.scripts ?? {};
      for (const [key, value] of Object.entries(defaultScripts)) {
        if (!pkg.scripts[key]) {
          pkg.scripts[key] = value;
          changed = true;
        }
      }
      if (changed) {
        fs.writeFileSync(rootPackagePath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
        written.push('package.json');
      }
    } catch {
      // package.json inválido: não altera
    }
  }

  return written;
}

export function prepareMonorepoWorkspace(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  return writeWorkspaceFiles(projectDir, config);
}

function renderMonorepoBase(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  if (config.projectType !== 'monorepo' || !config.monorepo) return [];
  const written: string[] = [];
  const contractsName = contractsPackageName(config.name);
  const workspaceAware = isWorkspaceAware(config);
  const writeIfMissing = (relativePath: string, content: string): void => {
    if (fs.existsSync(path.join(projectDir, relativePath))) return;
    write(projectDir, relativePath, content);
    written.push(relativePath);
  };

  writeIfMissing(
    'packages/contracts/README.md',
    `# Contratos compartilhados — ${config.name}\n\nPacote \`${contractsName}\` com tipos compartilhados entre \`apps/api\` e \`apps/web\`.\n\nColoque aqui OpenAPI, JSON Schema ou tipos gerados.\nRegra: \`apps/web\` não importa código de \`apps/api\`; comunicação só via contrato HTTP.\n`,
  );
  writeIfMissing(
    'packages/contracts/package.json',
    `${JSON.stringify(
      {
        name: contractsName,
        version: '0.0.0',
        private: true,
        type: 'module',
        main: './dist/index.js',
        types: './dist/index.d.ts',
        exports: {
          '.': {
            types: './dist/index.d.ts',
            import: './dist/index.js',
          },
        },
        scripts: {
          build: 'tsc -p tsconfig.json',
          typecheck: 'tsc -p tsconfig.json --noEmit',
        },
        devDependencies: {
          typescript: '^7.1.2',
        },
      },
      null,
      2,
    )}\n`,
  );
  writeIfMissing(
    'packages/contracts/tsconfig.json',
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          rootDir: 'src',
          outDir: 'dist',
          declaration: true,
          strict: true,
          skipLibCheck: true,
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
  );
  writeIfMissing(
    'packages/contracts/src/index.ts',
    `export interface HealthResponse {
  status: 'ok';
  service: string;
}

export interface ApiError {
  error: string;
  message: string;
}

export const CONTRACTS_VERSION = '0.0.0';
`,
  );

  if (workspaceAware) {
    if (ensureWorkspaceDependency(projectDir, 'apps/api', contractsName)) {
      written.push('apps/api/package.json');
    }
    if (ensureWorkspaceDependency(projectDir, 'apps/web', contractsName)) {
      written.push('apps/web/package.json');
    }
  }

  writeIfMissing(
    'apps/api/AGENTS.md',
    '# apps/api\n\nLeia e siga `../../AGENTS.md` e o kit em `../../.bota/kit/`.\n\nEscopo: backend, domínio, persistência e contratos de API.\nNão altere `apps/web` diretamente.\n',
  );
  writeIfMissing(
    'apps/web/AGENTS.md',
    '# apps/web\n\nLeia e siga `../../AGENTS.md` e o kit em `../../.bota/kit/`.\n\nEscopo: UI, estado, rotas e acessibilidade.\nNão importe código de `apps/api`; comunique-se pelo contrato em `packages/contracts`.\n',
  );
  written.push(...writeWorkspaceFiles(projectDir, config));
  return written;
}

function renderDocker(
  projectDir: string,
  config: ProjectConfig,
  stack: StackSelection,
): string[] {
  if (config.projectType === 'monorepo') {
    return renderMonorepoDocker(projectDir, config);
  }

  const frameworkId = stack.framework?.id ?? null;

  // Laravel usa Sail (comandos da receita); não duplicar Dockerfile/compose.
  if (frameworkId === 'laravel') return [];

  const dockerfile = dockerfileFor(config.projectType, frameworkId, config.name);
  if (!dockerfile) return [];

  const written: string[] = [];
  if (writeIfAbsent(projectDir, 'Dockerfile', dockerfile)) {
    written.push('Dockerfile');
  }
  if (writeIfAbsent(projectDir, '.dockerignore', APP_DOCKERIGNORE)) {
    written.push('.dockerignore');
  }

  const port = appPort(config.projectType, frameworkId);
  const inner = innerPort(frameworkId);
  if (
    writeIfAbsent(
      projectDir,
      'docker-compose.yml',
      composeFile(port, inner, config.database, stack),
    )
  ) {
    written.push('docker-compose.yml');
  }
  ensureEnvExample(projectDir, config.database, stack);

  return written;
}

function renderCi(
  projectDir: string,
  config: ProjectConfig,
  stack: StackSelection,
): string[] {
  const frameworkId = stack.framework?.id ?? null;
  const languageId = stack.language.id;
  const lines = [
    'name: CI',
    '',
    'on:',
    '  push:',
    '    branches: [main]',
    '  pull_request:',
    '',
    'jobs:',
    '  check:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
  ];

  if (languageId === 'ts') {
    lines.push(
      '      - uses: pnpm/action-setup@v4',
      '        with:',
      `          version: ${PNPM_VERSION}`,
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: 24',
      '          cache: pnpm',
      '      - run: pnpm install --frozen-lockfile',
    );
    const pkgPath = path.join(projectDir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      if (pkg.scripts?.build) lines.push('      - run: pnpm build');
      if (pkg.scripts?.test) lines.push('      - run: pnpm test');
    }
  } else if (languageId === 'php') {
    lines.push(
      '      - uses: shivammathur/setup-php@v2',
      '        with:',
      "          php-version: '8.3'",
      '          tools: composer',
      '      - run: composer install --no-interaction --prefer-dist',
    );
    if (frameworkId === 'laravel') lines.push('      - run: php artisan --version');
    if (frameworkId === 'symfony') lines.push('      - run: php bin/console --version');
  } else if (languageId === 'python') {
    lines.push(
      '      - uses: astral-sh/setup-uv@v6',
      '      - run: uv sync',
    );
    if (frameworkId === 'fastapi') {
      lines.push(
        '      - run: uv run python -c "from main import app"',
      );
    } else if (frameworkId === 'django') {
      lines.push('      - run: uv run python manage.py check');
    }
  } else if (languageId === 'go') {
    lines.push(
      '      - uses: actions/setup-go@v5',
      '        with:',
      '          go-version: stable',
      '      - run: go build ./...',
    );
  } else if (languageId === 'rust') {
    lines.push(
      '      - uses: dtolnay/rust-toolchain@stable',
      '      - run: cargo check',
    );
  }

  const content = `${lines.join('\n')}\n`;
  const target = '.github/workflows/ci.yml';
  if (!writeIfAbsent(projectDir, target, content)) return [];
  return [target];
}

function monorepoCiSteps(
  projectDir: string,
  appPath: string,
  stack: StackSelection,
): string[] {
  const frameworkId = stack.framework?.id ?? null;
  const steps: string[] = [];

  if (stack.language.id === 'ts') {
    steps.push(
      '      - uses: pnpm/action-setup@v4',
      '        with:',
      `          version: ${PNPM_VERSION}`,
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: 24',
      '          cache: pnpm',
      '          cache-dependency-path: ' + appPath + '/pnpm-lock.yaml',
      '      - run: pnpm install --frozen-lockfile',
      '        working-directory: ' + appPath,
    );
    const pkgPath = path.join(projectDir, appPath, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      if (pkg.scripts?.build) {
        steps.push('      - run: pnpm build', '        working-directory: ' + appPath);
      }
      if (pkg.scripts?.test) {
        steps.push('      - run: pnpm test', '        working-directory: ' + appPath);
      }
      if (pkg.scripts?.typecheck) {
        steps.push('      - run: pnpm typecheck', '        working-directory: ' + appPath);
      }
    }
  } else if (stack.language.id === 'php') {
    steps.push(
      '      - uses: shivammathur/setup-php@v2',
      '        with:',
      "          php-version: '8.3'",
      '          tools: composer',
      '      - run: composer install --no-interaction --prefer-dist',
      '        working-directory: ' + appPath,
    );
    if (frameworkId === 'laravel') {
      steps.push('      - run: php artisan --version', '        working-directory: ' + appPath);
    }
    if (frameworkId === 'symfony') {
      steps.push('      - run: php bin/console --version', '        working-directory: ' + appPath);
    }
  } else if (stack.language.id === 'python') {
    steps.push(
      '      - uses: astral-sh/setup-uv@v6',
      '      - run: uv sync',
      '        working-directory: ' + appPath,
    );
    if (frameworkId === 'fastapi') {
      steps.push('      - run: uv run python -c "from main import app"', '        working-directory: ' + appPath);
    } else if (frameworkId === 'django') {
      steps.push('      - run: uv run python manage.py check', '        working-directory: ' + appPath);
    }
  }

  return steps;
}

function renderMonorepoCi(projectDir: string, config: ProjectConfig): string[] {
  if (!config.monorepo) return [];
  const apiStack = parseStackKey(config.monorepo.apiStackKey, 'api');
  const webStack = parseStackKey(config.monorepo.webStackKey, 'web');
  const workspaceAware = isWorkspaceAware(config);
  const lines = [
    'name: CI',
    '',
    'on:',
    '  push:',
    '    branches: [main]',
    '  pull_request:',
    '',
    'jobs:',
    '  check:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
  ];

  if (workspaceAware) {
    lines.push(
      '      - uses: pnpm/action-setup@v4',
      '        with:',
      `          version: ${PNPM_VERSION}`,
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: 24',
      '          cache: pnpm',
      '      - run: pnpm install --frozen-lockfile',
      '      - run: pnpm typecheck',
      '      - run: pnpm build',
      '      - run: pnpm test',
    );
  } else {
    lines.push(...monorepoCiSteps(projectDir, 'apps/api', apiStack));
    lines.push(...monorepoCiSteps(projectDir, 'apps/web', webStack));
  }

  const target = '.github/workflows/ci.yml';
  if (!writeIfAbsent(projectDir, target, `${lines.join('\n')}\n`)) return [];
  return [target];
}

function renderArchitectureDoc(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  if (config.projectType === 'docs') return [];
  const target = 'docs/adr/0001-architecture.md';
  if (fs.existsSync(path.join(projectDir, target))) return [];
  write(
    projectDir,
    target,
    `# ADR 0001 — Arquitetura inicial\n\n- Projeto: ${config.name}\n- Arquitetura escolhida: ${architectureLabelFor(config.architecture)}\n- Banco de dados: ${databaseLabelFor(config.database)}\n\nDecisão gerada pelo BOTA na criação do projeto. Atualize este registro quando a arquitetura evoluir.\n`,
  );
  return [target];
}

function renderIntegrationTestsDoc(
  projectDir: string,
  config: ProjectConfig,
): string[] {
  const target = 'tests/integration/README.md';
  if (fs.existsSync(path.join(projectDir, target))) return [];
  write(
    projectDir,
    target,
    `# Testes de integração — ${config.name}\n\nColoque aqui testes que exercitem fronteiras reais (HTTP, banco, processo).\nUse fakes/dublês nos testes unitários e mantenha estes testes determinísticos.\n`,
  );
  return [target];
}

export function renderProjectExtras(
  projectDir: string,
  config: ProjectConfig,
  stack: StackSelection,
): string[] {
  const written: string[] = [];
  const extras = config.extras;
  written.push(...renderMonorepoBase(projectDir, config));
  written.push(...ensureGitignoreFiles(projectDir, config));

  if (config.projectType === 'monorepo' && config.monorepo) {
    const apiStack = parseStackKey(config.monorepo.apiStackKey, 'api');
    const webStack = parseStackKey(config.monorepo.webStackKey, 'web');
    ensurePnpmPackageManager(path.join(projectDir, 'package.json'));
    if (apiStack.language.id === 'ts') {
      ensurePnpmPackageManager(path.join(projectDir, 'apps', 'api', 'package.json'));
    }
    if (webStack.language.id === 'ts') {
      ensurePnpmPackageManager(path.join(projectDir, 'apps', 'web', 'package.json'));
    }
  } else if (stack.language.id === 'ts') {
    ensurePnpmPackageManager(path.join(projectDir, 'package.json'));
  }

  if (extras.includes('docker')) {
    written.push(...renderDocker(projectDir, config, stack));
  }
  if (extras.includes('ci')) {
    if (config.projectType === 'monorepo') {
      written.push(...renderMonorepoCi(projectDir, config));
    } else {
      written.push(...renderCi(projectDir, config, stack));
    }
  }
  if (extras.includes('integration-tests')) {
    written.push(...renderIntegrationTestsDoc(projectDir, config));
  }

  written.push(...renderArchitectureDoc(projectDir, config));
  return [...new Set(written)];
}
