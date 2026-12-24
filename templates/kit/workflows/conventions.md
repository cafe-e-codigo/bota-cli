# Convenções de processo do BOTA

- Artefatos temporários de planejamento ficam em `docs/temp/` (por exemplo, `docs/temp/plans/YYYY-MM-DD-<feature>.md`).
- Decisões arquiteturais duráveis ficam em `docs/adr/`.
- A fonte canônica do kit no projeto é `.bota/kit/`.
- A autoridade e o roteamento de papéis estão em `.bota/kit/roles/ROUTING.md`.
- Guardrails ficam em `.bota/kit/guardrails/`; guidelines em `.bota/kit/guidelines/`.
- Skills ficam em `.bota/kit/skills/<id>/SKILL.md`; agentes em `.bota/kit/agents/<id>.md`.
- O manifesto do projeto fica em `.bota/project.json`.

## Planejamento

Mudanças de implementação seguem `.bota/kit/workflows/planning-mode.md` e a skill `planning-mode`.
Planos podem ser curtos quando o risco é baixo, mas não podem começar edições antes da aprovação.

## Verificação

Antes de declarar uma tarefa concluída, execute os checks aplicáveis e registre comando, código de saída e resultado relevante.

## Revisão

Mudanças relevantes pedem revisão independente com contexto limpo; achados devem ser corrigidos antes de encerrar.
