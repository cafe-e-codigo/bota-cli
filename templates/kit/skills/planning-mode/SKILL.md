---
name: "planning-mode"
description: "Exige planejamento e aprovação explícita antes de qualquer implementação no projeto."
---

# Planning mode

Use esta skill antes de qualquer implementação no projeto.

## Procedimento

1. Abra o planejamento e declare que ainda não vai editar.
2. Leia o contexto necessário: regras, arquivos, testes e restrições relevantes.
3. Consulte `docs/adr/README.md` e `docs/specs/README.md` quando existirem. ADRs e Specs com status `Accepted` que afetam a área são vinculantes; cite os caminhos aplicáveis no plano (`ADRs:` e `Spec:`).
4. Classifique o artefato necessário:
   - mudança pequena e reversível: plano curto, sem arquivo;
   - decisão arquitetural, de contrato ou padrão durável: crie/atualize ADR MADR em `docs/adr/NNNN-slug.md` (status `Proposed` até aprovação);
   - feature multi-etapas ou mudança de contrato/interface: crie/atualize Spec em `docs/specs/NNNN-slug.md` usando `references/spec-template.md` (status `Proposed` até aprovação);
   - PRD e RFC são opcionais e não substituem ADR/Spec.
   Sempre que criar ou atualizar ADR/Spec, atualize o índice correspondente em `docs/adr/README.md` ou `docs/specs/README.md`.
5. Descreva o plano de forma proporcional ao risco:
   - objetivo e problema;
   - escopo e fora de escopo;
   - ADRs e Spec aplicáveis (ou por que nenhum se aplica);
   - impacto no kit ou em arquivos gerenciados;
   - arquivos/áreas afetadas;
   - decisões e trade-offs;
   - como será verificado.
6. Aguarde aprovação explícita do humano.
7. Após a aprovação, promova ADR/Spec criadas como `Proposed` para `Accepted` (e marque como `Superseded` a ADR substituída, se houver), atualize o índice e só então implemente dentro do escopo aprovado.

Para planos de mudança de risco médio, use `references/plan-template.md`. Para planos de implementação multi-etapa, use a skill `writing-plans`.

## Durante o planejamento

- **Permitido:** ler arquivos, pesquisar, executar comandos somente-leitura, analisar alternativas e fazer perguntas.
- **Exceção de documentação:** quando o plano exigir registrar uma decisão ou especificação para revisão, é permitido criar/atualizar somente ADR/Spec em `docs/adr/NNNN-*.md` ou `docs/specs/NNNN-*.md` com `Status: Proposed` e os índices `docs/adr/README.md`/`docs/specs/README.md`. Nunca altere artefato `Accepted` existente nem promoça para `Accepted` durante o planejamento.
- **Proibido:** qualquer outra edição, criação ou remoção de arquivos; executar comandos mutáveis (instalar dependências, rodar migrações, gerar código, commit/push); delegar implementação a subagentes.
- Um pedido de plano não é autorização para implementar.
- Se o humano pedir implementação sem plano aprovado, responda apenas com o plano (ou peça as informações faltantes) e diga que precisa de aprovação explícita para sair do planejamento.

## Kit e arquivos gerenciados

Mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json`, adapters de harness ou outros arquivos gerados/gerenciados pelo BOTA devem ser declaradas no plano como **impacto no kit**. `bota upgrade` e `bota add` podem sincronizar ou regenerar esses arquivos; não edite um arquivo gerenciado esperando que a alteração sobreviva sem atualizar a fonte.

## Reabertura do planejamento

Se durante a execução surgir mudança de escopo, decisão arquitetural nova ou necessidade de alterar o kit/arquivo gerenciado, pare, reabra o planejamento, atualize o plano e peça nova aprovação. Se a mudança for uma decisão arquitetural nova, registre a ADR com status `Proposed` (e índice atualizado) e só implemente depois que o humano aprovar e ela passar a `Accepted`.

Se o pedido humano conflitar com uma ADR/Spec `Accepted`, não divirja em silêncio: reabra o planejamento e proponha nova ADR `Proposed` que superseda a anterior (a antiga só vira `Superseded` quando a nova for aceita) ou revisão da Spec, com aprovação humana antes de qualquer implementação.
