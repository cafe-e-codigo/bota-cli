# BOTA

**B**ootstrap **O**rientado a **T**emplates e **A**gentes

> Boto de botas · Bota o projeto pra rodar.

CLI de scaffold com constituição própria. Pacote npm provisório: `bota-cli` (binário `bota`), ainda sem publicação no registry.

## O que já funciona

### Estruturas de projeto

- **Backend (API)** (`--type api` ou `--type backend`)
  - `TypeScript + Node`: NestJS, Fastify
  - `PHP`: Laravel, Symfony
  - `Python`: FastAPI, Django
- **Frontend (Web)** (`--type web` ou `--type frontend`)
  - `TypeScript + Node`: React + Vite, Vue + Vite, Angular, Next.js, Nuxt
  - estilização: **Tailwind CSS** (padrão) ou **CSS padrão do framework**
  - biblioteca de UI: **nenhuma** (padrão) ou **shadcn/ui** (React + Vite e Next.js com Tailwind CSS; CLI do shadcn fixado em `4.24.1`; gera `components.json`, `src/lib/utils.ts` e o componente `button`)
- **Monorepo (frontend + backend)** (`--type monorepo`)
  - `apps/api`: qualquer stack de Backend
  - `apps/web`: qualquer stack de Frontend
  - `packages/contracts/`: pacote TypeScript real (`package.json`, `tsconfig.json`, `src/index.ts`) com `HealthResponse` e `ApiError`; quando o monorepo é workspace-aware (ambos os lados Node/TS), os apps TS recebem a dependência `workspace:*`; em monorepo misto o pacote fica como referência standalone de contratos
  - `pnpm-workspace.yaml`, `package.json` raiz, lockfile único e instalação na raiz quando os dois lados são Node/TS
  - `AGENTS.md` por app apontando para o contrato raiz
  - Docker raiz com serviços `api`, `web` e `db`
- **CLI / Biblioteca**
  - `TypeScript + Node` (pnpm + TypeScript), `Python` (uv), `Go`, `Rust`
- **Documentação**
  - `Markdown / Docs`

### Banco de dados (wiring real)

A escolha de banco é validada contra a stack; combinações não implementadas são rejeitadas com mensagem clara.

| Stack | Bancos suportados | Wiring gerado |
| --- | --- | --- |
| NestJS | `none`, `postgres`, `sqlite`, `mongo` | `@nestjs/config` + TypeORM (`pg`, `sql.js`, `mongodb`), `DatabaseModule` importado em `AppModule`, envs |
| Fastify | `none`, `postgres`, `sqlite`, `mongo` | plugin autoload `plugins/database.js` (`pg`, `node:sqlite`, `mongodb`) + `/health/db` |
| FastAPI | `none`, `postgres`, `sqlite`, `mongo` | SQLAlchemy (`psycopg[binary]`/SQLite) ou Motor + `database.py` + `/health/db` |
| Django | `none`, `postgres`, `sqlite` | `dj-database-url` + `settings.py` com `DATABASE_URL` (`psycopg[binary]` no Postgres) |
| Laravel | `none`, `postgres` | `.env`/`.env.example` com `DB_*` (sem `DATABASE_URL` divergente); Sail é usado em projeto único com Docker e, com Postgres, `--with=pgsql` |
| Symfony | `none`, `postgres` | `symfony/orm-pack` + `DATABASE_URL` no `.env` |
| Web / CLI / Biblioteca / Docs | `none` | — |

Projetos com banco recebem `.env.example` e `.env` local. Em projeto único o par fica na raiz; em monorepo os arquivos ficam em `apps/api/` e, com Docker, também na raiz. Em geral `.env.example` usa host `db` (compose) e `.env` usa `localhost`/caminho SQLite; Laravel usa `DB_*` e, no Sail, `DB_HOST=pgsql`. Fastify + SQLite usa `node:sqlite` e ajusta `engines.node` para `>=22.5`; o próprio CLI exige Node `>=22.5`.

### Arquitetura

`simple`, `layered`, `clean` e `ddd` agora geram esqueleto de camadas por stack (`src/` em TS/Rust, `internal/` em Go, `app/` em Python/Laravel, `src/` em Symfony), com `README.md` por camada e `docs/architecture/README.md`. `simple` mantém a estrutura padrão do framework. O ADR `docs/adr/0001-architecture.md` registra a decisão.

### Geração real

