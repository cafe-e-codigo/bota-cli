# Git e commits

- Commits atômicos, com um propósito claro.
- Commits sempre seguem Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `ci:`, `chore:` etc.).
- Commits nunca contêm trailer `Co-Authored-By`.
- Antes de commit, push ou PR, execute o finish check obrigatório em `.bota/kit/scripts/finish-check.sh`; se falhar, pare.
- Os hooks em `.bota/kit/hooks` são a trava local; não desative nem sobrescreva `core.hooksPath`.
- Não commite segredos, `.env`, artefatos de build ou dependências instaladas.
- Não reescreva histórico compartilhado sem autorização explícita.
