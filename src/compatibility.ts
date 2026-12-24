import { stackLabelFor } from './catalog.js';
import type {
  DatabaseId,
  ExtraId,
  ProjectTypeId,
  StackSelection,
} from './types.js';

const DATABASE_ORDER: DatabaseId[] = ['none', 'postgres', 'sqlite', 'mongo'];

const MATRIX: Record<string, DatabaseId[]> = {
  nest: ['none', 'postgres', 'sqlite', 'mongo'],
  fastify: ['none', 'postgres', 'sqlite', 'mongo'],
  fastapi: ['none', 'postgres', 'sqlite', 'mongo'],
  django: ['none', 'postgres', 'sqlite'],
  laravel: ['none', 'postgres'],
  symfony: ['none', 'postgres'],
};

export function supportedDatabasesFor(
  stack: StackSelection,
  projectType: ProjectTypeId,
  _extras: ExtraId[] = [],
): DatabaseId[] {
  if (projectType !== 'api' && projectType !== 'monorepo') {
    return ['none'];
  }
  const frameworkId = stack.framework?.id ?? '';
  const supported = MATRIX[frameworkId] ?? ['none'];
  return DATABASE_ORDER.filter((database) => supported.includes(database));
}

export function assertDatabaseSupported(
  stack: StackSelection,
  projectType: ProjectTypeId,
  database: DatabaseId,
  extras: ExtraId[] = [],
): void {
  const supported = supportedDatabasesFor(stack, projectType, extras);
  if (supported.includes(database)) return;
  throw new Error(
    `Banco ${database} não é suportado para ${stackLabelFor(stack)} neste tipo de projeto. Opções: ${supported.join(', ')}`,
  );
}


