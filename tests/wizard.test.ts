import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import type {
  ExecutorDeps,
  InstallRequest,
  InstallResult,
} from '../src/installer.js';
import { installProject } from '../src/installer.js';
import { buildSelection } from '../src/selection.js';
import type { MenuEntry } from '../src/tui.js';
import {
  runNewWizard,
  type WizardOptions,
  type WizardResult,
  type WizardUi,
} from '../src/wizard.js';

class FakeUi implements WizardUi {
  readonly separator = ' · ';
  readonly calls: string[] = [];
  readonly asks: string[] = [];
  readonly selects: string[] = [];
  readonly queue: string[];

  constructor(queue: string[] = []) {
    this.queue = [...queue];
  }

  header(): void {
    this.calls.push('header');
  }

  async ask(message: string): Promise<string> {
    this.calls.push(`ask:${message}`);
    this.asks.push(message);
    return this.queue.shift() ?? '';
  }

  async select<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T,
  ): Promise<T> {
    this.calls.push(`select:${message}`);
    this.selects.push(message);
    void entries;
    void initial;
    return (this.queue.shift() ?? initial) as T;
  }

  async multiselect<T extends string>(
    message: string,
    entries: MenuEntry<T>[],
    initial: T[],
  ): Promise<T[]> {
    this.calls.push(`multiselect:${message}`);
    this.selects.push(message);
    void entries;
    const next = this.queue.shift();
    if (!next) return initial;
    return next.split(',').filter(Boolean) as T[];
  }

  close(): void {
    this.calls.push('close');
  }

  step(text: string): void {
    this.calls.push(`step:${text}`);
  }

  ok(text: string): void {
    this.calls.push(`ok:${text}`);
  }

  bold(text: string): string {
    return text;
  }

  dim(text: string): string {
    return text;
  }

  cyan(text: string): string {
    return text;
  }

  red(text: string): string {
    return `RED:${text}`;
  }
}

function fakeInstall(capture?: {
  requests: InstallRequest[];
  depsList?: ExecutorDeps[];
}): typeof installProject {
  return (request, deps = {}): InstallResult => {
    capture?.requests.push(request);
    capture?.depsList?.push(deps);
    return {
      projectDir: path.join(request.parentDir, request.config.name),
      stack: request.stack,
      components: request.stack
        ? buildSelection(request.stack)
        : { skills: [], stackSkills: [], agents: [] },
    };
  };
}

test('wizard não interativo chama installProject com a configuração escolhida', async () => {
  const ui = new FakeUi();
  const requests: InstallRequest[] = [];
  const depsList: ExecutorDeps[] = [];
  const now = () => new Date('2026-01-02T03:04:05.000Z');

  const result = await runNewWizard(
    {
      name: 'demo-api',
      description: 'API de pedidos',
      stack: 'ts::nest',
      gitInit: false,
      yes: true,
    },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      now,
      installProjectImpl: fakeInstall({ requests, depsList }),
    },
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.projectDir, '/tmp/bota-test-parent/demo-api');
  assert.equal(result.plan?.project.stack, 'TypeScript + Node · NestJS');
  assert.equal(ui.asks.length, 0);
  assert.equal(ui.selects.length, 0);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0]?.config, {
    name: 'demo-api',
    description: 'API de pedidos',
    stackKey: 'ts::nest',
    projectType: 'api',
    styling: null,
    uiLibrary: 'none',
    database: 'none',
    architecture: 'clean',
    extras: ['docker', 'ci'],
    harnesses: ['opencode'],
    gitInit: false,
    internalLanguage: 'en',
    externalLanguage: 'pt-BR',
    referenceSystem: 'nenhum',
    parityDocument: 'nenhum',
  });
  assert.equal(depsList[0]?.now, now);
});

