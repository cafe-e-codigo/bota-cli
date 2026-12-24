import fs from 'node:fs';
import path from 'node:path';
import { supportedDatabasesFor } from './compatibility.js';
import type {
  CommandSpec,
  DatabaseId,
  RecipeContext,
  StackSelection,
} from './types.js';

function frameworkId(stack: StackSelection): string {
  return stack.framework?.id ?? '';
}

export function databaseComposeUrl(
  stack: StackSelection,
  database: DatabaseId,
): string | null {
  if (database === 'none') return null;
  if (database === 'postgres') {
    if (frameworkId(stack) === 'fastapi') {
      return 'postgresql+psycopg://app:app@db:5432/app';
    }
    if (frameworkId(stack) === 'symfony') {
      return 'postgresql://app:app@db:5432/app?serverVersion=17&charset=utf8';
    }
    return 'postgresql://app:app@db:5432/app';
  }
  if (database === 'mongo') {
    return 'mongodb://app:app@db:27017/app?authSource=admin';
  }
  if (frameworkId(stack) === 'fastapi' || frameworkId(stack) === 'django') {
    return 'sqlite:///./data/app.db';
  }
  return 'file:./data/app.db';
}

export function databaseLocalUrl(
  stack: StackSelection,
  database: DatabaseId,
): string | null {
  const url = databaseComposeUrl(stack, database);
  if (!url) return null;
  if (database === 'postgres' || database === 'mongo') {
    return url.replace('@db', '@localhost');
  }
  return url;
}

export function databaseEnvVars(
  stack: StackSelection,
  database: DatabaseId,
  mode: 'local' | 'compose',
): Record<string, string> {
  if (database === 'none') return {};
  const url =
    mode === 'compose'
      ? databaseComposeUrl(stack, database)
      : databaseLocalUrl(stack, database);
  if (!url) return {};

  if (frameworkId(stack) === 'laravel' && database === 'postgres') {
    return {
      DB_CONNECTION: 'pgsql',
      DB_HOST: mode === 'compose' ? 'db' : '127.0.0.1',
      DB_PORT: '5432',
      DB_DATABASE: 'app',
      DB_USERNAME: 'app',
      DB_PASSWORD: 'app',
    };
  }

  return { DATABASE_URL: url };
}

export function databaseComposeEnvironment(
  stack: StackSelection,
  database: DatabaseId,
): string[] {
  const vars = databaseEnvVars(stack, database, 'compose');
  return Object.entries(vars).map(
    ([key, value]) => `      ${key}: "${value}"`,
  );
}

function upsertEnv(content: string, values: Record<string, string>): string {
  const lines = content.split(/\r?\n/);
  const remaining = new Map(Object.entries(values));
  const updated = lines.map((line) => {
    for (const [key, value] of remaining) {
      if (line.startsWith(`${key}=`)) {
        remaining.delete(key);
        return `${key}=${value}`;
      }
    }
    return line;
  });
  while (updated.length > 0 && updated[updated.length - 1] === '') updated.pop();
  for (const [key, value] of remaining) updated.push(`${key}=${value}`);
  return `${updated.join('\n')}\n`;
}

function writeEnvFiles(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
  extra: Record<string, string> = {},
): void {
  const examplePath = path.join(projectDir, '.env.example');
  const envPath = path.join(projectDir, '.env');
  const exampleValues = {
    ...databaseEnvVars(stack, database, 'compose'),
    ...extra,
  };
  const localValues = {
    ...databaseEnvVars(stack, database, 'local'),
    ...extra,
  };

  if (Object.keys(exampleValues).length > 0) {
    const current = fs.existsSync(examplePath)
      ? fs.readFileSync(examplePath, 'utf8')
      : '';
    fs.writeFileSync(examplePath, upsertEnv(current, exampleValues), 'utf8');
  }

  if (Object.keys(localValues).length > 0) {
    const current = fs.existsSync(envPath)
      ? fs.readFileSync(envPath, 'utf8')
      : '';
    fs.writeFileSync(envPath, upsertEnv(current, localValues), 'utf8');
  }
}

