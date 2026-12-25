import { BOTA_VERSION } from './version.js';

export interface UpdateCheckResult {
  current: string;
  latest: string;
  updateAvailable: boolean;
}

export interface UpdateFetcherResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type UpdateFetcher = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<UpdateFetcherResponse>;

export interface UpdateCheckOptions {
  currentVersion?: string;
  packageName?: string;
  registryUrl?: string;
  timeoutMs?: number;
  fetcher?: UpdateFetcher;
}

interface ParsedVersion {
  core: [number, number, number];
  prerelease: string[];
}

function parseVersion(version: string): ParsedVersion | null {
  const match =
    /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
      version.trim(),
    );
  if (!match) return null;
  const prerelease = match[4] ? match[4].split('.') : [];
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease,
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index++) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    if (left === right) continue;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      return Number(left) - Number(right) > 0 ? 1 : -1;
    }
    if (leftNumeric) return -1;
    if (rightNumeric) return 1;
    return left > right ? 1 : -1;
  }
  return 0;
}

export function compareSemver(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left) throw new Error(`Versão inválida: ${a}`);
  if (!right) throw new Error(`Versão inválida: ${b}`);
  for (let index = 0; index < 3; index++) {
    const leftPart = left.core[index] as number;
    const rightPart = right.core[index] as number;
    if (leftPart !== rightPart) return leftPart > rightPart ? 1 : -1;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

const defaultFetcher: UpdateFetcher = (url, init) =>
  fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': `bota-cli/${BOTA_VERSION}`,
    },
    signal: init?.signal,
  });

export async function checkForUpdate(
  options: UpdateCheckOptions = {},
): Promise<UpdateCheckResult> {
  const current = options.currentVersion ?? BOTA_VERSION;
  if (!parseVersion(current)) {
    throw new Error(`Versão atual inválida: ${current}`);
  }
  const packageName = options.packageName ?? 'bota-cli';
  const registry = (
    options.registryUrl ??
    process.env.BOTA_REGISTRY_URL ??
    'https://registry.npmjs.org'
  ).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 5000;
  const fetcher = options.fetcher ?? defaultFetcher;
  const url = `${registry}/${encodeURIComponent(packageName)}/latest`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: UpdateFetcherResponse;
  try {
    response = await fetcher(url, { signal: controller.signal });
  } catch (error) {
    if (
      controller.signal.aborted ||
      (error instanceof Error && error.name === 'AbortError')
    ) {
      throw new Error(
        `Tempo esgotado ao consultar o registry npm (${timeoutMs}ms).`,
      );
    }
    throw new Error(
      `Falha ao consultar o registry npm: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(
      `Registry npm respondeu HTTP ${response.status} ao consultar ${packageName}.`,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Resposta inválida do registry npm para ${packageName}.`);
  }
  const latest =
    payload && typeof payload === 'object'
      ? (payload as { version?: unknown }).version
      : undefined;
  if (typeof latest !== 'string' || !parseVersion(latest)) {
    throw new Error(`Resposta inválida do registry npm para ${packageName}.`);
  }

  return {
    current,
    latest,
    updateAvailable: compareSemver(latest, current) > 0,
  };
}

export function formatUpdateResult(
  result: UpdateCheckResult,
  options: { json?: boolean; plain?: boolean; noColor?: boolean } = {},
): string {
  if (options.json) {
    return JSON.stringify(result, null, 2);
  }
  const color = !options.plain && !options.noColor && !process.env.NO_COLOR;
  const green = (text: string) => (color ? `\x1b[32m${text}\x1b[0m` : text);
  const yellow = (text: string) => (color ? `\x1b[33m${text}\x1b[0m` : text);
  const okSymbol = options.plain ? '[ok]' : '◇';

  if (!result.updateAvailable) {
    return `${green(okSymbol)} BOTA ${result.current} é a versão mais recente (registry: ${result.latest}).`;
  }
  return [
    `${yellow(options.plain ? '[!]' : '!')} Nova versão disponível: ${result.current} -> ${result.latest}`,
    '',
    'Atualize o CLI:',
    '  npm install -g bota-cli@latest',
    '  # ou execute a versão mais nova direto no projeto:',
    '  npx bota-cli@latest upgrade',
    '',
    'Depois, com o CLI atualizado, rode na raiz do projeto:',
    '  bota upgrade',
    '',
    'Para bloquear o upgrade enquanto o CLI não for atualizado:',
    '  bota upgrade --online',
  ].join('\n');
}
