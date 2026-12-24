import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseStackKey } from '../src/catalog.js';
import {
  installProject,
  matchesPattern,
  toolExists,
  type InstallEvent,
} from '../src/installer.js';
import { getInstallRecipe } from '../src/recipes.js';
import type {
  DatabaseId,
  ProjectTypeId,
  StylingId,
  UiLibraryId,
} from '../src/types.js';

interface StackCase {
  name: string;
  key: string;
  projectType: ProjectTypeId;
  styling: StylingId | null;
  uiLibrary?: UiLibraryId;
  database?: DatabaseId;
}

const STACKS: StackCase[] = [
  { name: 'nest', key: 'ts::nest', projectType: 'api', styling: null },
  { name: 'nest-postgres', key: 'ts::nest', projectType: 'api', styling: null, database: 'postgres' },
  { name: 'fastify', key: 'ts::fastify', projectType: 'api', styling: null },
  { name: 'fastify-sqlite', key: 'ts::fastify', projectType: 'api', styling: null, database: 'sqlite' },
  { name: 'laravel', key: 'php::laravel', projectType: 'api', styling: null },
  { name: 'symfony', key: 'php::symfony', projectType: 'api', styling: null },
  { name: 'fastapi', key: 'python::fastapi', projectType: 'api', styling: null },
  { name: 'fastapi-sqlite', key: 'python::fastapi', projectType: 'api', styling: null, database: 'sqlite' },
  { name: 'django', key: 'python::django', projectType: 'api', styling: null },
  { name: 'django-postgres', key: 'python::django', projectType: 'api', styling: null, database: 'postgres' },
  { name: 'react', key: 'ts::react', projectType: 'web', styling: 'tailwind' },
  { name: 'vue', key: 'ts::vue', projectType: 'web', styling: 'tailwind' },
  { name: 'angular', key: 'ts::angular', projectType: 'web', styling: 'tailwind' },
  { name: 'next', key: 'ts::next', projectType: 'web', styling: 'tailwind' },
  { name: 'nuxt', key: 'ts::nuxt', projectType: 'web', styling: 'tailwind' },
  { name: 'react-standard', key: 'ts::react', projectType: 'web', styling: 'standard' },
  { name: 'react-shadcn', key: 'ts::react', projectType: 'web', styling: 'tailwind', uiLibrary: 'shadcn' },
  { name: 'next-shadcn', key: 'ts::next', projectType: 'web', styling: 'tailwind', uiLibrary: 'shadcn' },
  { name: 'cli-ts', key: 'ts::nenhum', projectType: 'cli', styling: null },
  { name: 'lib-python', key: 'python::nenhum', projectType: 'lib', styling: null },
  { name: 'docs', key: 'markdown::nenhum', projectType: 'docs', styling: null },
  { name: 'cli-go', key: 'go::nenhum', projectType: 'cli', styling: null },
  { name: 'cli-rust', key: 'rust::nenhum', projectType: 'cli', styling: null },
];

const enabled = process.env.BOTA_E2E === '1';
const filter = process.env.BOTA_E2E_STACK;