function ensureDataDir(projectDir: string): void {
  fs.mkdirSync(path.join(projectDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'data', '.gitkeep'), '');
}

function writeFile(projectDir: string, relativePath: string, content: string): void {
  const target = path.join(projectDir, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

function setPackageNodeEngine(projectDir: string, range: string): void {
  const pkgPath = path.join(projectDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      engines?: Record<string, string>;
    };
    pkg.engines = { ...(pkg.engines ?? {}), node: range };
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  } catch {
    // package.json inválido: não altera
  }
}

export function databaseCommands(
  ctx: RecipeContext,
  stack: StackSelection,
): CommandSpec[] {
  if (ctx.database === 'none') return [];
  const supported = supportedDatabasesFor(stack, ctx.projectType, ctx.extras);
  if (!supported.includes(ctx.database)) return [];

  const id = frameworkId(stack);
  if (id === 'nest') {
    const driver =
      ctx.database === 'postgres'
        ? 'pg'
        : ctx.database === 'sqlite'
          ? 'sql.js'
          : 'mongodb';
    return [
      {
        command: 'pnpm',
        args: ['add', '@nestjs/config', '@nestjs/typeorm', 'typeorm', driver],
        cwd: 'project',
      },
    ];
  }

  if (id === 'fastify') {
    if (ctx.database === 'postgres') {
      return [{ command: 'pnpm', args: ['add', 'pg'], cwd: 'project' }];
    }
    if (ctx.database === 'mongo') {
      return [{ command: 'pnpm', args: ['add', 'mongodb'], cwd: 'project' }];
    }
    return [];
  }

  if (id === 'fastapi') {
    if (ctx.database === 'postgres') {
      return [
        {
          command: 'uv',
          args: ['add', 'sqlalchemy', 'psycopg[binary]'],
          cwd: 'project',
        },
      ];
    }
    if (ctx.database === 'sqlite') {
      return [{ command: 'uv', args: ['add', 'sqlalchemy'], cwd: 'project' }];
    }
    if (ctx.database === 'mongo') {
      return [{ command: 'uv', args: ['add', 'motor'], cwd: 'project' }];
    }
  }

  if (id === 'django') {
    if (ctx.database === 'postgres') {
      return [
        {
          command: 'uv',
          args: ['add', 'dj-database-url', 'python-dotenv', 'psycopg[binary]'],
          cwd: 'project',
        },
      ];
    }
    if (ctx.database === 'sqlite') {
      return [
        {
          command: 'uv',
          args: ['add', 'dj-database-url', 'python-dotenv'],
          cwd: 'project',
        },
      ];
    }
  }

  if (id === 'symfony' && ctx.database === 'postgres') {
    return [
      {
        command: 'composer',
        args: ['require', 'symfony/orm-pack', '--no-interaction'],
        cwd: 'project',
      },
    ];
  }

  return [];
}

export function databaseVerify(
  stack: StackSelection,
  ctx: RecipeContext,
): string[] {
  if (ctx.database === 'none') return [];
  const supported = supportedDatabasesFor(stack, ctx.projectType, ctx.extras);
  if (!supported.includes(ctx.database)) return [];
  const id = frameworkId(stack);
  if (id === 'nest') return ['src/database/database.module.ts'];
  if (id === 'fastify') return ['plugins/database.js'];
  if (id === 'fastapi') return ['database.py'];
  if (id === 'django') return ['.env.example'];
  if (id === 'laravel') return ['.env.example'];
  if (id === 'symfony') return ['.env.example'];
  return [];
}

function configureNestDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  const type =
    database === 'postgres'
      ? 'postgres'
      : database === 'sqlite'
        ? 'sqljs'
        : 'mongodb';
  const localUrl = databaseLocalUrl(stack, database) ?? '';
  const moduleSource = `import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>('DATABASE_URL') ?? ${JSON.stringify(localUrl)};
        return {
          type: '${type}' as const,
          ${
            database === 'sqlite'
              ? "location: url.replace(/^file:/, ''),\n          autoSave: true,"
              : 'url,'
          }
          autoLoadEntities: true,
          synchronize: false,
        };
      },
    }),
  ],
})
export class DatabaseModule {}
`;
  writeFile(projectDir, 'src/database/database.module.ts', moduleSource);

  const appModulePath = path.join(projectDir, 'src', 'app.module.ts');
  if (fs.existsSync(appModulePath)) {
    let source = fs.readFileSync(appModulePath, 'utf8');
    if (!source.includes('DatabaseModule')) {
      source = `import { DatabaseModule } from './database/database.module.js';\n${source}`;
      if (/imports\s*:\s*\[\s*\]/.test(source)) {
        source = source.replace(/imports\s*:\s*\[\s*\]/, 'imports: [DatabaseModule]');
      } else if (/imports\s*:\s*\[/.test(source)) {
        source = source.replace(/imports\s*:\s*\[/, 'imports: [DatabaseModule, ');
      } else {
        source = source.replace(/@Module\(\{/, '@Module({\n  imports: [DatabaseModule],');
      }
      fs.writeFileSync(appModulePath, source, 'utf8');
    }
  }
}

function configureFastifyDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  const localUrl = databaseLocalUrl(stack, database) ?? '';
  let source: string;
  if (database === 'postgres') {
    source = `'use strict'

const fp = require('fastify-plugin')
const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || ${JSON.stringify(localUrl)}
})

module.exports = fp(async function databasePlugin(fastify) {
  fastify.decorate('db', pool)
  fastify.get('/health/db', async () => {
    await pool.query('SELECT 1')
    return { status: 'ok', database: 'postgres' }
  })
  fastify.addHook('onClose', async () => {
    await pool.end()
  })
})
`;
  } else if (database === 'sqlite') {
    source = `'use strict'

const fs = require('node:fs')
const path = require('node:path')
const fp = require('fastify-plugin')
const { DatabaseSync } = require('node:sqlite')

const rawUrl = process.env.DATABASE_URL || ${JSON.stringify(localUrl)}
const filePath = path.resolve(rawUrl.replace(/^file:/, ''))
fs.mkdirSync(path.dirname(filePath), { recursive: true })
const db = new DatabaseSync(filePath)

module.exports = fp(async function databasePlugin(fastify) {
  fastify.decorate('db', db)
  fastify.get('/health/db', async () => {
    db.prepare('SELECT 1 AS ok').get()
    return { status: 'ok', database: 'sqlite' }
  })
  fastify.addHook('onClose', async () => {
    db.close()
  })
})
`;
  } else {
    source = `'use strict'

const fp = require('fastify-plugin')
const { MongoClient } = require('mongodb')

const client = new MongoClient(
  process.env.DATABASE_URL || ${JSON.stringify(localUrl)}
)

module.exports = fp(async function databasePlugin(fastify) {
  fastify.decorate('db', client)
  fastify.get('/health/db', async () => {
    await client.db().command({ ping: 1 })
    return { status: 'ok', database: 'mongo' }
  })
  fastify.addHook('onClose', async () => {
    await client.close()
  })
})
`;
  }
  writeFile(projectDir, 'plugins/database.js', source);
  if (database === 'sqlite') {
    setPackageNodeEngine(projectDir, '>=22.5');
  }
}

function configureFastApiDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  const localUrl = databaseLocalUrl(stack, database) ?? '';
  if (database === 'mongo') {
    writeFile(
      projectDir,
      'database.py',
      `import os

from motor.motor_asyncio import AsyncIOMotorClient

DATABASE_URL = os.getenv("DATABASE_URL", ${JSON.stringify(localUrl)})
client = AsyncIOMotorClient(DATABASE_URL)
database = client.get_default_database()


async def check_database() -> bool:
    await client.admin.command("ping")
    return True
`,
    );
    writeFile(
      projectDir,
      'main.py',
      `import os

from fastapi import FastAPI, HTTPException

from database import check_database

app = FastAPI()


@app.get("/")
def read_root() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/db")
async def health_db() -> dict[str, str]:
    try:
        await check_database()
    except Exception as exc:  # pragma: no cover - depende do banco externo
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok", "database": "mongo"}
`,
    );
    return;
  }

  writeFile(
    projectDir,
    'database.py',
    `import os
from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", ${JSON.stringify(localUrl)})
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database() -> bool:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return True
`,
  );
  writeFile(
    projectDir,
    'main.py',
    `from fastapi import FastAPI, HTTPException

from database import check_database

app = FastAPI()


@app.get("/")
def read_root() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/db")
def health_db() -> dict[str, str]:
    try:
        check_database()
    except Exception as exc:  # pragma: no cover - depende do banco externo
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok", "database": "${database}"}
`,
  );
}

function configureDjangoDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  const settingsPath = path.join(projectDir, 'config', 'settings.py');
  if (!fs.existsSync(settingsPath)) return;
  const localUrl = databaseLocalUrl(stack, database) ?? '';
  let source = fs.readFileSync(settingsPath, 'utf8');
  const marker = '# BOTA database';
  if (!source.includes(marker)) {
    source += `\n\n${marker}
import os
import dj_database_url
from dotenv import load_dotenv

load_dotenv(BASE_DIR / ".env")

DATABASES = {
    "default": dj_database_url.config(
        default=os.environ.get("DATABASE_URL", ${JSON.stringify(localUrl)}),
        conn_max_age=600,
    )
}
`;
    fs.writeFileSync(settingsPath, source, 'utf8');
  }
}

function configureLaravelDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  if (database !== 'postgres') return;
  const envPath = path.join(projectDir, '.env');
  let host = '127.0.0.1';
  for (const composeName of ['compose.yaml', 'docker-compose.yml']) {
    const composePath = path.join(projectDir, composeName);
    if (fs.existsSync(composePath)) {
      const compose = fs.readFileSync(composePath, 'utf8');
      if (/^\s{2}pgsql:/m.test(compose)) host = 'pgsql';
      else if (/^\s{2}db:/m.test(compose)) host = 'db';
    }
  }
  writeEnvFiles(projectDir, stack, database, { DB_HOST: host });
  if (fs.existsSync(envPath)) {
    const current = fs.readFileSync(envPath, 'utf8');
    fs.writeFileSync(envPath, upsertEnv(current, { DB_HOST: host }), 'utf8');
  }
}

