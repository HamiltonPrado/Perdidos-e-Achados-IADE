# Memória Descritiva — Perdidos & Achados IADE

## Resumo
O Perdidos & Achados IADE é uma plataforma web que liga quem perde um objeto no campus a quem o encontra. Os alunos registam perdidos e achados, a receção confirma a entrada dos objetos e define uma pergunta secreta, e o dono recupera o objeto com um código de levantamento de uso único. O sistema é distribuído e tolerante a faltas, e uma IA sugere achados parecidos a quem perdeu.

## Contexto
No IADE, os objetos encontrados acabam na receção, mas quem os perdeu raramente sabe que já foram entregues, e a equipa não consegue cruzar cada objeto com as procuras nem confirmar com segurança quem é o dono. O problema surgiu quando um colega do grupo perdeu um objeto e não sabia onde procurar. Entrevistas a estudantes e uma conversa com a receção confirmaram-no.

## Processo
Seguimos um processo ágil leve, em ciclos alinhados com as três entregas. Na 1.ª fase fizemos entrevistas, personas, user stories e mockups. Na 2.ª construímos o MVP: API em PHP, frontend em HTML/JavaScript e um cluster MariaDB Galera de três nós. Na 3.ª replicámos o frontend e a API atrás de balanceadores nginx, ativámos HTTPS e um registo de auditoria imutável, afinámos o modelo de IA com 1456 exemplos e ligámo-lo a todo o percurso do aluno. Por fim, provocámos falhas reais e medimos o comportamento do sistema. Usámos GitHub, Docker e um painel de controlo próprio para simular falhas.

## Resultados
A versão final corre em 14 serviços Docker. Em ensaios com carga contínua, a queda de uma réplica da API ou do frontend não provocou nenhum pedido falhado. A queda do nó da base de dados em uso pausou as escritas 6,2 s, a de dois nós foi resolvida pelo árbitro em 24,9 s e a paragem dos três recuperou sozinha em 10,8 s, sempre sem perder escritas confirmadas. Em objetos que o treino não viu, a IA afinada pôs o achado certo em 1.º lugar em 61 de 98 casos (eram 22) e reduziu as sugestões erradas de 728 para 155.

## Reflexão
Aprendemos que replicar a base de dados não basta: todas as camadas precisam de réplicas. Detetar falhas depressa demais expulsa nós saudáveis, e um timeout não prova que a operação falhou, por isso as operações têm de ser idempotentes. As principais limitações são correr tudo numa só máquina, a IA ler só texto e os dados não estarem cifrados em repouso. O trabalho futuro passa por distribuir os nós por várias máquinas, juntar as fotografias à IA e reforçar a segurança.
