---
description: Solicita revisão independente com contexto limpo
---

Faça uma revisão independente seguindo `.bota/kit/guardrails/independent-review.md`, `.bota/kit/guardrails/specialist-routing.md` e `.bota/kit/roles/ROUTING.md`.
Use o subagente `project-reviewer` com contexto limpo quando o harness suportar subagentes; se não suportar, assuma o papel via skill e declare a limitação. Declare `Agentes:` e `Skills:` no resultado.
Priorize correção, regressões, segurança e critérios de aceite. Receba a Spec aplicável (`docs/specs/`) e as ADRs `Accepted` relacionadas (`docs/adr/`); verifique se cada `CA-*` tem teste/evidência e se não há desvio arquitetural sem ADR (desvio é bloqueio). Cada achado deve apontar arquivo/linha, impacto e evidência.

Alvo: $ARGUMENTS
