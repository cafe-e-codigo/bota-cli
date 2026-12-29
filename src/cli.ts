#!/usr/bin/env node
import {
  doctorProject,
  formatDoctorResult,
} from './doctor.js';
import { docsSync, generateReport } from './docs.js';
import { harnesses as HARNESSES } from './harnesses.js';
import {
  addExtra,
  addHarness,
  upgradeProject,
} from './project-ops.js';
import type { ExtraId } from './types.js';
import { checkForUpdate, formatUpdateResult } from './update.js';
import { BOTA_VERSION } from './version.js';
import { runNewWizard, type WizardOptions } from './wizard.js';

interface ParsedArgs {
  command?: string;
  positionals: string[];
  flags: Set<string>;
  values: Map<string, string>;
}

const VALUE_FLAGS = new Set([
  '--name',
  '--description',
  '--internal-language',
  '--external-language',
  '--reference',
  '--parity-doc',
  '--preset',
  '--stack',
  '--backend-stack',
  '--frontend-stack',
  '--type',
  '--styling',
  '--ui-library',
  '--database',
  '--architecture',
  '--extras',
  '--harnesses',
  '--base',
]);

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Set<string>();
  const values = new Map<string, string>();

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (!arg.startsWith('-')) {
      positionals.push(arg);
      continue;
    }

    const equalIndex = arg.indexOf('=');
    const key = equalIndex >= 0 ? arg.slice(0, equalIndex) : arg;
    const inlineValue = equalIndex >= 0 ? arg.slice(equalIndex + 1) : undefined;

    if (VALUE_FLAGS.has(key)) {
      if (inlineValue !== undefined) {
        values.set(key, inlineValue);
        continue;
      }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new Error(`Flag ${key} exige um valor`);
      }
      values.set(key, next);
      i++;
      continue;
    }

    flags.add(key);
  }

  return {
    command: positionals[0],
    positionals,
    flags,
    values,
  };
}

