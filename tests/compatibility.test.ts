import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import {
  assertDatabaseSupported,
  supportedDatabasesFor,
} from '../src/compatibility.js';

test('banco só é oferecido para projetos com backend', () => {
  const web = parseStackKey('ts::react', 'web');
  assert.deepEqual(supportedDatabasesFor(web, 'web'), ['none']);
  const cli = parseStackKey('ts::nenhum', 'cli');
  assert.deepEqual(supportedDatabasesFor(cli, 'cli'), ['none']);
});

test('matriz de bancos é explícita por stack', () => {
  assert.deepEqual(supportedDatabasesFor(parseStackKey('ts::nest', 'api'), 'api'), [
    'none',
    'postgres',
    'sqlite',
    'mongo',
  ]);
  assert.deepEqual(supportedDatabasesFor(parseStackKey('ts::fastify', 'api'), 'api'), [
    'none',
    'postgres',
    'sqlite',
    'mongo',
  ]);
  assert.deepEqual(supportedDatabasesFor(parseStackKey('python::fastapi', 'api'), 'api'), [
    'none',
    'postgres',
    'sqlite',
    'mongo',
  ]);
  assert.deepEqual(supportedDatabasesFor(parseStackKey('python::django', 'api'), 'api'), [
    'none',
    'postgres',
    'sqlite',
  ]);
  assert.deepEqual(supportedDatabasesFor(parseStackKey('php::laravel', 'api'), 'api'), [
    'none',
    'postgres',
  ]);
  assert.deepEqual(supportedDatabasesFor(parseStackKey('php::symfony', 'api'), 'api'), [
    'none',
    'postgres',
  ]);
});

test('assertDatabaseSupported rejeita combinação não implementada com mensagem clara', () => {
  assert.throws(
    () => assertDatabaseSupported(parseStackKey('php::symfony', 'api'), 'api', 'sqlite'),
    /Banco sqlite não é suportado para TypeScript|Banco sqlite não é suportado para PHP · Symfony/,
  );
  assert.doesNotThrow(() =>
    assertDatabaseSupported(parseStackKey('ts::nest', 'api'), 'api', 'mongo'),
  );
});
