# Guardrail: planning mode

- Nenhuma implementação começa sem plano aprovado.
- Durante o planejamento: não editar, criar ou remover arquivos; não executar comandos mutáveis; não delegar. Exceção restrita: criar/atualizar ADR/Spec com `Status: Proposed` em `docs/adr/NNNN-*.md`/`docs/specs/NNNN-*.md` e os índices correspondentes, para revisão humana; nunca promover para `Accepted` no planejamento.
- O plano deve dizer o que muda, onde muda, quais ADRs/Specs `Accepted` são vinculantes (ou por que nenhuma se aplica) e como será verificado.
- Um pedido de plano não é autorização para implementar; após a aprovação, promova os artefatos `Proposed` para `Accepted` (e a ADR substituída para `Superseded`), atualize os índices e implemente.
- Antes de planejar, leia `docs/adr/README.md` e `docs/specs/README.md` quando existirem; decisões e especificações aceitas não podem ser ignoradas nem alteradas silenciosamente; mantenha os índices atualizados.
- Decisão arquitetural nova durante a execução pausa e reabre o planejamento; exige ADR `Proposed` aprovada (e promovida a `Accepted`) antes de implementar.
- Conflito com ADR/Spec `Accepted` exige reabrir o planejamento e propor emenda/supersessão com aprovação humana.
- Mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json` ou adapters/arquivos gerenciados devem ser declaradas como impacto no kit; não edite um arquivo gerenciado esperando que sobreviva a `bota upgrade`/`bota add`.
- Veja `.bota/kit/workflows/planning-mode.md` e a skill `planning-mode`.
