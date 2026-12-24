import assert from 'node:assert/strict';
import test from 'node:test';
import {
  firstCursor,
  initialCursor,
  lastCursor,
  moveCursor,
  selectableIndexes,
} from '../src/menu-state.js';
import type { MenuEntry } from '../src/tui.js';

const entries: MenuEntry<string>[] = [
  { type: 'group', label: 'TypeScript + Node' },
  { type: 'option', value: 'ts::nest', label: 'NestJS' },
  { type: 'option', value: 'ts::fastify', label: 'Fastify' },
  { type: 'group', label: 'PHP' },
  { type: 'option', value: 'php::laravel', label: 'Laravel' },
  { type: 'option', value: 'php::symfony', label: 'Symfony' },
];

test('selectableIndexes ignora cabeçalhos de grupo', () => {
  assert.deepEqual(selectableIndexes(entries), [1, 2, 4, 5]);
});

test('initialCursor encontra o valor inicial ou cai na primeira opção', () => {
  assert.equal(initialCursor(entries, 'php::laravel'), 4);
  assert.equal(initialCursor(entries, 'nao-existe'), 1);
});

test('moveCursor pula grupos e dá a volta', () => {
  assert.equal(moveCursor(entries, 1, 1), 2);
  assert.equal(moveCursor(entries, 2, 1), 4);
  assert.equal(moveCursor(entries, 1, -1), 5);
  assert.equal(moveCursor(entries, 5, 1), 1);
});

test('firstCursor e lastCursor respeitam opções selecionáveis', () => {
  assert.equal(firstCursor(entries), 1);
  assert.equal(lastCursor(entries), 5);
});

test('menu sem opções lança erro', () => {
  assert.throws(
    () => moveCursor([{ type: 'group', label: 'vazio' }], 0, 1),
    /sem opções selecionáveis/,
  );
});