for (const stackCase of STACKS) {
  const skipReason = !enabled
    ? 'Defina BOTA_E2E=1 para rodar os testes E2E reais'
    : filter && filter !== stackCase.name
      ? `Filtrado por BOTA_E2E_STACK=${filter}`
      : false;

  test(
    `E2E real: ${stackCase.name}`,
    { skip: skipReason, timeout: 600_000 },
    (t) => {
      const stack = parseStackKey(stackCase.key, stackCase.projectType);
      const recipe = getInstallRecipe(stack);
      const missingTools = recipe.tools.filter((tool) => !toolExists(tool));
      if (missingTools.length > 0) {
        if (process.env.BOTA_E2E_REQUIRE === '1') {
          assert.fail(`Pré-requisitos ausentes neste ambiente: ${missingTools.join(', ')}`);
        }
        t.skip(`Pré-requisitos ausentes neste ambiente: ${missingTools.join(', ')}`);
        return;
      }

      const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), `bota-e2e-${stackCase.name}-`));
      try {
        const events: InstallEvent[] = [];
        const name = `e2e-${stackCase.name}`;
        const result = installProject(
          {
            parentDir,
            config: {
              name,
              description: `Projeto E2E ${stackCase.name}`,
              stackKey: stackCase.key,
              projectType: stackCase.projectType,
              styling: stackCase.styling,
              uiLibrary: stackCase.uiLibrary ?? 'none',
              database: stackCase.database ?? 'none',
              architecture: 'clean',
              extras: [],
              harnesses: ['opencode'],
              gitInit: false,
            },
            stack,
            recipe,
          },
          {
            captureOutput: true,
            runSmoke: true,
            onEvent: (event) => events.push(event),
          },
        );

        const projectDir = path.join(parentDir, name);
        assert.equal(result.projectDir, projectDir);
        const verifyPatterns = [
          ...recipe.verify,
          ...(stackCase.styling
            ? (recipe.stylingVerify?.[stackCase.styling] ?? [])
            : []),
          ...(recipe.uiLibraryVerify?.[stackCase.uiLibrary ?? 'none'] ?? []),
        ];
        for (const expected of verifyPatterns) {
          assert.equal(matchesPattern(projectDir, expected), true, expected);
        }
        assert.equal(fs.existsSync(path.join(projectDir, '.bota', 'project.json')), true);
        assert.equal(fs.existsSync(path.join(projectDir, 'AGENTS.md')), true);
        assert.equal(fs.existsSync(path.join(projectDir, '.git')), false);
        assert.ok(events.some((event) => event.type === 'move'));
        if (recipe.smoke && recipe.smoke.length > 0) {
          assert.ok(events.some((event) => event.type === 'smoke'));
        }
        assert.deepEqual(fs.readdirSync(parentDir), [name]);
      } finally {
        fs.rmSync(parentDir, { recursive: true, force: true });
      }
    },
  );
}

test(
  'E2E real: monorepo-shadcn',
  {
    skip: !enabled
      ? 'Defina BOTA_E2E=1 para rodar os testes E2E reais'
      : filter && filter !== 'monorepo-shadcn'
        ? `Filtrado por BOTA_E2E_STACK=${filter}`
        : false,
    timeout: 600_000,
  },
  (t) => {
    const apiStack = parseStackKey('ts::nest', 'api');
    const webStack = parseStackKey('ts::react', 'web');
    const apiRecipe = getInstallRecipe(apiStack);
    const webRecipe = getInstallRecipe(webStack);
    const required = ['node', 'pnpm'];
    const missingTools = required.filter((tool) => !toolExists(tool));
    if (missingTools.length > 0) {
      if (process.env.BOTA_E2E_REQUIRE === '1') {
        assert.fail(`Pré-requisitos ausentes neste ambiente: ${missingTools.join(', ')}`);
      }
      t.skip(`Pré-requisitos ausentes neste ambiente: ${missingTools.join(', ')}`);
      return;
    }

    const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bota-e2e-monorepo-shadcn-'));
    try {
      const name = 'e2e-monorepo-shadcn';
      const events: InstallEvent[] = [];
      const result = installProject(
        {
          parentDir,
          config: {
            name,
            description: 'Monorepo E2E com shadcn',
            stackKey: 'ts::nest',
            projectType: 'monorepo',
            styling: 'tailwind',
            uiLibrary: 'shadcn',
            database: 'none',
            architecture: 'clean',
            extras: ['ci'],
            harnesses: ['opencode'],
            gitInit: false,
            monorepo: {
              apiStackKey: 'ts::nest',
              webStackKey: 'ts::react',
            },
          },
        },
        {
          captureOutput: true,
          runSmoke: true,
          onEvent: (event) => events.push(event),
        },
      );

      const projectDir = path.join(parentDir, name);
      assert.equal(result.projectDir, projectDir);
      assert.equal(
        fs.existsSync(path.join(projectDir, 'apps', 'web', 'components.json')),
        true,
      );
      assert.equal(
        fs.existsSync(path.join(projectDir, 'apps', 'web', 'src', 'components', 'ui', 'button.tsx')),
        true,
      );
      assert.equal(
        fs.existsSync(path.join(projectDir, 'packages', 'contracts', 'package.json')),
        true,
      );
      assert.ok(events.some((event) => event.type === 'move'));
      assert.ok(events.some((event) => event.type === 'smoke'));
      assert.deepEqual(fs.readdirSync(parentDir), [name]);
      void apiRecipe;
      void webRecipe;
    } finally {
      fs.rmSync(parentDir, { recursive: true, force: true });
    }
  },
);
