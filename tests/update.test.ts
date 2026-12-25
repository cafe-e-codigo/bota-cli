import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkForUpdate,
  compareSemver,
  formatUpdateResult,
} from '../src/update.js';

test('compareSemver compara versões semânticas incluindo prerelease', () => {
  assert.equal(compareSemver('0.1.0', '0.1.0'), 0);
  assert.ok(compareSemver('0.2.0', '0.1.0') > 0);
  assert.ok(compareSemver('0.1.0', '0.1.1') < 0);
  assert.ok(compareSemver('1.0.0', '0.99.99') > 0);
  assert.ok(compareSemver('0.2.0', '0.2.0-rc.1') > 0);
  assert.ok(compareSemver('0.2.0-rc.2', '0.2.0-rc.1') > 0);
  assert.ok(compareSemver('0.2.0-beta.1', '0.2.0-alpha.9') > 0);
  assert.throws(() => compareSemver('invalida', '0.1.0'), /Versão inválida/);
});

test('checkForUpdate consulta registry e indica atualização disponível', async () => {
  const calls: string[] = [];
  const result = await checkForUpdate({
    currentVersion: '0.1.0',
    packageName: 'bota-cli',
    registryUrl: 'https://registry.example.test',
    fetcher: async (url) => {
      calls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({ name: 'bota-cli', version: '0.2.0' }),
      };
    },
  });
  assert.deepEqual(calls, ['https://registry.example.test/bota-cli/latest']);
  assert.deepEqual(result, {
    current: '0.1.0',
    latest: '0.2.0',
    updateAvailable: true,
  });
});

test('checkForUpdate informa quando versão atual já é a mais recente', async () => {
  const result = await checkForUpdate({
    currentVersion: '0.2.0',
    fetcher: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ version: '0.2.0' }),
    }),
  });
  assert.deepEqual(result, {
    current: '0.2.0',
    latest: '0.2.0',
    updateAvailable: false,
  });
});

test('checkForUpdate rejeita HTTP de erro, JSON inválido e timeout', async () => {
  await assert.rejects(
    () =>
      checkForUpdate({
        currentVersion: '0.1.0',
        fetcher: async () => ({ ok: false, status: 503, json: async () => ({}) }),
      }),
    /HTTP 503/,
  );
  await assert.rejects(
    () =>
      checkForUpdate({
        currentVersion: '0.1.0',
        fetcher: async () => ({
          ok: true,
          status: 200,
          json: async () => ({ version: 'nao-e-semver' }),
        }),
      }),
    /Resposta inválida/,
  );
  await assert.rejects(
    () =>
      checkForUpdate({
        currentVersion: '0.1.0',
        timeoutMs: 20,
        fetcher: (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const error = new Error('aborted');
              error.name = 'AbortError';
              reject(error);
            });
          }),
      }),
    /Tempo esgotado/,
  );
});

test('formatUpdateResult gera texto e JSON estáveis', () => {
  const withUpdate = {
    current: '0.1.0',
    latest: '0.2.0',
    updateAvailable: true,
  };
  const text = formatUpdateResult(withUpdate, { plain: true });
  assert.match(text, /Nova versão disponível: 0\.1\.0 -> 0\.2\.0/);
  assert.match(text, /npm install -g bota-cli@latest/);
  assert.match(text, /bota upgrade/);

  const current = formatUpdateResult(
    { current: '0.2.0', latest: '0.2.0', updateAvailable: false },
    { plain: true },
  );
  assert.match(current, /BOTA 0\.2\.0 é a versão mais recente/);

  const json = JSON.parse(
    formatUpdateResult(withUpdate, { json: true }),
  ) as typeof withUpdate;
  assert.deepEqual(json, withUpdate);
});
