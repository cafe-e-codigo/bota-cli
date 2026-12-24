import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  configureDatabase,
  databaseCommands,
  databaseComposeEnvironment,
  databaseVerify,
} from '../src/database.js';
import { parseStackKey } from '../src/catalog.js';
import type { RecipeContext } from '../src/types.js';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bota-db-'));
}

function ctx(overrides: Partial<RecipeContext> = {}): RecipeContext {
  return {
    projectName: 'demo',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'postgres',
    architecture: 'simple',
    extras: [],
    ...overrides,
  };
}

test('Nest + postgres configura TypeORM, importa módulo e escreve envs', () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'app.module.ts'),
      "import { Module } from '@nestjs/common';\n@Module({ imports: [], providers: [] })\nexport class AppModule {}\n",
    );
    const stack = parseStackKey('ts::nest', 'api');
    const context = ctx();
    const commands = databaseCommands(context, stack);
    assert.ok(commands.some((c) => c.args.includes('pg')));
    configureDatabase(dir, stack, context);

    const moduleSource = fs.readFileSync(
      path.join(dir, 'src', 'database', 'database.module.ts'),
      'utf8',
    );
    assert.match(moduleSource, /TypeOrmModule\.forRootAsync/);
    assert.match(moduleSource, /type: 'postgres'/);
    const appModule = fs.readFileSync(path.join(dir, 'src', 'app.module.ts'), 'utf8');
    assert.match(appModule, /DatabaseModule/);
    assert.match(appModule, /imports: \[DatabaseModule\]/);
    assert.match(fs.readFileSync(path.join(dir, '.env.example'), 'utf8'), /@db:5432/);
    assert.match(fs.readFileSync(path.join(dir, '.env'), 'utf8'), /@localhost:5432/);
    assert.deepEqual(databaseVerify(stack, context), ['src/database/database.module.ts']);
    assert.deepEqual(databaseComposeEnvironment(stack, context.database), [
      '      DATABASE_URL: "postgresql://app:app@db:5432/app"',
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Nest + sqlite usa sql.js sem dependência nativa', () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const stack = parseStackKey('ts::nest', 'api');
    const context = ctx({ database: 'sqlite' });
    const commands = databaseCommands(context, stack);
    assert.ok(commands.some((c) => c.args.includes('sql.js')));
    configureDatabase(dir, stack, context);
    const moduleSource = fs.readFileSync(
      path.join(dir, 'src', 'database', 'database.module.ts'),
      'utf8',
    );
    assert.match(moduleSource, /type: 'sqljs'/);
    assert.equal(fs.existsSync(path.join(dir, 'data', '.gitkeep')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Fastify + mongo cria plugin autoload com healthcheck', () => {
  const dir = tempDir();
  try {
    const stack = parseStackKey('ts::fastify', 'api');
    const context = ctx({ database: 'mongo' });
    assert.ok(databaseCommands(context, stack).some((c) => c.args.includes('mongodb')));
    configureDatabase(dir, stack, context);
    const plugin = fs.readFileSync(path.join(dir, 'plugins', 'database.js'), 'utf8');
    assert.match(plugin, /MongoClient/);
    assert.match(plugin, /\/health\/db/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('FastAPI + sqlite gera SQLAlchemy e rota /health/db', () => {
  const dir = tempDir();
  try {
    const stack = parseStackKey('python::fastapi', 'api');
    const context = ctx({ database: 'sqlite' });
    assert.ok(databaseCommands(context, stack).some((c) => c.args.includes('sqlalchemy')));
    configureDatabase(dir, stack, context);
    assert.match(
      fs.readFileSync(path.join(dir, 'database.py'), 'utf8'),
      /create_engine/,
    );
    assert.match(
      fs.readFileSync(path.join(dir, 'main.py'), 'utf8'),
      /\/health\/db/,
    );
    assert.match(
      fs.readFileSync(path.join(dir, '.env'), 'utf8'),
      /sqlite:\/\/\/\.\/data\/app\.db/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('FastAPI + postgres usa URL com driver psycopg', () => {
  const stack = parseStackKey('python::fastapi', 'api');
  const context = ctx({ database: 'postgres' });
  assert.ok(
    databaseCommands(context, stack)
      .flatMap((c) => c.args)
      .includes('psycopg[binary]'),
  );
  assert.deepEqual(databaseComposeEnvironment(stack, 'postgres'), [
    '      DATABASE_URL: "postgresql+psycopg://app:app@db:5432/app"',
  ]);
});

test('Django + postgres configura dj-database-url em settings', () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'config', 'settings.py'), 'BASE_DIR = "."\n');
    const stack = parseStackKey('python::django', 'api');
    const context = ctx({ database: 'postgres' });
    assert.ok(
      databaseCommands(context, stack)
        .flatMap((c) => c.args)
        .includes('psycopg[binary]'),
    );
    configureDatabase(dir, stack, context);
    const settings = fs.readFileSync(path.join(dir, 'config', 'settings.py'), 'utf8');
    assert.match(settings, /dj_database_url/);
    assert.match(settings, /BOTA database/);
    assert.deepEqual(databaseVerify(stack, context), ['.env.example']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Laravel + postgres atualiza .env e detecta host do Sail', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, '.env'), 'APP_NAME=Demo\n');
    fs.writeFileSync(
      path.join(dir, 'compose.yaml'),
      'services:\n  pgsql:\n    image: postgres:17\n',
    );
    const stack = parseStackKey('php::laravel', 'api');
    const context = ctx({ database: 'postgres' });
    configureDatabase(dir, stack, context);
    const env = fs.readFileSync(path.join(dir, '.env'), 'utf8');
    assert.match(env, /DB_CONNECTION=pgsql/);
    assert.match(env, /DB_HOST=pgsql/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Symfony + postgres instala orm-pack e gera DATABASE_URL', () => {
  const dir = tempDir();
  try {
    const stack = parseStackKey('php::symfony', 'api');
    const context = ctx({ database: 'postgres' });
    assert.ok(
      databaseCommands(context, stack)
        .flatMap((c) => c.args)
        .includes('symfony/orm-pack'),
    );
    configureDatabase(dir, stack, context);
    assert.match(
      fs.readFileSync(path.join(dir, '.env'), 'utf8'),
      /serverVersion=17/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Fastify + sqlite eleva engines.node e Django carrega .env', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fastify-demo' }));
    const fastify = parseStackKey('ts::fastify', 'api');
    configureDatabase(dir, fastify, ctx({ database: 'sqlite' }));
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      engines?: { node?: string };
    };
    assert.equal(pkg.engines?.node, '>=22.5');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const djangoDir = tempDir();
  try {
    fs.mkdirSync(path.join(djangoDir, 'config'), { recursive: true });
    fs.writeFileSync(path.join(djangoDir, 'config', 'settings.py'), 'BASE_DIR = "."\n');
    const django = parseStackKey('python::django', 'api');
    configureDatabase(djangoDir, django, ctx({ database: 'sqlite' }));
    const settings = fs.readFileSync(path.join(djangoDir, 'config', 'settings.py'), 'utf8');
    assert.match(settings, /load_dotenv/);
    assert.match(
      databaseCommands(ctx({ database: 'sqlite' }), django)
        .flatMap((c) => c.args)
        .join(' '),
      /python-dotenv/,
    );
  } finally {
    fs.rmSync(djangoDir, { recursive: true, force: true });
  }
});

test('Laravel + postgres usa DB_* e não publica DATABASE_URL divergente', () => {
  const laravel = parseStackKey('php::laravel', 'api');
  const env = databaseComposeEnvironment(laravel, 'postgres');
  assert.ok(env.some((line) => line.includes('DB_CONNECTION: "pgsql"')));
  assert.ok(env.some((line) => line.includes('DB_HOST: "db"')));
  assert.ok(!env.some((line) => line.includes('DATABASE_URL')));
});
