# Testes

- Teste comportamento observável, não detalhes de implementação.
- Cubra caminho feliz, entradas inválidas, limites e falhas de integração.
- Use fakes/dublês nas fronteiras de rede e processo quando o objetivo for testar lógica.
- Mantenha testes determinísticos: sem relógio/aleatoriedade/ambiente implícitos.
- Um framework só é considerado integrado quando o smoke check do projeto passa.