- Gerador oficial de cada framework executado em diretório de staging.
- Pré-requisitos checados antes de criar qualquer coisa.
- Validação de arquivos esperados, smoke check opcional e rollback completo do staging em caso de falha.
- `git init` opcional; se desmarcado, `.git` criado por gerador é removido.
- Overlay do projeto: `AGENTS.md`, `.bota/project.json`, `.bota/kit/`, `.bota/harnesses.json`.
- Extras:
  - `Docker`: `Dockerfile`, `.dockerignore` (sem `.env`/`.env.*` no contexto, preservando `.env.example`), `docker-compose.yml` e `.env.example`; monorepo workspace-aware também gera `.dockerignore` raiz; rede segmentada (`frontend`: web+api; `backend`: api+db; banco sem porta pública); `network: host` só com `BOTA_DOCKER_BUILD_NETWORK=host`; Laravel usa Sail via `laravel/sail` + `sail:install`; PHP em Docker (Symfony e Laravel em monorepo) instala Composer e extensões `pdo_pgsql`/`pdo_sqlite`/`mbstring`/`xml`;
  - `CI`: `.github/workflows/ci.yml` (monorepo workspace-aware usa um job com instalação na raiz e `pnpm build`/`pnpm test`; monorepo misto usa passos por app);
  - `testes de integração`: `tests/integration/README.md`;
  - `UI/UX` e `segurança/ASVS`: ampliam skills/agentes selecionados.
- Pré-requisitos especiais checados no preflight: `php-xml` para Laravel/Symfony.

### Harnesses

Selecionáveis no wizard (checkbox) ou via `--harnesses`:

- `opencode` (nativo): `AGENTS.md` + `.opencode/skills/` + `.opencode/agents/` (`mode: subagent`) + `.opencode/commands/`;
- `claude-code` (nativo): `CLAUDE.md` + `.claude/skills/` + `.claude/agents/` + `.claude/commands/`;
- `antigravity` (nativo): `AGENTS.md` + `.agents/rules/bota-core.md` (`trigger: always_on`) + `.agents/skills/` + `.agents/agents/` (`subagent: true`, `mainAgent: false`);
- `codex` (nativo): `AGENTS.md` + `.agents/skills/`;
- `commandcode`, `deepcode` (fallback): `AGENTS.md` + `.agents/skills/` (marcados como fallback no wizard e no manifesto; adaptadores nativos ainda não verificados).

Comandos gerados para OpenCode e Claude Code: `/plan`, `/verify`, `/review`, `/ship`.

O `AGENTS.md` e o kit obrigam o roteamento por agentes especializados e skills: o plano e o relatório final devem declarar `Agentes:` e `Skills:`, usar subagentes nativos quando existirem e, em harness sem subagente nativo, assumir o papel via skill declarando a limitação.

Antes de commit, push ou PR, o projeto tem uma trava de finish check: `.bota/kit/scripts/finish-check.sh --fix` aplica correções disponíveis e `.bota/kit/scripts/finish-check.sh` precisa sair com código 0 (doctor, lint, typecheck, testes, build, checks da stack e `.bota/finish-check.local.sh`). Os hooks `.bota/kit/hooks/pre-commit`, `commit-msg` e `pre-push` são ativados via `core.hooksPath`; commits seguem Conventional Commits e nunca incluem `Co-Authored-By`. O hook precisa do binário `bota` no `PATH` ou da variável `BOTA_BIN`. Em projetos criados com `--no-git`, rode `git config core.hooksPath .bota/kit/hooks` depois de inicializar o repositório ou rode `bota upgrade`.

### Operações no projeto

- `bota doctor [dir] [--fix] [--json]`: valida manifesto, kit gerenciado, `AGENTS.md`, placeholders, saídas de harness, symlinks, `packageManager`, arquivos de verificação, compose/Dockerfile, CI e docs de arquitetura. Detecta drift do kit e do `AGENTS.md`; `--fix` sincroniza arquivos gerenciados, recria links e corrige `packageManager` com segurança.
- `bota verify [dir]`: mesma verificação em modo somente leitura.
- `bota add harness <id>`: adiciona harness e regenera links/manifesto.
- `bota add extra <id>`: adiciona `docker`, `ci`, `integration-tests`, `ui-ux` ou `security-asvs`, sincroniza kit e harnesses.
- `bota upgrade [dir]`: sincroniza `.bota/kit` (remove arquivos obsoletos e atualiza os gerenciados), `AGENTS.md`, versão do manifesto e links de harnesses sem alterar o código do app nem customizações fora dos arquivos gerenciados. Com `--online`, consulta o npm antes e bloqueia se houver versão mais nova do CLI.
- `bota update [--json]`: consulta o registry npm (`bota-cli/latest`), compara com a versão instalada e informa se há atualização; não instala nada sozinho. Para atualizar o CLI use `npm install -g bota-cli@latest` ou execute `npx bota-cli@latest upgrade` direto no projeto; depois disso, `bota upgrade` usa os templates da versão atualizada. O registry pode ser sobrescrito com `BOTA_REGISTRY_URL`.

