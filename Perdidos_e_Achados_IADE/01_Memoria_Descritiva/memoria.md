# Memória Descritiva — Perdidos & Achados IADE

## 1. Identificação

- **Nome do projeto:** Perdidos & Achados IADE
- **Ano letivo:** 2026/2027
- **Semestre:** 1.º semestre (5.º semestre da Licenciatura em Engenharia Informática)
- **Unidades curriculares:** Projeto de Desenvolvimento de Software; Sistemas Distribuídos; Engenharia de Software; Segurança Informática; Inteligência Artificial
- **Docentes:** Rui Miguel Simão Pascoal (Projeto de Desenvolvimento de Software); Pedro Miguel Gomes Silva Rosa (Sistemas Distribuídos); Rui Alexandre Moreira da Silva Roberto Ramos (Engenharia de Software); Pedro Ramos Santos Brandão (Segurança Informática); Samuel Simão Canada Gomes (Inteligência Artificial)

## 2. Resumo

O Perdidos & Achados IADE é uma plataforma web que liga quem perde um objeto no campus a quem o encontra. No IADE, os objetos encontrados acabam na receção, mas quem os perdeu raramente sabe que já foram entregues, e a receção não tem forma de cruzar cada objeto com quem o procura nem de confirmar com segurança quem é o verdadeiro dono.

Na plataforma, os alunos e professores registam objetos perdidos e achados, com descrição, categoria, local, data e fotografias. A receção confirma a entrada de cada achado no inventário, indica a prateleira onde fica guardado e define uma pergunta secreta sobre um pormenor que só o dono conhece. Quem reclama um objeto responde a essa pergunta; se a receção aprovar, o dono recebe um código de levantamento de uso único, válido 24 horas, que é verificado no balcão no momento da entrega.

O sistema foi pensado para continuar a funcionar quando algum componente falha. A versão final corre em 14 serviços Docker: uma entrada única em HTTPS, duas réplicas do site e duas da API atrás de balanceadores nginx, e um cluster MariaDB Galera de três nós com replicação síncrona. Um árbitro próprio reativa o cluster quando a maioria dos nós desaparece, o autoheal reinicia serviços que deixam de responder e há cópias de segurança automáticas de hora a hora. As operações relevantes ficam num registo de auditoria que não pode ser alterado nem apagado.

O projeto inclui também uma componente de inteligência artificial. Um modelo de linguagem (Sentence-BERT multilingue), afinado pelo grupo com 1456 exemplos, compara pelo significado a descrição de cada objeto perdido com os achados que estão na receção e sugere ao aluno os mais parecidos, com uma notificação quando aparece um novo candidato.

Para validar a tolerância a faltas, o grupo provocou falhas reais com o sistema sob carga contínua. A queda de uma réplica da API ou do site não provocou nenhum pedido falhado. A queda do nó da base de dados em uso pausou as escritas durante 6,2 segundos, a perda de dois nós foi resolvida pelo árbitro em 24,9 segundos e a paragem dos três nós recuperou sozinha em 10,8 segundos, sempre sem perder nenhuma escrita confirmada. A IA afinada passou de 22 para 61 achados certos em primeiro lugar, em 98 objetos que nunca tinha visto.

## 3. Contexto

### 3.1 Problema abordado
Os objetos encontrados no campus são entregues na receção e ficam numa prateleira. Quem perdeu algo não sabe se o objeto já lá está e tem de ir perguntar pessoalmente, e a receção não consegue cruzar os objetos guardados com as procuras nem confirmar com segurança que quem reclama é o dono.

### 3.2 Motivação
O problema surgiu quando um colega do grupo perdeu um objeto e não sabia onde procurar. Entrevistas a estudantes e uma conversa com a receção confirmaram que a situação é frequente. O tema respondia também ao desafio do semestre: um serviço que precisa de estar sempre disponível e de não perder dados, com espaço para segurança e inteligência artificial.

### 3.3 Objetivos
- Centralizar numa plataforma web o registo de objetos perdidos e achados, com pesquisa e filtros.
- Devolver cada objeto à pessoa certa, com pergunta secreta, aprovação da receção e código de levantamento de uso único.
- Construir um sistema distribuído e tolerante a faltas, que continue a funcionar quando um componente falha.
- Sugerir automaticamente achados parecidos a quem perdeu, com inteligência artificial.

## 4. Processo

### 4.1 Metodologia utilizada
O grupo seguiu uma metodologia ágil leve, em ciclos alinhados com as três entregas e com revisão no fim de cada ciclo. Na 1.ª fase fizemos entrevistas, personas, user stories, casos de uso, mockups e o modelo de faltas. Na 2.ª construímos o MVP: API em PHP, site em HTML/JavaScript e o cluster MariaDB Galera de três nós. Na 3.ª replicámos o site e a API, ativámos HTTPS e o registo de auditoria, afinámos a IA e ligámo-la ao percurso do aluno, e fizemos ensaios de falha com medições.

