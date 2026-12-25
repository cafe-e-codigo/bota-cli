# Planning mode

Antes de implementar qualquer mudança de código, configuração, contrato, documentação normativa, skill, template ou infraestrutura:

1. Abra o modo de planejamento.
2. Inspecione o contexto relevante sem editar arquivos nem executar comandos mutáveis.
3. Apresente um plano proporcional ao risco, com escopo, arquivos afetados, agentes/skills selecionados (ver `specialist-routing.md`) e verificação.
4. Aguarde aprovação explícita antes de editar, criar, remover, rodar comandos mutáveis ou delegar.

Durante o planejamento, é permitido ler arquivos, pesquisar, executar comandos somente-leitura e fazer perguntas. Se o humano pedir implementação sem plano aprovado, responda apenas com o plano (ou peça as informações faltantes) e informe que precisa de aprovação explícita.

## Escala do plano

- Mudança clara e pequena: plano curto, de poucas linhas.
- Mudança relevante: use o template em `../skills/planning-mode/references/plan-template.md`, com escopo, riscos, critérios de aceite e como será testada.
- Mudança arquitetural ou ampla: alternativas, decisões, impacto em componentes compartilhados e trade-offs.
- Implementação multi-etapa: use a skill `writing-plans` e salve o plano em `docs/temp/plans/YYYY-MM-DD-<feature>.md`.

## Limites

- Planejar não autoriza implementar.
- Aprovar o plano libera apenas o escopo descrito.
- Se o escopo mudar materialmente durante a execução, se surgir decisão arquitetural nova ou se for necessário alterar o kit/arquivo gerenciado, reabra o planejamento para a mudança nova.
