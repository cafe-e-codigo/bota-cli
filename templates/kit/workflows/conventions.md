# Convenções de processo do BOTA

- Artefatos temporários de planejamento ficam em `docs/temp/` (por exemplo, `docs/temp/plans/YYYY-MM-DD-<feature>.md`).
- Decisões arquiteturais duráveis ficam em `docs/adr/NNNN-slug.md` e são indexadas em `docs/adr/README.md`; nascem como `Proposed` e passam a `Accepted` após aprovação humana.
- Especificações de trabalho ficam em `docs/specs/NNNN-slug.md` e são indexadas em `docs/specs/README.md`; nascem como `Proposed` e passam a `Accepted` após aprovação humana.
- Sempre que criar ou alterar o status de uma ADR/Spec, atualize o índice correspondente; `bota doctor` verifica links e arquivos não indexados e `bota docs sync` sincroniza índices e falha se links, status, seções ou RF/CA estiverem inconsistentes.
- Relatórios de fatia podem partir de `bota report <slug> [--base <ref>]`, que grava rascunho em `docs/temp/reports/` com contagens obtidas por comando, arquivos alterados e matriz RF/CA → testes; achados e decisões continuam exigindo julgamento humano.
- A fonte canônica do kit no projeto é `.bota/kit/`.
- A autoridade e o roteamento de papéis estão em `.bota/kit/roles/ROUTING.md`.
- Guardrails ficam em `.bota/kit/guardrails/`; guidelines em `.bota/kit/guidelines/`.
- Skills ficam em `.bota/kit/skills/<id>/SKILL.md`; agentes em `.bota/kit/agents/<id>.md`.
- O manifesto do projeto fica em `.bota/project.json`.

## Planejamento

Mudanças de implementação seguem `.bota/kit/workflows/planning-mode.md` e a skill `planning-mode`.
Planos podem ser curtos quando o risco é baixo, mas não podem começar edições antes da aprovação.

## Agentes e skills

Tarefas seguem `.bota/kit/workflows/specialist-routing.md` e `.bota/kit/guardrails/specialist-routing.md`.
O plano e o relatório final devem declarar `Agentes:` e `Skills:` (ou `nenhum` com justificativa).

## Verificação

Antes de declarar uma tarefa concluída, execute os checks aplicáveis e registre comando, código de saída e resultado relevante.

## Revisão

Mudanças relevantes pedem revisão independente com contexto limpo; a classificação de risco completa/reduzida, checklist e escalonamento estão em `.bota/kit/guardrails/independent-review.md`. Achados devem ser corrigidos antes de encerrar.

## Paralelismo, worktrees e ownership

- Trabalho paralelo com subagentes pode usar worktrees isolados (`git worktree add`) para evitar disputa de working tree e índice.
- Arquivos compartilhados (lockfile, `package.json`, configuração raiz, índices de ADR/Spec, `AGENTS.md`) têm um único dono por onda; os demais agentes propõem a mudança ao dono em vez de editar concorrentemente.
- Cada subagente declara arquivos sob sua responsabilidade no retorno e não altera arquivos de outro dono sem coordenação.

## Finish check, commit e PR

Antes de commit, push ou PR, siga `.bota/kit/workflows/finish-check.md` e `.bota/kit/guardrails/finish-check.md`.
O finish check é uma trava: se falhar, o commit/push/PR não acontece. Commits usam Conventional Commits e nunca incluem `Co-Authored-By`.
