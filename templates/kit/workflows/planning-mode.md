# Planning mode

Antes de implementar qualquer mudança de código, configuração, contrato, documentação normativa, skill, template ou infraestrutura:

1. Abra o modo de planejamento.
2. Inspecione o contexto relevante sem editar arquivos nem executar comandos mutáveis.
3. Leia `docs/adr/README.md` e `docs/specs/README.md` quando existirem; ADRs e Specs `Accepted` aplicáveis são vinculantes e devem ser citadas no plano (`ADRs:` e `Spec:`).
4. Escolha o artefato proporcional ao risco:
   - pequeno e reversível → plano curto na conversa;
   - decisão arquitetural/contrato/padrão durável → ADR MADR em `docs/adr/NNNN-slug.md`, com `Status: Proposed`;
   - feature multi-etapas ou mudança de contrato/interface → Spec em `docs/specs/NNNN-slug.md`, com `Status: Proposed` (template em `../skills/planning-mode/references/spec-template.md`);
   - PRD/RFC são insumos opcionais.
5. Apresente um plano proporcional ao risco, com escopo, artefatos, arquivos afetados, agentes/skills selecionados (ver `specialist-routing.md`) e verificação.
6. Aguarde aprovação explícita antes de editar, criar, remover, rodar comandos mutáveis ou delegar. Exceção: ADR/Spec `Proposed` e a atualização dos índices podem ser criados/atualizados durante o planejamento para revisão; nunca promova para `Accepted` antes da aprovação.
7. Após a aprovação, promova ADR/Spec `Proposed` para `Accepted`, marque a ADR substituída como `Superseded`, atualize os índices e só então implemente.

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
- Decisão arquitetural nova durante a execução exige ADR `Proposed` aprovada e promovida a `Accepted` antes de implementar; nunca altere uma ADR `Accepted` — crie uma nova que a superseda.
- Conflito entre pedido humano e ADR/Spec `Accepted` reabre o planejamento e exige emenda/supersessão aprovada, nunca divergência silenciosa.
