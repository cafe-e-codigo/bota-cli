# Roteamento de papéis do BOTA

Use este mapa para escolher o papel/agente adequado. O agente só executa dentro do escopo aprovado.

| Papel | Agente principal | Quando usar |
|---|---|---|
| Tech lead | `software-architect` | decisões de arquitetura, fronteiras, padrões e trade-offs |
| Implementer (API) | `backend-developer` | APIs, serviços, integrações e persistência |
| Implementer (Web) | `frontend-developer` | componentes, estado, acessibilidade e performance de UI |
| Implementer (full-stack) | `fullstack-developer` | fatias verticais que atravessam UI e API |
| Designer de interface | `ui-designer` | hierarquia visual, tokens, componentes e acabamento |
| Designer de experiência | `ux-designer` | fluxos, usabilidade, pesquisa e arquitetura de informação |
| Revisor | `project-reviewer` | revisão independente de mudanças e código |
| QA | `qa-testing-specialist` | estratégia de testes, casos de borda e validação de aceite |
| Segurança | `security-architect` | threat model, controles e revisão de segurança |
| DevOps | `devops-engineer` | CI/CD, containers, infraestrutura, observabilidade e entrega segura |
| Banco de dados | `dba-specialist` | schema, migrations, índices, planos de consulta e backup/restore |
| Documentação | `documenter` | docs, ADRs, guias e mudanças de API |

## Regras de roteamento

- O roteamento é obrigatório antes de executar tarefas de implementação, revisão, teste, segurança, arquitetura, UI/UX ou documentação.
- Registre no plano e no relatório final `Agentes:` e `Skills:`; se nenhum se aplicar, escreva `nenhum` e justifique.
- Prefira o papel mais específico para a tarefa e carregue a skill de domínio antes de editar arquivos daquele domínio.
- Quando o harness suportar subagentes, use o agente especializado em contexto limpo em vez de executar o papel inline.
- Se o harness não tiver subagente nativo, assuma o papel com a skill correspondente e declare a limitação.
- Não invente agentes que não existem no harness atual.
- Delegação exige autorização da instrução humana e governance do harness.
- Skills de apoio ficam em `.bota/kit/skills/`; carregue apenas as relevantes para a tarefa.
- Siga `.bota/kit/workflows/specialist-routing.md` e `.bota/kit/guardrails/specialist-routing.md`.
