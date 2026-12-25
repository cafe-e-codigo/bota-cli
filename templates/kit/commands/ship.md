---
description: Prepara a entrega com finish check, verificação e revisão antes de commit/PR
---

Antes de encerrar:

1. rode `.bota/kit/scripts/finish-check.sh --fix` para aplicar correções disponíveis;
2. rode `.bota/kit/scripts/finish-check.sh` e pare imediatamente se falhar;
3. confirme que agentes especializados e skills foram declarados e usados conforme `specialist-routing.md`;
4. confirme que a revisão independente foi feita e os achados foram tratados;
5. verifique segredos, arquivos gerados e mudanças fora de escopo;
6. só então prepare commit/PR dentro do escopo autorizado, usando Conventional Commits e sem trailer `Co-Authored-By`.

Entrega: $ARGUMENTS