function helpText(): string {
  return `BOTA ${BOTA_VERSION} — Bootstrap Orientado a Templates e Agentes

  Boto de botas · Bota o projeto pra rodar.

Uso:
  bota new
  bota new --name <nome> --stack <linguagem::framework> [flags]
  bota --help
  bota --version

Comandos:
  new        Abre o wizard (ou roda em modo não interativo) e instala o framework escolhido em staging antes de promover o projeto.
  doctor [dir]  Verifica manifesto, kit, AGENTS.md, harnesses, symlinks, packageManager, extras e arquivos do BOTA fora do Git; --fix sincroniza arquivos gerenciados e repara o que é seguro; --adopt lista e adiciona ao Git os artefatos do BOTA ainda não rastreados.
  verify [dir]  Verifica o projeto sem alterar arquivos (somente leitura).
  docs sync [dir]  Sincroniza índices de ADR/Spec e falha se links, status, seções ou RF/CA estiverem inconsistentes.
  report <slug> [dir]  Gera rascunho de relatório em docs/temp/reports com contagens verificadas por comando e matriz RF/CA → testes; opções: --base <ref>, --force.
  add harness <id>  Adiciona um harness ao projeto existente.
  add extra <id>    Adiciona um extra ao projeto existente.
  upgrade [dir]     Sincroniza .bota/kit, AGENTS.md, manifesto e links de harnesses; remove obsoletos sem tocar no código do app. --online bloqueia se houver versão mais nova do CLI.
  update             Consulta o npm e informa se há versão mais nova do bota-cli.

Flags de new:
  --name <nome>          Nome do projeto
  --description <texto>  Descrição curta
  --internal-language <idioma>  Idioma dos nomes internos (código), padrão en
  --external-language <idioma>  Idioma do contrato externo (rotas, JSON, UI), padrão pt-BR
  --reference <texto>    Sistema de referência/paridade, padrão nenhum
  --parity-doc <texto>   Documento que manda em conflito de paridade, padrão nenhum
  --preset <nome>        api, web, fullstack ou cli; flags explícitas vencem o preset
  --type <api|web|monorepo|cli|lib|docs>  Estrutura do projeto; aceita backend (=api) e frontend (=web)
  --stack <chave>        Stack para app único. Ex.: ts::nest, php::laravel, ts::react, ts::nuxt
  --backend-stack <chave>  Stack do backend (apps/api) no monorepo
  --frontend-stack <chave> Stack do frontend (apps/web) no monorepo
  --styling <modo>       Apenas web: tailwind (padrão) ou standard (CSS padrão do framework)
  --ui-library <lib>     none (padrão) ou shadcn (React + Vite / Next.js com Tailwind)
  --database <db>        none (padrão), postgres, sqlite ou mongo
  --architecture <tipo>  simple, layered, clean (padrão) ou ddd
  --extras <lista>       docker, ci, integration-tests, ui-ux, security-asvs (separados por vírgula) ou none
  --harnesses <lista>    Lista separada por vírgula: opencode, claude-code, antigravity, codex, commandcode, deepcode; ou none
  --git / --no-git       Inicializa (ou não) repositório git; padrão: sim
  --yes                  Não pergunta confirmação; usa padrões para campos omitidos
  --json                 Modo máquina: saída JSON, sem prompts (exige --name e --stack)
  --dry-run              Mostra o plano e não executa comandos nem grava arquivos
  --smoke                Executa comandos de smoke após a instalação
  --plain                Sem cores e com símbolos ASCII (também sem cor com NO_COLOR)
  --no-color             Remove apenas as cores

Recorte atual:
  API: NestJS, Fastify (TypeScript + Node), Laravel, Symfony (PHP), FastAPI, Django (Python).
  Web: React + Vite, Vue + Vite, Angular, Next.js e Nuxt (TypeScript + Node), com Tailwind CSS ou CSS padrão do framework.
  CLI/Biblioteca: TypeScript + Node, Python, Go e Rust sem framework.
  Documentação: Markdown.
  Monorepo: apps/api (backend) + apps/web (frontend) + packages/contracts.

Exemplos:
  bota new
  bota new --name demo-api --stack ts::nest --yes
  bota new --name demo-cli --type cli --stack ts::nenhum --yes --dry-run
  bota new --name demo-web --stack ts::react --type web --styling tailwind --yes
  bota new --name demo-monorepo --type monorepo --backend-stack ts::nest --frontend-stack ts::react --database postgres --extras docker,ci --yes --dry-run
  bota new --name demo-web --stack ts::nuxt --type web --dry-run --json
  bota new --name demo-full --preset fullstack --yes --dry-run
  bota doctor
  bota doctor --fix
  bota doctor --adopt
  bota docs sync
  bota report minha-fatia --base main
  bota add harness claude-code
  bota add extra docker
  bota upgrade
  bota update
  bota upgrade --online
`;
}