test('wizard não interativo repassa --ui-library shadcn para a instalação', async () => {
  const ui = new FakeUi();
  const requests: InstallRequest[] = [];

  const result = await runNewWizard(
    {
      name: 'demo-shadcn',
      description: 'Web com shadcn',
      type: 'web',
      stack: 'ts::react',
      styling: 'tailwind',
      uiLibrary: 'shadcn',
      gitInit: false,
      yes: true,
    },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: fakeInstall({ requests }),
    },
  );

  assert.equal(result.exitCode, 0);
  assert.equal(requests[0]?.config.uiLibrary, 'shadcn');
  assert.equal(requests[0]?.config.styling, 'tailwind');
});

test('wizard interativo pergunta biblioteca de UI para React com Tailwind', async () => {
  const ui = new FakeUi([
    'clean',
    'tailwind',
    'shadcn',
    'docker,ci',
    'opencode',
    'yes',
    'yes',
  ]);

  const result = await runNewWizard(
    {
      name: 'demo-shadcn-interativo',
      description: 'Web',
      internalLanguage: 'en',
      externalLanguage: 'pt-BR',
      referenceSystem: 'nenhum',
      parityDocument: 'nenhum',
      type: 'web',
      stack: 'ts::react',
      gitInit: false,
      dryRun: true,
    },
    { ui, cwd: '/tmp/bota-test-parent' },
  );

  assert.equal(result.exitCode, 0);
  assert.ok(ui.selects.includes('Biblioteca de UI'));
  assert.equal(result.plan?.project.uiLibrary, 'shadcn');
  assert.equal(result.plan?.project.uiLibraryLabel, 'shadcn/ui');
});

test('wizard recusa --ui-library shadcn em stack sem suporte', async () => {
  const ui = new FakeUi();
  let called = false;

  const result = await runNewWizard(
    {
      name: 'demo-shadcn-vue',
      description: 'Web',
      type: 'web',
      stack: 'ts::vue',
      styling: 'tailwind',
      uiLibrary: 'shadcn',
      gitInit: false,
      yes: true,
    },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: (() => {
        called = true;
        throw new Error('não deveria instalar');
      }) as typeof installProject,
    },
  );

  assert.equal(result.exitCode, 1);
  assert.equal(called, false);
});

test('wizard com --yes aceita padrões de descrição e git sem prompts', async () => {
  const ui = new FakeUi();
  const requests: InstallRequest[] = [];

  const result = await runNewWizard(
    { name: 'demo', stack: 'python::fastapi', yes: true },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: fakeInstall({ requests }),
    },
  );

  assert.equal(result.exitCode, 0);
  assert.equal(requests[0]?.config.description, 'API');
  assert.equal(requests[0]?.config.gitInit, true);
  assert.equal(ui.asks.length, 0);
  assert.equal(ui.selects.length, 0);
});

test('wizard pergunta stack quando não informada e usa a seleção da UI', async () => {
  const ui = new FakeUi(['php::laravel']);
  const requests: InstallRequest[] = [];

  const result = await runNewWizard(
    { name: 'demo', description: 'API', gitInit: false, yes: true },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: fakeInstall({ requests }),
    },
  );

  assert.equal(result.exitCode, 0);
  assert.deepEqual(ui.selects, ['Stack (linguagem + framework)']);
  assert.equal(requests[0]?.stack?.framework?.id, 'laravel');
});

test('wizard dry-run não executa instalação e retorna plano', async () => {
  const ui = new FakeUi();
  let called = false;

  const result = await runNewWizard(
    {
      name: 'demo-api',
      description: 'API',
      stack: 'ts::nest',
      gitInit: true,
      yes: true,
      dryRun: true,
    },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: (() => {
        called = true;
        throw new Error('não deveria instalar em dry-run');
      }) as typeof installProject,
    },
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.plan?.project.name, 'demo-api');
  assert.equal(called, false);
});

