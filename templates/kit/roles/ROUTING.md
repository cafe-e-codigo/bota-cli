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
| Documentação | `documenter` | docs, ADRs, guias e mudanças de API |

## Regras de roteamento

- Não invente agentes que não existem no harness atual.
- Prefira o papel mais específico para a tarefa.
- Delegação exige autorização da instrução humana e governance do harness.
- Skills de apoio ficam em `.bota/kit/skills/`; carregue apenas as relevantes para a tarefa.
