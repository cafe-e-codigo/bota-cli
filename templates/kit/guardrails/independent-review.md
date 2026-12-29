# Guardrail: revisão independente proporcional ao risco

- Revisões usam contexto limpo, sem herdar as suposições de quem implementou.
- Quando disponível, despache o subagente `project-reviewer` (ou especialista equivalente) em vez de revisar inline.
- O revisor recebe escopo, diff/arquivos, critérios de aceite, a Spec aplicável e as ADRs `Accepted` relacionadas.
- O revisor verifica se cada critério de aceite (`CA-*`) tem teste/evidência correspondente e se não há mudança arquitetural fora de ADR; divergência sem ADR é bloqueio.
- Achados precisam de evidência; alegações sem evidência não podem virar bloqueio automático.
- Quem implementou corrige os achados e revalida antes de encerrar.
- Se o harness não conseguir isolar um revisor somente leitura, declare isso como risco não mitigado.

## Classificação de risco

Revisão completa (obrigatória) quando o diff tocar autenticação, autorização, sessão/token, privacidade/dados pessoais, DDL/migrations, dinheiro/pagamentos, integrações externas, webhooks, upload/download, criptografia ou mudança de contrato público (API, eventos, schema compartilhado).

Revisão reduzida (checklist objetivo) é aceitável para telas, relatórios, textos, estilos e refatorações locais sem mudança de contrato ou de persistência. A revisão reduzida cobre:
- [ ] critérios de aceite têm teste ou evidência;
- [ ] sem segredo, dado pessoal ou credencial em log/fixture;
- [ ] entradas invalidadas tratadas e erros não engolidos;
- [ ] acessibilidade web, quando aplicável: foco/Escape em diálogos, alvos mínimos e `aria-invalid`/`aria-describedby` em campos com erro;
- [ ] testes, lint e typecheck aplicáveis passaram.

## Escalonamento

Se a revisão reduzida encontrar qualquer indício de authn/authz, dado sensível, migration/destruição de dados, dinheiro, integração externa ou mudança de contrato, interrompa e escale para revisão completa com `security-architect`/`project-reviewer`. Na dúvida, use revisão completa.
