# Testes

- Teste comportamento observável, não detalhes de implementação.
- Cubra caminho feliz, entradas inválidas, limites e falhas de integração.
- Use fakes/dublês nas fronteiras de rede e processo quando o objetivo for testar lógica.
- Mantenha testes determinísticos: sem relógio/aleatoriedade/ambiente implícitos.
- Registre todo recurso criado pelo teste (processo, porta, contêiner, volume, rede, arquivo ou diretório temporário) via `.bota/kit/scripts/test-resources.sh` e encerre/remova no teardown mesmo em falha; o finish-check limpa pendências registradas no manifesto e avisa.
- Um framework só é considerado integrado quando o smoke check do projeto passa.
