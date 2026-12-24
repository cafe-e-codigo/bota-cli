import type { MenuEntry } from './tui.js';

export function selectableIndexes<T extends string>(
  entries: MenuEntry<T>[],
): number[] {
  return entries
    .map((entry, index) => (entry.type === 'group' ? -1 : index))
    .filter((index) => index >= 0);
}

export function initialCursor<T extends string>(
  entries: MenuEntry<T>[],
  initial: T,
): number {
  const indexes = selectableIndexes(entries);
  if (indexes.length === 0) {
    throw new Error('Menu sem opções selecionáveis');
  }

  const found = indexes.find((index) => {
    const entry = entries[index];
    return entry?.type === 'option' && entry.value === initial;
  });

  return found ?? (indexes[0] as number);
}

export function moveCursor<T extends string>(
  entries: MenuEntry<T>[],
  cursor: number,
  delta: number,
): number {
  const indexes = selectableIndexes(entries);
  if (indexes.length === 0) {
    throw new Error('Menu sem opções selecionáveis');
  }

  const position = indexes.indexOf(cursor);
  const currentPosition = position >= 0 ? position : 0;
  const nextPosition =
    (currentPosition + delta + indexes.length) % indexes.length;
  return indexes[nextPosition] as number;
}

export function firstCursor<T extends string>(entries: MenuEntry<T>[]): number {
  const indexes = selectableIndexes(entries);
  if (indexes.length === 0) {
    throw new Error('Menu sem opções selecionáveis');
  }
  return indexes[0] as number;
}

export function lastCursor<T extends string>(entries: MenuEntry<T>[]): number {
  const indexes = selectableIndexes(entries);
  if (indexes.length === 0) {
    throw new Error('Menu sem opções selecionáveis');
  }
  return indexes[indexes.length - 1] as number;
}
