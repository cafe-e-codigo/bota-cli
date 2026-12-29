# Guardrail: finish check antes de commit/PR

- Commit exige finish check `--quick` com código de saída 0; push e abertura de PR exigem `--full`.
- Rode `.bota/kit/scripts/finish-check.sh --fix` para aplicar correções disponíveis e depois o perfil adequado: `--quick` no commit e `--full` no push/PR; o cache por árvore Git evita repetir a mesma verificação.
- O check cobre `bota doctor`, lint/formatação, typecheck, testes, checks da stack e `.bota/finish-check.local.sh`; o perfil `--full` inclui também build.
- O check também limpa os recursos de teste registrados no manifesto `.bota/tmp/test-resources.tsv` (via `.bota/kit/scripts/test-resources.sh cleanup`), inclusive após falha, e apenas avisa sobre pendências para não bloquear o resultado original.
- Se qualquer etapa falhar, pare imediatamente: não faça commit, não faça push e não abra PR.
- Commit segue Conventional Commits (`tipo(escopo): resumo`).
- Commit nunca pode conter trailer `Co-Authored-By`.
- Os hooks `.bota/kit/hooks/pre-commit`, `commit-msg` e `pre-push` são a trava local; não desative, não ignore com `--no-verify` e não sobrescreva `core.hooksPath`.
- Veja `.bota/kit/workflows/finish-check.md`.
