# Guardrail: planning mode

- Nenhuma implementação começa sem plano aprovado.
- Durante o planejamento: não editar, criar ou remover arquivos; não executar comandos mutáveis; não delegar.
- O plano deve dizer o que muda, onde muda e como será verificado.
- Um pedido de plano não é autorização para implementar.
- Mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json` ou adapters/arquivos gerenciados devem ser declaradas como impacto no kit; não edite um arquivo gerenciado esperando que sobreviva a `bota upgrade`/`bota add`.
- Veja `.bota/kit/workflows/planning-mode.md` e a skill `planning-mode`.
