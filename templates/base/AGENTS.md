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

### Verificação antes de concluir

- Execute testes, lint, typecheck ou build aplicáveis.
- Cite o comando executado, o código de saída e o resultado relevante.
- Não declare sucesso sem evidência fresca.

### Revisão independente

Antes de encerrar mudanças relevantes, solicite revisão com contexto limpo e corrija os achados antes de finalizar.

### Segredos e dados

- Nunca imprima conteúdo de `.env` ou credenciais.
- Leia cofres de segredos apenas com autorização e preferencialmente por metadados.

### Escopo

- Mantenha mudanças consistentes com a estrutura, o estilo e as convenções do projeto.
- Não altere arquivos gerados manualmente quando houver uma fonte canônica que deva ser regenerada.
