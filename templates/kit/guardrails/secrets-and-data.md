# Guardrail: segredos e dados

- Nunca imprima conteúdo de `.env`, chaves, tokens ou credenciais.
- Não leia cofres de segredos sem autorização; quando autorizado, prefira metadados (nomes, tipos, tamanhos).
- Não registre segredos em logs, testes, snapshots ou mensagens de erro.
- Qualquer script que manipule credenciais deve redigir a saída antes de exibir.
