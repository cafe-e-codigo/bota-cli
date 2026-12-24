---
name: "planning-mode"
description: "Exige planejamento e aprovação explícita antes de qualquer implementação no projeto."
---

# Planning mode

Use esta skill antes de qualquer implementação no projeto.

## Procedimento

1. Abra o planejamento e declare que ainda não vai editar.
2. Leia o contexto necessário: regras, arquivos, testes e restrições relevantes.
3. Descreva o plano de forma proporcional ao risco:
   - objetivo e problema;
   - escopo e fora de escopo;
   - impacto no kit ou em arquivos gerenciados;
   - arquivos/áreas afetadas;
   - decisões e trade-offs;
   - como será verificado.
4. Aguarde aprovação explícita do humano.
5. Só então implemente dentro do escopo aprovado.

Para planos de mudança de risco médio, use `references/plan-template.md`. Para planos de implementação multi-etapa, use a skill `writing-plans`.

## Durante o planejamento

- **Permitido:** ler arquivos, pesquisar, executar comandos somente-leitura, analisar alternativas e fazer perguntas.
- **Proibido:** editar, criar ou remover arquivos; executar comandos mutáveis (instalar dependências, rodar migrações, gerar código, commit/push); delegar implementação a subagentes.
- Um pedido de plano não é autorização para implementar.
- Se o humano pedir implementação sem plano aprovado, responda apenas com o plano (ou peça as informações faltantes) e diga que precisa de aprovação explícita para sair do planejamento.

## Kit e arquivos gerenciados

Mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json`, adapters de harness ou outros arquivos gerados/gerenciados pelo BOTA devem ser declaradas no plano como **impacto no kit**. `bota upgrade` e `bota add` podem sincronizar ou regenerar esses arquivos; não edite um arquivo gerenciado esperando que a alteração sobreviva sem atualizar a fonte.

## Reabertura do planejamento

Se durante a execução surgir mudança de escopo, decisão arquitetural nova ou necessidade de alterar o kit/arquivo gerenciado, pare, reabra o planejamento, atualize o plano e peça nova aprovação.
