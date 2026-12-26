# Guardrail: revisão independente

- Mudanças relevantes pedem revisão com contexto limpo, sem herdar as suposições de quem implementou.
- Quando disponível, despache o subagente `project-reviewer` (ou especialista equivalente) para a revisão independente em vez de revisar inline.
- O revisor recebe escopo, diff/arquivos, critérios de aceite, a Spec aplicável e as ADRs `Accepted` relacionadas.
- O revisor verifica se cada critério de aceite (`CA-*`) tem teste/evidência correspondente e se não há mudança arquitetural fora de ADR; divergência sem ADR é bloqueio.
- Achados precisam de evidência; alegações sem evidência não podem virar bloqueio automático.
- Quem implementou corrige os achados e revalida antes de encerrar.
- Se o harness não conseguir isolar um revisor somente leitura, declare isso como risco não mitigado.
