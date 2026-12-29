# BOTA

**Bootstrap Orientado a Templates e Agentes**

CLI para criar projetos já organizados, com banco conectado, Docker, CI, agentes especializados e regras de trabalho prontas para usar.

> Boto de botas · Bota o projeto pra rodar.

[![npm](https://img.shields.io/npm/v/bota-cli.svg)](https://www.npmjs.com/package/bota-cli)
[![CI](https://github.com/cafe-e-codigo/bota-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/cafe-e-codigo/bota-cli/actions/workflows/ci.yml)
![licença](https://img.shields.io/badge/license-AGPL--3.0--only-blue)

## Instalação

Você pode usar o BOTA de três formas.

### Sem instalar, via `npx`

Ideal para testar ou criar um projeto sem deixar nada instalado globalmente:

```bash
npx bota-cli@latest new
```

Também funciona com argumentos:

```bash
npx bota-cli@latest new \
  --name minha-api \
  --type api \
  --stack ts::nest \
  --database postgres \
  --architecture clean \
  --extras docker,ci \
  --harnesses opencode,claude-code \
  --yes
```

Para atualizar um projeto existente usando sempre a versão mais nova sem instalar:

```bash
npx bota-cli@latest upgrade /caminho/do/projeto
```

### Global

Instale uma vez e use o comando `bota` em qualquer lugar:

```bash
npm install -g bota-cli@latest
bota --version
bota new
```

Com pnpm:

```bash
pnpm add -g bota-cli@latest
bota new
```

### Local no projeto

Se quiser fixar a versão do BOTA dentro de um repositório:

```bash
npm install --save-dev bota-cli
npx bota new
```

Ou com pnpm:

```bash
pnpm add -D bota-cli
pnpm exec bota new
```

### Rodando a partir do código-fonte

Para contribuir com o BOTA:

```bash
git clone https://github.com/cafe-e-codigo/bota-cli.git
cd bota-cli
pnpm install
pnpm build
node dist/src/cli.js --version

# opcional: expõe o comando `bota` apontando para este clone
npm link
```

Requisito: Node.js `>= 22.5`.

## Primeiro projeto

Rode o wizard:

```bash
bota new
```

Ele pergunta nome, descrição, tipo de projeto, stack, banco, arquitetura, estilização, extras, harnesses e se o projeto deve iniciar com Git.

Se preferir modo não interativo, informe as opções:

```bash
# Backend API
bota new \
  --name minha-api \
  --description "API de pedidos" \
  --type api \
  --stack ts::nest \
  --database postgres \
  --architecture clean \
  --extras docker,ci \
  --harnesses opencode,claude-code \
  --yes

# Frontend Web com Tailwind e shadcn/ui
bota new \
  --name meu-site \
  --type web \
  --stack ts::react \
  --styling tailwind \
  --ui-library shadcn \
  --yes

# Monorepo: apps/api + apps/web + packages/contracts
bota new \
  --name meu-monorepo \
  --type monorepo \
  --backend-stack ts::nest \
  --frontend-stack ts::react \
  --styling tailwind \
  --database postgres \
  --architecture ddd \
  --extras docker,ci \
  --harnesses opencode,claude-code,antigravity \
  --yes
```

Use `--dry-run` para ver o plano sem criar arquivos:

```bash
bota new --name demo-api --type api --stack ts::nest --yes --dry-run
```

## O que o BOTA gera

O projeto é criado em um diretório temporário primeiro. O gerador oficial do framework é executado ali; se algo falhar, o diretório parcial é descartado e nada é deixado no destino.

Depois o BOTA adiciona:

- `AGENTS.md` com as regras do projeto;
- `.bota/project.json` com o manifesto da geração;
- `.bota/kit/` com skills, agentes, comandos, guardrails, workflows, licenças, scripts e hooks;
- `.bota/harnesses.json` com os harnesses configurados;
- arquivos específicos dos harnesses escolhidos;
- banco de dados conectado de verdade, quando selecionado;
- estrutura de arquitetura, quando selecionada;
- extras como Docker, CI e testes de integração.

### Stacks disponíveis

| Tipo | Stacks |
| --- | --- |
| Backend API | NestJS, Fastify (TypeScript); Laravel, Symfony (PHP); FastAPI, Django (Python) |
| Frontend Web | React + Vite, Vue + Vite, Angular, Next.js, Nuxt (TypeScript) |
| Monorepo | qualquer backend em `apps/api` + qualquer frontend em `apps/web` + `packages/contracts` |
| CLI / Biblioteca | TypeScript, Python, Go, Rust |
| Documentação | Markdown |

No frontend, a estilização pode ser **Tailwind CSS** (padrão) ou **CSS padrão do framework**. O **shadcn/ui** está disponível para React + Vite e Next.js com Tailwind e gera `components.json`, `src/lib/utils.ts` e o componente `button`.

No monorepo, `packages/contracts` é um pacote TypeScript real com tipos compartilhados. Quando os dois lados são TypeScript/Node, o projeto usa um workspace pnpm único na raiz, com lockfile e `node_modules` compartilhados.

### Bancos suportados

| Stack | Bancos |
| --- | --- |
| NestJS, Fastify, FastAPI | `none`, `postgres`, `sqlite`, `mongo` |
| Django | `none`, `postgres`, `sqlite` |
| Laravel, Symfony | `none`, `postgres` |
| Web, CLI, Biblioteca, Documentação | `none` |

Projetos com banco recebem `.env.example` e `.env` local. Em monorepo, os arquivos ficam em `apps/api/` e, quando há Docker, também na raiz.

### Arquitetura

- `simple`: mantém a estrutura padrão do framework.
- `layered`, `clean` e `ddd`: criam as camadas da stack, READMEs por camada e `docs/architecture/README.md`.
- Todos os tipos de projeto exceto `docs` recebem o ADR inicial `docs/adr/0001-architecture.md` (MADR adaptado do kit) e os índices `docs/adr/README.md` e `docs/specs/README.md`; projetos existentes são migrados pelo `bota upgrade` e pelo `bota doctor --fix`.
- O `bota doctor` valida nome `NNNN-slug.md`, campos `Status`, seções obrigatórias, requisitos `RF-*`/critérios `CA-*` das Specs, links dos índices e arquivos não indexados; também emite avisos de acessibilidade web (diálogos sem Escape/foco, `aria-invalid` sem `aria-describedby`, campos com erro sem `aria-invalid` e alvos CSS menores que 24px) e skills sem referência em `docs/temp`.
- `bota docs sync` sincroniza os índices e falha se links, status, seções ou `RF-*`/`CA-*` estiverem inconsistentes. `bota report <slug> [--base <ref>]` gera rascunho em `docs/temp/reports/` com contagens obtidas por comando, arquivos alterados e matriz `RF`/`CA` → testes.

### Extras

- `docker`: Dockerfile, `.dockerignore`, `docker-compose.yml`, `.env.example` e rede segmentada (`frontend` para web + api, `backend` para api + db, banco sem porta pública). O build usa `network: host` apenas quando `BOTA_DOCKER_BUILD_NETWORK=host`. Laravel projeto único usa Sail.
- `ci`: workflow do GitHub Actions com install, build, test e typecheck conforme a stack.
- `integration-tests`: pasta e guia de testes de integração.
- `ui-ux` e `security-asvs`: incluem skills e agentes adicionais no kit do projeto.

### Harnesses

| Harness | Arquivos gerados |
| --- | --- |
| `opencode` | `AGENTS.md`, `.opencode/skills/`, `.opencode/agents/` (`mode: subagent`) e `.opencode/commands/` |
| `claude-code` | `CLAUDE.md`, `.claude/skills/`, `.claude/agents/` e `.claude/commands/` |
| `antigravity` | `AGENTS.md`, `.agents/rules/bota-core.md`, `.agents/skills/` e `.agents/agents/` |
| `codex` | `AGENTS.md` e `.agents/skills/` |
| `commandcode`, `deepcode` | fallback com `AGENTS.md` e `.agents/skills/` |

Os comandos `/plan`, `/verify`, `/review` e `/ship` são gerados para OpenCode e Claude Code.

## Regras que já vêm no projeto

O `AGENTS.md` e o kit não são apenas documentação decorativa. Eles definem regras que o agente deve seguir:

- **Planning mode**: antes de implementar, apresentar plano proporcional ao risco e aguardar aprovação explícita; mudanças em arquivos gerenciados devem ser declaradas.
- **Decisões e especificações**: antes de planejar, ler `docs/adr/README.md` e `docs/specs/README.md` quando existirem; ADRs (MADR adaptado, seções em português) e Specs `Accepted` aplicáveis são vinculantes. Decisão arquitetural durável vira ADR; feature multi-etapas ou mudança de contrato vira Spec com `RF-*` e `CA-*`; ambos nascem como `Proposed` e viram `Accepted` após aprovação humana. Mudança de decisão exige nova ADR que superseda a anterior (a antiga vira `Superseded` quando a nova é aceita). Índices desatualizados são detectados pelo `bota doctor` e corrigidos por `--fix`.
- **Agentes e skills**: rotear a tarefa por `.bota/kit/roles/ROUTING.md`, usar subagentes quando o harness suportar e declarar `Agentes:` e `Skills:` no plano e no relatório final.
- **Finish check**: antes de commit, rodar `.bota/kit/scripts/finish-check.sh --quick`; antes de push ou PR, rodar `--full`. O perfil quick roda testes apenas dos apps afetados quando possível, pula build e alterações só de documentação, e usa cache por árvore Git em `.bota/tmp/verified-tree-<perfil>`. Se qualquer etapa falhar, o próximo passo é bloqueado.
- **Git hooks**: `pre-commit` e `pre-push` rodam o finish check; `commit-msg` exige Conventional Commits e proíbe `Co-Authored-By`. O BOTA configura `core.hooksPath` para `.bota/kit/hooks`.
- **Verificação**: executar os checks aplicáveis e registrar comando, código de saída e resultado.

O finish check cobre `bota doctor`, lint, typecheck, testes, build (no perfil full), checks específicos da stack (Go, Rust, Python, PHP), tempo por etapa e cache por árvore Git. O script precisa encontrar o binário `bota` no `PATH` ou na variável `BOTA_BIN`. Em projetos criados com `--no-git`, rode `git config core.hooksPath .bota/kit/hooks` depois de inicializar o repositório ou rode `bota upgrade`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `bota new` | Cria um projeto pelo wizard interativo ou por flags |
| `bota doctor [dir] [--fix] [--adopt] [--json]` | Valida manifesto, kit, `AGENTS.md`, harnesses, symlinks, `packageManager`, extras, arquivos do BOTA fora do Git e avisos de acessibilidade/skills sem referência. `--fix` sincroniza arquivos gerenciados; `--adopt` adiciona ao Git apenas artefatos gerenciados do BOTA |
| `bota verify [dir]` | Mesma verificação do doctor, somente leitura |
| `bota docs sync [dir]` | Sincroniza índices de ADR/Spec e valida links, status, seções e `RF-*`/`CA-*` |
| `bota report <slug> [dir] [--base <ref>] [--force]` | Gera rascunho de relatório/matriz em `docs/temp/reports/` com contagens verificadas por comando |
| `bota add harness <id>` | Adiciona um harness ao projeto existente e regenera links/manifesto |
| `bota add extra <id>` | Adiciona um extra, sincroniza kit e harnesses |
| `bota upgrade [dir] [--online]` | Sincroniza `.bota/kit`, `AGENTS.md`, manifesto, links e hooks sem alterar o código do app. `--online` bloqueia se o CLI instalado estiver desatualizado |
| `bota update [--json]` | Consulta o npm e informa se existe versão mais nova do `bota-cli`; não instala nada sozinho |
| `bota --help` / `bota --version` | Ajuda e versão |

### Flags de `bota new`

| Flag | Valores |
| --- | --- |
| `--name <nome>` | Nome do projeto |
| `--description <texto>` | Descrição curta |
| `--preset <nome>` | `api`, `web`, `fullstack` ou `cli` |
| `--type <tipo>` | `api` (ou `backend`), `web` (ou `frontend`), `monorepo`, `cli`, `lib`, `docs` |
| `--stack <chave>` | Stack única, por exemplo `ts::nest`, `python::fastapi`, `go::nenhum` |
| `--backend-stack <chave>` | Stack de `apps/api` no monorepo |
| `--frontend-stack <chave>` | Stack de `apps/web` no monorepo |
| `--styling <modo>` | `tailwind` (padrão Web) ou `standard` |
| `--ui-library <lib>` | `none` (padrão) ou `shadcn` |
| `--database <db>` | `none` (padrão), `postgres`, `sqlite` ou `mongo` |
| `--architecture <tipo>` | `simple`, `layered`, `clean` (padrão) ou `ddd` |
| `--extras <lista>` | `docker,ci,integration-tests,ui-ux,security-asvs` ou `none` |
| `--harnesses <lista>` | `opencode,claude-code,antigravity,codex,commandcode,deepcode` ou `none` |
| `--git` / `--no-git` | Inicializa repositório Git; padrão: sim |
| `--yes` | Aceita padrões e não pergunta confirmação |
| `--dry-run` | Mostra o plano sem executar nem gravar arquivos |
| `--smoke` | Executa smoke check após a instalação |
| `--json` | Saída de máquina, sem prompts |
| `--plain` / `--no-color` | Remove símbolos/cores quando necessário |

## Atualizando o BOTA

O BOTA tem dois níveis de atualização:

1. **Atualizar o CLI**: consultar a versão publicada no npm.
2. **Atualizar um projeto**: aplicar no projeto os templates, regras e arquivos gerenciados da versão instalada do CLI.

Para verificar se há versão nova:

```bash
bota update
```

Se houver versão nova, atualize o CLI:

```bash
npm install -g bota-cli@latest
# ou rode a versão mais nova direto no projeto
npx bota-cli@latest upgrade /caminho/do/projeto
```

Depois, dentro do projeto:

```bash
bota upgrade
```

Para garantir que o projeto não seja migrado com um CLI antigo:

```bash
bota upgrade --online
```

Objetos fora dos arquivos gerenciados — código do app, `docker-compose.yml`, CI, contratos, `.env` e customizações — não são alterados pelo `bota upgrade`.

## Desenvolvimento

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm test:pty
pnpm test:package
pnpm test:e2e
node scripts/verify-compose.mjs
```

Os testes E2E baixam geradores e dependências reais. Para rodar um stack específico:

```bash
BOTA_E2E_STACK=react-shadcn pnpm test:e2e
```

No CI, a matriz E2E cobre todas as stacks, incluindo Laravel, Symfony, Go e Rust.

## Limitações conhecidas

- Laravel web/full-stack, Symfony web e Django web como app único não são expostos; no monorepo eles podem entrar como backend.
- No monorepo, o backend Laravel não usa Sail; o Docker raiz usa uma imagem PHP com `composer install` e extensões.
- Laravel com Docker aceita apenas `none` ou `postgres`.
- `bota add extra` não reconfigura banco nem arquitetura; essas escolhas são feitas na criação.
- O prompt "Instalar dependências agora?" do protótipo ainda não tem um controle `--no-install`.
- O build/execução de containers não é executado automaticamente pelo CLI; o CI valida `docker compose config` e o build foi validado manualmente.
- CommandCode e DeepCode usam fallback para `AGENTS.md` + `.agents/skills/` até validação das convenções nativas.

## Publicação

O release é feito por tag `v*` no GitHub Actions. O workflow `.github/workflows/release.yml`:

1. executa o CI completo (unitários, PTY, package, compose e matriz E2E);
2. valida a coerência da versão em `package.json`, `src/version.ts` e `templates/kit/catalog.json`;
3. publica no npm com provenance via `NPM_TOKEN`.

O npm pode colocar a versão em **staged publishing**; nesse caso é preciso aprovar a versão no npmjs.com com 2FA antes de ela ficar disponível como `latest`.

## Licença

AGPL-3.0-only. Veja [LICENSE](LICENSE).

Avisos de terceiros e cópias das licenças do kit estão em [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) e `templates/kit/licenses/`.