function configureSymfonyDatabase(
  projectDir: string,
  stack: StackSelection,
  database: DatabaseId,
): void {
  if (database !== 'postgres') return;
  writeEnvFiles(projectDir, stack, database);
}

export function configureDatabase(
  projectDir: string,
  stack: StackSelection,
  ctx: RecipeContext,
): void {
  if (ctx.database === 'none') return;
  const supported = supportedDatabasesFor(stack, ctx.projectType, ctx.extras);
  if (!supported.includes(ctx.database)) {
    throw new Error(
      `Banco ${ctx.database} não é suportado para ${stack.framework?.label ?? stack.language.label}`,
    );
  }

  const id = frameworkId(stack);
  if (id === 'nest') configureNestDatabase(projectDir, stack, ctx.database);
  else if (id === 'fastify') configureFastifyDatabase(projectDir, stack, ctx.database);
  else if (id === 'fastapi') configureFastApiDatabase(projectDir, stack, ctx.database);
  else if (id === 'django') configureDjangoDatabase(projectDir, stack, ctx.database);
  else if (id === 'laravel') configureLaravelDatabase(projectDir, stack, ctx.database);
  else if (id === 'symfony') configureSymfonyDatabase(projectDir, stack, ctx.database);

  if (ctx.database === 'sqlite') ensureDataDir(projectDir);
  if (id !== 'laravel') writeEnvFiles(projectDir, stack, ctx.database);
}