test('wizard retorna cancelado quando usuário recusa confirmação', async () => {
  const ui = new FakeUi(['none', 'clean', 'docker,ci', 'opencode', 'no']);
  let called = false;

  const result = await runNewWizard(
    {
      name: 'demo-api',
      description: 'API',
      internalLanguage: 'en',
      externalLanguage: 'pt-BR',
      referenceSystem: 'nenhum',
      parityDocument: 'nenhum',
      stack: 'ts::nest',
      gitInit: false,
    },
    {
      ui,
      cwd: '/tmp/bota-test-parent',
      installProjectImpl: (() => {
        called = true;
        return fakeInstall()(
          {
            parentDir: '/tmp',
            config: {
              name: 'x',
              description: '',
              stackKey: 'ts::nest',
              projectType: 'api',
              styling: null,
              uiLibrary: 'none',
              database: 'none',
              architecture: 'clean',
              extras: [],
              harnesses: ['opencode'],
              gitInit: false,
            },
            stack: parseStackKey('ts::nest'),
          },
          {},
        );
      }) as typeof installProject,
    },
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.cancelled, true);
  assert.equal(called, false);
  assert.deepEqual(ui.selects, [
    'Banco de dados',
    'Arquitetura',
    'Extras',
    'Harnesses (harness de agente a configurar)',
    'Executar instalação e criar o projeto?',
  ]);
});

test('wizard recusa nome inválido sem iniciar instalação', async () => {
  const ui = new FakeUi();
  let called = false;
  const result = await runNewWizard(
    { name: 'a/b', stack: 'ts::nest', gitInit: false, yes: true },
    {
      ui,
      installProjectImpl: (() => {
        called = true;
        throw new Error('não deveria instalar');
      }) as typeof installProject,
    },
  );

  assert.equal(result.exitCode, 1);
  assert.equal(called, false);
});

test('modo --json --dry-run devolve plano JSON sem TTY', async () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));

  let result: WizardResult;
  try {
    result = await runNewWizard(
      {
        name: 'demo-api',
        description: 'API de pedidos',
        stack: 'ts::nest',
        gitInit: false,
        json: true,
        dryRun: true,
      },
      { cwd: '/tmp/bota-test-parent' },
    );
  } finally {
    console.log = originalLog;
  }

  assert.equal(result.exitCode, 0);
  const payload = JSON.parse(logs.join('\n')) as {
    ok: boolean;
    dryRun: boolean;
    plan: { project: { stack: string } };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.dryRun, true);
  assert.equal(payload.plan.project.stack, 'TypeScript + Node · NestJS');
});

test('modo --json --dry-run monta plano de monorepo com duas apps', async () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));
  let result: WizardResult;
  try {
    result = await runNewWizard(
      {
        name: 'demo-mono',
        description: 'Monorepo',
        type: 'monorepo',
        backendStack: 'ts::nest',
        frontendStack: 'ts::react',
        styling: 'tailwind',
        database: 'postgres',
        extras: ['docker', 'ci'],
        json: true,
        dryRun: true,
      },
      { cwd: '/tmp/bota-test-parent' },
    );
  } finally {
    console.log = originalLog;
  }

  assert.equal(result.exitCode, 0);
  const payload = JSON.parse(logs.join('\n')) as {
    ok: boolean;
    plan: { project: { projectType: string }; apps: Array<{ path: string }> };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.plan.project.projectType, 'monorepo');
  assert.deepEqual(
    payload.plan.apps.map((app) => app.path),
    ['apps/api', 'apps/web'],
  );
});

test('modo --json devolve erro estruturado quando falta stack', async () => {
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.join(' '));
  let result: WizardResult;
  try {
    result = await runNewWizard(
      { name: 'demo-api', json: true, dryRun: true },
      { cwd: '/tmp/bota-test-parent' },
    );
  } finally {
    console.log = originalLog;
  }
  assert.equal(result.exitCode, 1);
  assert.match(logs.join('\n'), /Missing --stack/);
});
