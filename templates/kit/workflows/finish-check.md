# Finish check obrigatório

Trava obrigatória antes de commit, push ou abertura de PR:

1. **Corrigir**: execute `.bota/kit/scripts/finish-check.sh --fix` para aplicar correções disponíveis (doctor, format/lint fix e checks da stack quando existirem).
2. **Validar**: execute `.bota/kit/scripts/finish-check.sh`.
3. **Bloquear**: se qualquer etapa falhar, pare. Não faça commit, push nem abra PR até corrigir e passar novamente.
4. **Revisar**: confira o diff e reexecute o finish check se houver nova alteração.
5. **Registrar**: informe no relatório o comando executado, o código de saída e o resultado.

O finish check executa, quando aplicáveis:
- `bota doctor` no projeto;
- scripts de `package.json` (`format:check`, `lint`, `typecheck`, `test`, `build`), inclusive por app em monorepos;
- Go (`gofmt`, `go vet`, `go test`, `go build`);
- Rust (`cargo fmt --check`, `cargo clippy`, `cargo test`, `cargo build`);
- Python (`ruff`, `manage.py check`/import FastAPI, `pytest`);
- PHP (`composer validate`, `artisan test`, `phpunit`);
- `.bota/finish-check.local.sh`, se existir, para checks do projeto;
- limpeza dos recursos de teste registrados em `.bota/tmp/test-resources.tsv` via `.bota/kit/scripts/test-resources.sh cleanup`, executada ao final mesmo quando alguma etapa falha, apenas avisando sem bloquear o resultado original.

## Commits

- Sempre Conventional Commits: `tipo(escopo): resumo` (tipos como `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, `style`, `revert`).
- Nunca incluir trailer `Co-Authored-By`.
- O hook `commit-msg` valida a mensagem e bloqueia commits fora do padrão.

## Trava local

- `.bota/kit/hooks/pre-commit`: executa o finish check antes de cada commit.
- `.bota/kit/hooks/commit-msg`: valida Conventional Commits e proíbe `Co-Authored-By`.
- `.bota/kit/hooks/pre-push`: executa o finish check antes de push (inclusive para abrir PR).
- `core.hooksPath` deve apontar para `.bota/kit/hooks`; `bota new` e `bota upgrade` configuram isso.
- Não use `--no-verify` para contornar a trava.