async function main(): Promise<void> {
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error('\nUse `bota --help` para ver as opções.');
    process.exitCode = 1;
    return;
  }

  const { command, flags, values } = parsed;

  if (flags.has('--help') || flags.has('-h') || command === 'help') {
    console.log(helpText());
    return;
  }

  if (flags.has('--version') || flags.has('-v')) {
    console.log(BOTA_VERSION);
    return;
  }

  if (command === 'add') {
    const kind = parsed.positionals[1];
    const value = parsed.positionals[2];
    const targetDir = process.cwd();
    if (!kind || !value || !['harness', 'extra'].includes(kind)) {
      console.error('Uso: bota add harness <id> | bota add extra <id>');
      process.exitCode = 1;
      return;
    }
    try {
      const result =
        kind === 'harness'
          ? addHarness(targetDir, value)
          : addExtra(targetDir, value as ExtraId);
      console.log(result.message);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'update') {
    try {
      const result = await checkForUpdate();
      console.log(
        formatUpdateResult(result, {
          json: flags.has('--json'),
          plain: flags.has('--plain'),
          noColor: flags.has('--no-color'),
        }),
      );
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'upgrade') {
    const targetDir = parsed.positionals[1] ?? process.cwd();
    if (flags.has('--online')) {
      try {
        const check = await checkForUpdate();
        if (check.updateAvailable) {
          console.error(
            formatUpdateResult(check, {
              plain: flags.has('--plain'),
              noColor: flags.has('--no-color'),
            }),
          );
          process.exitCode = 1;
          return;
        }
        console.log(
          `BOTA ${check.current} está na versão mais recente (${check.latest}).`,
        );
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
        return;
      }
    }
    try {
      const result = upgradeProject(targetDir);
      console.log(result.message);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'docs') {
    if (parsed.positionals[1] !== 'sync') {
      console.error('Uso: bota docs sync [dir]');
      process.exitCode = 1;
      return;
    }
    const targetDir = parsed.positionals[2] ?? process.cwd();
    const result = docsSync(targetDir);
    if (flags.has('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      if (result.synced.length > 0) {
        console.log(`Índices sincronizados: ${result.synced.join(', ')}`);
      }
      for (const warning of result.warnings) console.log(`Aviso: ${warning}`);
      for (const error of result.errors) console.error(`Erro: ${error}`);
      if (result.ok) console.log('Documentação consistente.');
    }
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (command === 'report') {
    const slug = parsed.positionals[1];
    if (!slug) {
      console.error('Uso: bota report <slug> [dir] [--base <ref>] [--force]');
      process.exitCode = 1;
      return;
    }
    const targetDir = parsed.positionals[2] ?? process.cwd();
    try {
      const result = generateReport(targetDir, {
        slug,
        base: values.get('--base'),
        force: flags.has('--force'),
      });
      if (flags.has('--json')) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`Relatório gerado: ${result.relativePath}`);
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'doctor' || command === 'verify') {
    const targetDir = parsed.positionals[1] ?? process.cwd();
    const result = doctorProject(targetDir, {
      fix: command === 'doctor' && flags.has('--fix'),
      adopt: command === 'doctor' && flags.has('--adopt'),
    });
    console.log(
      formatDoctorResult(result, {
        json: flags.has('--json'),
        plain: flags.has('--plain'),
        noColor: flags.has('--no-color'),
      }),
    );
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (command === undefined || command === 'new') {
    const PRESETS: Record<
      string,
      {
        type: string;
        stack?: string;
        backendStack?: string;
        frontendStack?: string;
        styling?: string;
        uiLibrary?: string;
        database?: string;
        architecture?: string;
        extras?: string;
      }
    > = {
      api: {
        type: 'api',
        stack: 'ts::nest',
        database: 'postgres',
        architecture: 'clean',
        extras: 'docker,ci',
      },
      web: {
        type: 'web',
        stack: 'ts::react',
        styling: 'tailwind',
        uiLibrary: 'none',
        extras: 'docker,ci',
      },
      fullstack: {
        type: 'monorepo',
        backendStack: 'ts::nest',
        frontendStack: 'ts::react',
        styling: 'tailwind',
        database: 'postgres',
        architecture: 'clean',
        extras: 'docker,ci',
      },
      cli: {
        type: 'cli',
        stack: 'ts::nenhum',
        extras: 'ci',
      },
    };
    const presetRaw = values.get('--preset');
    const preset = presetRaw ? PRESETS[presetRaw] : undefined;
    if (presetRaw !== undefined && !preset) {
      console.error('Preset inválido: use --preset api, web, fullstack ou cli');
      process.exitCode = 1;
      return;
    }
    const name = values.get('--name');
    const description = values.get('--description');
    const internalLanguage = values.get('--internal-language');
    const externalLanguage = values.get('--external-language');
    const referenceSystem = values.get('--reference');
    const parityDocument = values.get('--parity-doc');
    const stack = values.get('--stack') ?? preset?.stack;
    const backendStack = values.get('--backend-stack') ?? preset?.backendStack;
    const frontendStack = values.get('--frontend-stack') ?? preset?.frontendStack;
    const typeRaw = values.get('--type') ?? preset?.type;
    const stylingRaw = values.get('--styling') ?? preset?.styling;
    const uiLibraryRaw = values.get('--ui-library') ?? preset?.uiLibrary;
    const databaseRaw = values.get('--database') ?? preset?.database;
    const architectureRaw = values.get('--architecture') ?? preset?.architecture;
    const extrasRaw = values.get('--extras') ?? preset?.extras;
    const harnessesRaw = values.get('--harnesses');
    if (
      typeRaw !== undefined &&
      !['api', 'backend', 'web', 'frontend', 'monorepo', 'cli', 'lib', 'docs'].includes(
        typeRaw,
      )
    ) {
      console.error(
        'Tipo inválido: use --type backend|api, frontend|web, monorepo, cli, lib ou docs',
      );
      process.exitCode = 1;
      return;
    }
    const projectType = (
      typeRaw === 'backend'
        ? 'api'
        : typeRaw === 'frontend'
          ? 'web'
          : typeRaw
    ) as
      | 'api'
      | 'web'
      | 'monorepo'
      | 'cli'
      | 'lib'
      | 'docs'
      | undefined;
    if (stylingRaw !== undefined && stylingRaw !== 'tailwind' && stylingRaw !== 'standard') {
      console.error('Estilização inválida: use --styling tailwind ou --styling standard');
      process.exitCode = 1;
      return;
    }
    if (uiLibraryRaw !== undefined && uiLibraryRaw !== 'none' && uiLibraryRaw !== 'shadcn') {
      console.error('Biblioteca de UI inválida: use --ui-library none ou --ui-library shadcn');
      process.exitCode = 1;
      return;
    }
    if (
      databaseRaw !== undefined &&
      !['none', 'postgres', 'sqlite', 'mongo'].includes(databaseRaw)
    ) {
      console.error('Banco inválido: use --database none, postgres, sqlite ou mongo');
      process.exitCode = 1;
      return;
    }
    if (
      architectureRaw !== undefined &&
      !['simple', 'layered', 'clean', 'ddd'].includes(architectureRaw)
    ) {
      console.error(
        'Arquitetura inválida: use --architecture simple, layered, clean ou ddd',
      );
      process.exitCode = 1;
      return;
    }
    const allowedExtras = [
      'docker',
      'ci',
      'integration-tests',
      'ui-ux',
      'security-asvs',
    ] as const;
    let extras: Array<(typeof allowedExtras)[number]> | undefined;
    if (extrasRaw !== undefined) {
      extras =
        extrasRaw === 'none' || extrasRaw.trim() === ''
          ? []
          : (extrasRaw
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean) as Array<(typeof allowedExtras)[number]>);
      const unknownExtras = extras.filter((extra) => !allowedExtras.includes(extra));
      if (unknownExtras.length > 0) {
        console.error(`Extra desconhecido: ${unknownExtras.join(', ')}`);
        process.exitCode = 1;
        return;
      }
    }
    let harnesses: string[] | undefined;
    if (harnessesRaw !== undefined) {
      harnesses =
        harnessesRaw === 'none' || harnessesRaw.trim() === ''
          ? []
          : harnessesRaw
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean);
      const known = new Set(HARNESSES.map((harness) => harness.id));
      const unknown = harnesses.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        console.error(`Harness desconhecido: ${unknown.join(', ')}`);
        process.exitCode = 1;
        return;
      }
    }

    const yes = flags.has('--yes') || flags.has('-y');
    const json = flags.has('--json');
    const dryRun = flags.has('--dry-run');

    let gitInit: boolean | undefined;
    if (flags.has('--git')) gitInit = true;
    if (flags.has('--no-git')) gitInit = false;

    const hasRequiredStack =
      projectType === 'monorepo'
        ? Boolean(backendStack) && Boolean(frontendStack)
        : Boolean(stack);
    const canRunWithoutTty = json || (yes && Boolean(name) && hasRequiredStack);
    if (!canRunWithoutTty && (!process.stdin.isTTY || !process.stdout.isTTY)) {
      console.error(
        '\nO modo interativo precisa de um terminal (TTY). Use --name e --stack (ou --backend-stack/--frontend-stack) com --yes (ou --json).\n',
      );
      process.exitCode = 1;
      return;
    }

    const options: WizardOptions = {
      plain: flags.has('--plain'),
      noColor: flags.has('--no-color'),
      dryRun,
      name,
      description,
      internalLanguage,
      externalLanguage,
      referenceSystem,
      parityDocument,
      stack,
      backendStack,
      frontendStack,
      type: projectType,
      styling: stylingRaw,
      uiLibrary: uiLibraryRaw as 'none' | 'shadcn' | undefined,
      database: databaseRaw as 'none' | 'postgres' | 'sqlite' | 'mongo' | undefined,
      architecture: architectureRaw as
        | 'simple'
        | 'layered'
        | 'clean'
        | 'ddd'
        | undefined,
      extras,
      harnesses,
      gitInit,
      yes,
      json,
      smoke: flags.has('--smoke'),
    };

    const result = await runNewWizard(options);
    if (result.exitCode !== 0) {
      process.exitCode = result.exitCode;
    }
    return;
  }

  console.error(`\nComando desconhecido: ${command}\n`);
  console.error(helpText());
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
