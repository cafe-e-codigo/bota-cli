# AGENTS.md — {{PROJECT_NAME}}

{{DESCRIPTION}}

## Contexto

- Stack: {{STACK}}
- Project type: {{PROJECT_TYPE}}
- Estilização: {{STYLING}}
- Biblioteca de UI: {{UI_LIBRARY}}
- Banco: {{DATABASE}}
- Arquitetura: {{ARCHITECTURE}}
- Manifesto do BOTA: `.bota/project.json`
- Kit canônico: `.bota/kit/`
- Roteamento de papéis: `.bota/kit/roles/ROUTING.md`

## Regras obrigatórias

### Planning mode

Antes de implementar qualquer mudança de código, configuração, contrato, documentação normativa, skill ou infraestrutura:

1. abra o modo de planejamento;
2. descreva o plano de forma proporcional ao risco;
3. aguarde aprovação explícita antes de editar arquivos, rodar comandos mutáveis ou delegar trabalho;
4. declare no plano mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json` ou arquivos gerenciados; `bota upgrade` e `bota add` podem regenerá-los.

### Agentes especializados e skills

Toda tarefa de implementação, revisão, teste, segurança, arquitetura, UI/UX ou documentação deve usar o fluxo especializado:

1. leia `.bota/kit/roles/ROUTING.md` e verifique os agentes disponíveis no harness;
2. selecione o agente especializado principal e as skills relevantes em `.bota/kit/skills/`;
3. registre no plano e no relatório final `Agentes:` e `Skills:` (ou `nenhum`, com justificativa curta);
4. quando o harness tiver subagentes, despache o agente especializado para o trabalho substantivo e para a revisão independente; não substitua o papel especializado por execução inline;
5. se o harness não tiver subagente nativo, carregue a skill correspondente e assuma o papel explicitamente, registrando a limitação;
6. carregue a skill de domínio antes de editar arquivos daquele domínio; não improvise um procedimento que já existe no kit.

Detalhes em `.bota/kit/workflows/specialist-routing.md` e `.bota/kit/guardrails/specialist-routing.md`.

### Commit e PR (finish check obrigatório)

Antes de qualquer commit ou push/abertura de PR:

1. execute `.bota/kit/scripts/finish-check.sh --fix` para aplicar correções disponíveis;
2. execute `.bota/kit/scripts/finish-check.sh` e só continue se sair com código 0;
3. se qualquer etapa (doctor, lint, typecheck, testes, build, checks da stack) falhar, pare e não faça commit, push nem abra PR;
4. revise os arquivos alterados e reexecute o finish check se algo mudou;
5. commits seguem Conventional Commits (`tipo(escopo): resumo`) e nunca incluem trailer `Co-Authored-By`;
6. os hooks de `.bota/kit/hooks` (`pre-commit`, `commit-msg`, `pre-push`) são a trava local; não desative nem sobrescreva `core.hooksPath`.

Detalhes em `.bota/kit/workflows/finish-check.md` e `.bota/kit/guardrails/finish-check.md`.

### Verificação antes de concluir

- Execute testes, lint, typecheck ou build aplicáveis.
- Cite o comando executado, o código de saída e o resultado relevante.
- Não declare sucesso sem evidência fresca.

### Revisão independente

Antes de encerrar mudanças relevantes, solicite revisão com contexto limpo usando o agente `project-reviewer` (ou especialista equivalente quando houver) e corrija os achados antes de finalizar.

### Segredos e dados

- Nunca imprima conteúdo de `.env` ou credenciais.
- Leia cofres de segredos apenas com autorização e preferencialmente por metadados.

### Escopo

- Mantenha mudanças consistentes com a estrutura, o estilo e as convenções do projeto.
- Não altere arquivos gerados manualmente quando houver uma fonte canônica que deva ser regenerada.
