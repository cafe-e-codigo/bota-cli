import path from 'node:path';

export function isSafeSegment(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) &&
    !value.includes('..')
  );
}

export function assertSafeSegment(value: unknown, label: string): asserts value is string {
  if (!isSafeSegment(value)) {
    throw new Error(`${label} inválido: ${String(value)}`);
  }
}

export function resolveInside(rootDir: string, relativePath: string): string {
  const root = path.resolve(rootDir);
  const full = path.resolve(root, relativePath);
  if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Caminho fora do projeto: ${relativePath}`);
  }
  return full;
}
