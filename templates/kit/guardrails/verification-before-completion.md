# Guardrail: verificação antes de concluir

- Não declare sucesso sem evidência fresca desta sessão.
- Execute os checks aplicáveis: testes, typecheck, lint, build e smoke do framework.
- Registre comando, código de saída e resultado relevante.
- Se um check não puder rodar, diga isso explicitamente e explique o risco.
- Se um check falhar, investigue e corrija antes de encerrar.
