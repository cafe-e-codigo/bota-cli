# AGENTS.md — {{PROJECT_NAME}}

{{DESCRIPTION}}

## Contexto

- Stack: {{STACK}}
- Project type: {{PROJECT_TYPE}}
- Estilização: {{STYLING}}
- Biblioteca de UI: {{UI_LIBRARY}}
- Banco: {{DATABASE}}
- Arquitetura: {{ARCHITECTURE}}
- Idioma dos nomes internos (código): {{INTERNAL_LANGUAGE}}
- Idioma do contrato externo (rotas, JSON, UI): {{EXTERNAL_LANGUAGE}}
- Sistema de referência/paridade: {{REFERENCE_SYSTEM}}
- Documento que manda em conflito de paridade: {{PARITY_DOCUMENT}}
- Manifesto do BOTA: `.bota/project.json`
- Kit canônico: `.bota/kit/`
- Roteamento de papéis: `.bota/kit/roles/ROUTING.md`

## Regras obrigatórias

### Planning mode

Antes de implementar qualquer mudança de código, configuração, contrato, documentação normativa, skill ou infraestrutura:

1. abra o modo de planejamento;
2. descreva o plano de forma proporcional ao risco;
3. aguarde aprovação explícita antes de editar arquivos, rodar comandos mutáveis ou delegar trabalho; a única exceção são rascunhos de ADR/Spec (`Status: Proposed`) e a atualização dos índices, descritos no plano, para revisão humana;
4. declare no plano mudanças em `.bota/kit/`, `AGENTS.md`, `.bota/project.json` ou arquivos gerenciados; `bota upgrade` e `bota add` podem regenerá-los.

### Decisões e especificações

Antes de planejar ou implementar, leia `docs/adr/README.md` e `docs/specs/README.md` **quando existirem** e trate ADRs e Specs com status `Accepted` que afetam a área como vinculantes.

1. Escolha o artefato proporcional ao risco: mudança pequena dispensa arquivo; decisão arquitetural, de contrato ou padrão durável exige ADR em `docs/adr/NNNN-slug.md` (MADR); feature multi-etapas ou mudança de contrato/interface exige Spec em `docs/specs/NNNN-slug.md` com requisitos `RF-*` e critérios de aceite `CA-*`.
2. Registre no plano os caminhos em `Spec:` e `ADRs:` (ou `nenhum`). Atualize sempre o índice (`docs/adr/README.md` ou `docs/specs/README.md`) ao criar ou alterar o status de um artefato; use `bota docs sync` para sincronizar índices e validar links/status/seções, e `bota report <slug> [--base <ref>]` para gerar rascunho de relatório/matriz com contagens conferidas por comando.
3. Ciclo de vida: ADR e Spec nascem como `Proposed` (podem ser criadas no planejamento); após aprovação humana passam a `Accepted`. Para mudar uma decisão, crie nova ADR `Proposed` que superseda a anterior; quando a nova for aceita, a antiga passa a `Superseded`. Spec revisada mantém histórico no Git ou por nova versão aprovada. ADR ou Spec aceita não pode ser ignorada nem alterada em silêncio; se o pedido humano conflitar, reabra o planejamento e proponha a emenda antes de implementar.
4. Se uma decisão arquitetural nova surgir durante a execução, pare e reabra o planejamento: registre a ADR `Proposed`, peça aprovação humana e só continue depois que ela for `Accepted`.
5. PRD e RFC são insumos opcionais; não substituem ADR nem Spec.

Detalhes em `.bota/kit/workflows/planning-mode.md`, `.bota/kit/guardrails/planning-mode.md` e `.bota/kit/skills/planning-mode/references/spec-template.md`.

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
2. execute `.bota/kit/scripts/finish-check.sh --quick` antes do commit (ou `--full` antes de push/PR) e só continue se sair com código 0; resultados ficam em cache por árvore Git em `.bota/tmp/verified-tree-<perfil>` e o hook pre-commit já usa `--quick`, enquanto o pre-push usa `--full`;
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

Antes de encerrar mudanças relevantes, solicite revisão com contexto limpo usando o agente `project-reviewer` (ou especialista equivalente quando houver) e corrija os achados antes de finalizar. A revisão é proporcional ao risco: mudanças de autenticação/autorização, privacidade, DDL/migrations, dinheiro, integrações e contratos exigem revisão completa; telas, relatórios, textos e refatorações locais aceitam checklist reduzido, com escalonamento em caso de dúvida (veja `.bota/kit/guardrails/independent-review.md`).

### Worktrees e ownership

Em trabalho paralelo com subagentes, use worktrees isolados quando disponíveis. Arquivos compartilhados (lockfile, `package.json`, configuração raiz, índices de ADR/Spec, `AGENTS.md`) têm um único dono por onda; não edite o mesmo arquivo compartilhado em paralelo.

### Acessibilidade web

Em mudanças de UI, verifique: foco preso e fechamento por Escape em diálogos; alvos de toque mínimos; `aria-invalid` e `aria-describedby` em campos com erro; contraste e navegação por teclado. `bota doctor` também emite avisos estáticos para diálogos sem Escape/foco, `aria-invalid` sem `aria-describedby`, campos com erro sem `aria-invalid` e alvos CSS de botão/link menores que 24px. Registre a evidência no relatório.

### Segredos e dados

- Nunca imprima conteúdo de `.env` ou credenciais.
- Leia cofres de segredos apenas com autorização e preferencialmente por metadados.

### Escopo

- Mantenha mudanças consistentes com a estrutura, o estilo e as convenções do projeto.
- Não altere arquivos gerados manualmente quando houver uma fonte canônica que deva ser regenerada.