### 4.2 Ferramentas utilizadas
GitHub (código, infraestrutura, documentação e histórico); Docker Desktop (o mesmo ambiente em macOS e Windows); Visual Studio Code; Figma (mockups); DBeaver (consulta direta aos três nós); Mermaid (diagramas); painel de controlo próprio (mapa do cluster ao vivo, simulação de falhas e testes da API).

### 4.3 Tecnologias utilizadas
- **Frontend:** HTML5, CSS3 e JavaScript (módulos ES, Fetch API).
- **Backend:** PHP 8.4 com Apache e PDO, API REST em camadas (rotas, middleware, controllers, validators, models).
- **Base de dados:** MariaDB 11.4 em cluster Galera de 3 nós.
- **Infraestrutura:** Docker e Docker Compose (14 serviços), nginx 1.28 (HTTPS e balanceamento), autoheal, árbitro e painel em Python 3.12, scripts shell.
- **Segurança:** HTTPS (TLS 1.2/1.3), bcrypt, tokens CSRF, cookies `Secure`/`HttpOnly`/`SameSite`, HMAC-SHA256, limite de tentativas, auditoria imutável.
- **Inteligência artificial:** Python 3.13, sentence-transformers e PyTorch, modelo `paraphrase-multilingual-MiniLM-L12-v2` afinado.

### 4.4 Estrutura da equipa
Equipa de três estudantes do 3.º ano da Licenciatura em Engenharia Informática: Francisco Hamilton do Prado Baptista, Isimar Claúdio Agostinho Quixito e Vivandro Jorge Agostinho Kambanza. O trabalho foi repartido pelas tarefas de cada ciclo. O histórico do GitHub regista 224 commits até 20/12/2026 (136, 61 e 27, respetivamente); parte do trabalho de entrevistas, design, documentação e testes não gera commits.

## 5. Resultados

### 5.1 Descrição da solução desenvolvida
Uma aplicação web com dois perfis (aluno e receção), servida por uma arquitetura distribuída em Docker. O browser liga-se por HTTPS a uma entrada única (nginx), que reparte os pedidos por duas réplicas do site e, através de um segundo balanceador, por duas réplicas da API. A API grava num cluster Galera de três nós com replicação síncrona e muda sozinha de nó quando um falha. Um trabalhador de IA lê os pedidos de análise de uma fila na base de dados e grava as sugestões.

### 5.2 Funcionalidades principais
- Registo de objetos perdidos e achados, com até 3 fotografias.
- Pesquisa de achados por texto, categoria, local e data.
- Gestão do inventário pela receção (entrada, prateleira, pergunta secreta).
- Reclamação com pergunta secreta, aprovação e código de levantamento de uso único.
- Entrega no balcão com comprovativo de levantamento.
- Sugestões de achados parecidos pela IA e notificações.
- Registo de auditoria e painel de controlo do cluster com simulação de falhas.

### 5.3 Contributos relevantes
- Um circuito de devolução seguro, que evita entregar objetos à pessoa errada.
- Redundância em todas as camadas (site, API e base de dados), com recuperação automática, incluindo após a paragem dos três nós.
- Ensaios de falha reprodutíveis, com scripts e dados em bruto em `06_Dados_Investigacao`.
- Um modelo de IA afinado com dados próprios, com ganho medido em objetos novos.

## 6. Reflexão

### 6.1 Lições aprendidas
Replicar a base de dados não basta: o site e a API também precisam de réplicas e de um balanceador. Detetar falhas depressa demais expulsa nós saudáveis por um simples atraso. Um timeout não prova que a operação falhou, por isso as operações devem ser idempotentes. Treinar o modelo com dados do próprio problema melhorou muito os resultados.

### 6.2 Limitações
Todos os serviços correm num só computador: as réplicas protegem de falhas de contentores, mas não de uma falha da máquina. Os dois balanceadores nginx têm uma só instância. A IA compara apenas texto. Os dados e as cópias de segurança não estão cifrados em repouso, e não há autenticação de dois fatores nem autenticação institucional.

### 6.3 Trabalho futuro
Distribuir os nós por máquinas diferentes e guardar cópias cifradas fora do servidor; publicar o site com domínio e certificado públicos; juntar a semelhança das fotografias à IA; reforçar a segurança (cifra em repouso, CSP, 2FA, fecho das portas da base de dados); e correr os testes automaticamente a cada alteração.