### Presets

`--preset api|web|fullstack|cli` preenche padrões; flags explícitas vencem o preset.

### Marca e apresentação

- Cores semânticas, símbolos geométricos e nenhum emoji no fluxo do CLI.
- Fallback `--plain` (ASCII, sem cor) e `--no-color`; respeita `NO_COLOR` e `TERM=dumb`.
- Nome do pacote/CLI centralizado no manifesto e no help.

## Uso

```bash
pnpm install
pnpm build
node dist/src/cli.js new
```

Wizard interativo com setas, espaço, checkboxes e radio buttons. Ou modo não interativo:

```bash
# Backend (API)
node dist/src/cli.js new \
  --name demo-api \
  --description "API de pedidos" \
  --stack ts::nest \
  --database postgres \
  --architecture clean \
  --yes --dry-run

# Frontend (Web) com Tailwind e shadcn/ui
node dist/src/cli.js new \
  --name demo-web \
  --stack ts::react \
  --type web \
  --styling tailwind \
  --ui-library shadcn \
  --yes

# Monorepo com apps/api + apps/web + contracts
node dist/src/cli.js new \
  --name demo-mono \
  --type monorepo \
  --backend-stack ts::nest \
  --frontend-stack ts::react \
  --styling tailwind \
  --database postgres \
  --architecture ddd \
  --extras docker,ci \
  --harnesses opencode,claude-code,antigravity \
  --yes

# Preset
node dist/src/cli.js new --name demo-full --preset fullstack --yes --dry-run

# Plano legível por máquina
node dist/src/cli.js new --name demo-web --stack ts::nuxt --type web --dry-run --json

# Diagnóstico e operações
node dist/src/cli.js doctor demo-mono
node dist/src/cli.js doctor demo-mono --fix
node dist/src/cli.js add harness claude-code
node dist/src/cli.js add extra docker
node dist/src/cli.js upgrade demo-mono
```

Flags de `new`: `--name`, `--description`, `--preset <api|web|fullstack|cli>`, `--type <api|backend|web|frontend|monorepo|cli|lib|docs>`, `--stack`, `--backend-stack`, `--frontend-stack`, `--styling <tailwind|standard>`, `--ui-library <none|shadcn>`, `--database <none|postgres|sqlite|mongo>`, `--architecture <simple|layered|clean|ddd>`, `--extras <docker,ci,integration-tests,ui-ux,security-asvs|none>`, `--harnesses <lista|none>`, `--git/--no-git`, `--yes`, `--json`, `--dry-run`, `--smoke`, `--plain`, `--no-color`.

O wizard interativo segue o fluxo: nome → descrição → estrutura → stack (ou stack do backend + stack do frontend no monorepo) → banco (somente API/monorepo, filtrado pela stack) → arquitetura → estilização (quando há frontend) → biblioteca de UI (React + Vite/Next.js com Tailwind) → extras → harnesses → git → confirmação.

## Testes

```bash
pnpm test          # unitários + integração rápida (sem rede)
pnpm test:pty      # fluxos interativos em pseudo-terminal
pnpm test:package  # npm pack + npx via tarball + instalação global isolada
pnpm test:e2e      # instalação real de todas as stacks (rede + ferramentas)
BOTA_E2E_STACK=react-shadcn pnpm test:e2e
node scripts/verify-compose.mjs  # docker compose config nos perfis principais
BOTA_E2E=1 BOTA_E2E_REQUIRE=1 BOTA_E2E_STACK=react-shadcn pnpm test:e2e
```

### Validação E2E neste ambiente

