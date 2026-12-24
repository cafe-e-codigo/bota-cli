import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultStackKey,
  frameworksFor,
  languagesForProjectType,
  parseStackKey,
  stackKeyFor,
  stackLabelFor,
} from '../src/catalog.js';
import { formatCommand, getInstallRecipe } from '../src/recipes.js';
import { buildSelection } from '../src/selection.js';

test('catálogo de API lista as linguagens suportadas', () => {
  const ids = languagesForProjectType('api').map((language) => language.id);
  assert.deepEqual(ids, ['ts', 'php', 'python']);
});

test('frameworks são filtrados por linguagem', () => {
  assert.deepEqual(
    frameworksFor('ts', 'api').map((framework) => framework.id),
    ['nest', 'fastify'],
  );
  assert.deepEqual(
    frameworksFor('php', 'api').map((framework) => framework.id),
    ['laravel', 'symfony'],
  );
  assert.deepEqual(
    frameworksFor('python', 'api').map((framework) => framework.id),
    ['fastapi', 'django'],
  );
  assert.deepEqual(
    frameworksFor('ts', 'web').map((framework) => framework.id),
    ['react', 'vue', 'angular', 'next', 'nuxt'],
  );
});

test('stack web exige framework e o padrão é React + Vite', () => {
  assert.equal(defaultStackKey('web'), 'ts::react');
  assert.equal(parseStackKey('ts::nuxt', 'web').framework?.id, 'nuxt');
  assert.throws(() => parseStackKey('ts::nest', 'web'), /não está disponível/);
  assert.throws(() => parseStackKey('ts::nenhum', 'web'), /exige um framework/);
});

test('tipos CLI, biblioteca e documentação têm stacks próprias', () => {
  assert.deepEqual(
    languagesForProjectType('cli').map((language) => language.id),
    ['ts', 'python', 'go', 'rust'],
  );
  assert.deepEqual(
    languagesForProjectType('docs').map((language) => language.id),
    ['markdown'],
  );
  assert.equal(defaultStackKey('cli'), 'ts::nenhum');
  assert.equal(defaultStackKey('lib'), 'ts::nenhum');
  assert.equal(defaultStackKey('docs'), 'markdown::nenhum');
  assert.equal(parseStackKey('markdown::nenhum', 'docs').language.id, 'markdown');
});

test('stack padrão e parse de stack', () => {
  const key = defaultStackKey('api');
  assert.equal(key, 'ts::nest');

  const stack = parseStackKey(key);
  assert.equal(stack.language.id, 'ts');
  assert.equal(stack.framework?.id, 'nest');
  assert.equal(stackLabelFor(stack), 'TypeScript + Node · NestJS');

  const none = parseStackKey(stackKeyFor('python', null));
  assert.equal(none.language.id, 'python');
  assert.equal(none.framework, null);
  assert.equal(stackLabelFor(none), 'Python · nenhum framework');
});

test('seleção de NestJS adiciona skills de API e backend-developer', () => {
  const selection = buildSelection(parseStackKey('ts::nest'));
  assert.ok(selection.skills.includes('planning-mode'));
  assert.ok(selection.skills.includes('framework-rest-api'));
  assert.ok(selection.skills.includes('api-design'));
  assert.ok(selection.agents.includes('software-architect'));
  assert.ok(selection.agents.includes('backend-developer'));
});

test('seleção web de React adiciona frontend, UI/UX e skills de React', () => {
  const selection = buildSelection(parseStackKey('ts::react', 'web'), 'web');
  assert.ok(selection.stackSkills.includes('framework-react'));
  assert.ok(selection.stackSkills.includes('ui-ux-principles'));
  assert.ok(selection.stackSkills.includes('web-accessibility-wcag'));
  assert.ok(selection.agents.includes('frontend-developer'));
  assert.ok(selection.agents.includes('ui-designer'));
  assert.ok(selection.agents.includes('ux-designer'));
  assert.equal(selection.agents.includes('backend-developer'), false);
  assert.equal(selection.agents.includes('fullstack-developer'), false);
});

test('seleção web de Nuxt adiciona fullstack e backend', () => {
  const selection = buildSelection(parseStackKey('ts::nuxt', 'web'), 'web');
  assert.ok(selection.stackSkills.includes('framework-vue'));
  assert.ok(selection.agents.includes('backend-developer'));
  assert.ok(selection.agents.includes('fullstack-developer'));
});

test('receitas têm comandos reais por framework', () => {
  const nest = getInstallRecipe(parseStackKey('ts::nest'));
  const nestCommand = formatCommand(nest.buildCommands({ projectName: 'demo', projectType: 'api', styling: null, uiLibrary: 'none', database: 'none', architecture: 'clean', extras: [] })[0] as never);
  assert.match(nestCommand, /@nestjs\/cli@latest/);
  assert.match(nestCommand, /--no-interactive/);
  assert.match(nestCommand, /--package-manager pnpm/);

  const laravel = getInstallRecipe(parseStackKey('php::laravel'));
  const laravelCommand = formatCommand(
    laravel.buildCommands({ projectName: 'demo', projectType: 'api', styling: null, uiLibrary: 'none', database: 'none', architecture: 'clean', extras: [] })[0] as never,
  );
  assert.match(laravelCommand, /composer create-project laravel\/laravel demo/);
  assert.match(laravelCommand, /--no-interaction/);

  const fastapi = getInstallRecipe(parseStackKey('python::fastapi'));
  const fastapiCommands = fastapi.buildCommands({ projectName: 'demo', projectType: 'api', styling: null, uiLibrary: 'none', database: 'none', architecture: 'clean', extras: [] });
  assert.equal(fastapiCommands.length, 2);
  assert.match(formatCommand(fastapiCommands[0] as never), /uv init demo/);
  assert.match(formatCommand(fastapiCommands[1] as never), /uv add fastapi/);
});
