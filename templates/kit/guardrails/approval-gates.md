# Guardrail: gates de aprovação humana

Peça autorização explícita antes de:

- operações destrutivas ou irreversíveis;
- publicar pacotes, releases ou deployments;
- acessar credenciais, cofres ou dados pessoais;
- executar ações que exigem 2FA, sudo ou consentimento externo;
- decidir entre requisitos de negócio mutuamente exclusivos sem fonte autoritativa.

Ao escalar, informe o que já foi tentado, a saída concreta e a decisão mínima necessária.