Já passaram em execução real neste ambiente: `nest`, `nest-postgres`, `fastapi`, `fastapi-sqlite`, `fastify`, `fastify-sqlite`, `django`, `django-postgres`, `react`, `vue`, `angular`, `next`, `nuxt`, `react-standard` (CSS padrão), `cli-ts`, `lib-python`, `docs`, `react-shadcn`, `next-shadcn` e um monorepo real `apps/api` (NestJS) + `apps/web` (React + Vite) com Postgres, Docker/CI, contratos, instalação na raiz e `docker compose config` válido. `docker compose build` também foi validado manualmente em projeto único NestJS e em monorepo workspace-aware NestJS + React com contratos.

- `laravel` e `symfony`: pulados localmente porque o PHP local não tem `ext-xml` (o preflight detecta `php-xml` como pré-requisito); entram na matriz do CI com `setup-php`.
- `cli-go` e `cli-rust`: não executados localmente porque Go e Cargo não estão instalados; entram na matriz do CI com `setup-go` e `rust-toolchain`.
- O workflow do GitHub Actions (`.github/workflows/ci.yml`) ainda não foi executado em um runner real nesta sessão.

## Publicação

- `npm pack` / `pnpm test:package` validam o tarball.
- `npm publish --dry-run` foi executado com sucesso localmente (sem login).
- `.github/workflows/release.yml` só executa em tag `v*`: primeiro chama o workflow de CI completo (unitários, PTY, package, compose config e matriz E2E) e depois valida a tag contra `package.json`, `src/version.ts` e `templates/kit/catalog.json`.
- A publicação usa o environment `npm` (com aprovação configurável no GitHub), permissions mínimas, actions pinadas por SHA e `npm publish --provenance --access public` com `NPM_TOKEN`.
- Nome `bota-cli` consultado no registry em 2026-12-24: sem versão publicada; disponibilidade definitiva deve ser confirmada antes do publish.
- Publicação real exige `npm login`/token da conta (bloqueado neste ambiente por ausência de autenticação), repositório remoto no GitHub e autorização explícita.

```bash
npm login
npm publish
npx bota-cli@latest new
npm install -g bota-cli && bota new
```

## Limitações atuais

- Laravel web/full-stack, Symfony web e Django web como app único não expostos; no monorepo podem entrar como backend (Laravel/Symfony/Django) com frontend Web.
- No monorepo, o backend Laravel não usa Sail; o Docker raiz gera imagem PHP com `composer install` e extensões para `apps/api` (não validada localmente porque o PHP local não tem `ext-xml`).
- Laravel com Docker aceita apenas `none` ou `postgres`; SQLite explícito e MongoDB não são expostos para evitar prometer configuração não conectada.
- `bota add extra` não reconfigura banco nem arquitetura; essas escolhas são feitas na criação. `bota add` cobre harness e extra. `bota upgrade` sincroniza `.bota/kit`, `AGENTS.md`, manifesto e links de harness, remove arquivos obsoletos do kit e não altera código do app nem customizações fora dos arquivos gerenciados.
- `bota doctor --fix` sincroniza arquivos gerenciados (`.bota/kit`, `AGENTS.md`, harnesses e manifesto) e corrige `packageManager`; arquivos de app ausentes continuam reportados como erro.
- O workspace pnpm raiz é gerado quando ambos os lados são Node/TS; a instalação na raiz é executada pelo scaffold; em monorepo misto cada app mantém sua instalação.
- A pergunta "Instalar dependências agora?" do protótipo continua sem controle `--no-install`: os geradores oficiais instalam dependências e o wiring de banco/UI depende disso.
- `Docker` gera arquivos e `docker compose config` é validado por script; `docker compose build` foi validado manualmente em projeto único NestJS e em monorepo workspace-aware Nest + React com contratos, mas build/execução de containers ainda não são exercitados automaticamente pelo CLI/CI.
- Laravel Docker usa Sail; como o PHP local não tem `ext-xml`, essa receita ainda precisa de validação E2E em CI com PHP completo.
- Adaptadores CommandCode e DeepCode são fallback para `AGENTS.md` + `.agents/skills` até validação das convenções nativas.
- Go e Rust foram adicionados ao catálogo, mas o E2E real deles ainda depende do CI/ferramentas locais.

## Licença

O BOTA é distribuído sob a licença AGPL-3.0-only; veja `LICENSE`.

## Third-party

Skills e agentes adaptados de acervos externos estão documentados em `THIRD-PARTY-NOTICES.md`; cópias da licença e dos avisos ficam em `templates/kit/licenses/`.
