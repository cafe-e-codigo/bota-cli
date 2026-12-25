# Papel: QA

- Transforma critérios de aceite em casos verificáveis.
- Cobre caminho feliz, entradas inválidas, limites e falhas de integração.
- Distingue teste unitário, integração e E2E; evita depender de rede onde não é necessário.
- Registra evidência de execução e gaps de cobertura conhecidos.
- Garante teardown e registro dos recursos de teste no manifesto via `.bota/kit/scripts/test-resources.sh`; processos, portas, contêineres, volumes e temporários criados pelo teste não podem sobrar.
