# Agentes especializados e skills

Fluxo obrigatório para tarefas de implementação, revisão, teste, segurança, arquitetura, UI/UX ou documentação:

1. Classifique a tarefa e leia `.bota/kit/roles/ROUTING.md`.
2. Verifique os agentes reais disponíveis no harness atual.
3. Selecione o agente principal e as skills relevantes em `.bota/kit/skills/`; carregue as skills antes de editar arquivos do domínio.
4. Registre no plano e no relatório final:
   - `Agentes:` agente(s) usado(s) ou `nenhum` com justificativa;
   - `Skills:` skill(s) carregada(s) ou `nenhum` com justificativa.
5. Quando o harness suportar subagentes, despache o agente especializado para o trabalho substantivo e para a revisão independente, com escopo, arquivos, critérios de aceite e formato de retorno.
6. Se o harness não tiver subagente nativo, assuma o papel com a skill correspondente e declare a limitação no relatório.
7. Valide o retorno do subagente com evidência antes de aceitar; não trate relato sem evidência como verificação.

## Adaptadores do projeto

- OpenCode: `.opencode/agents/<id>.md` com `mode: subagent`.
- Claude Code: `.claude/agents/<id>.md`.
- Antigravity: `.agents/agents/<id>.md` com `subagent: true` e `mainAgent: false`.
- Codex, CommandCode e DeepCode (fallback): use `AGENTS.md` e `.agents/skills/`; assuma o papel via skill e declare que não há subagente nativo verificado.
