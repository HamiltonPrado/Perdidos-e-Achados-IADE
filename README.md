# Perdidos e Achados IADE

Aplicação web para gerir os objetos perdidos e achados do IADE.

1. Quem encontra um objeto regista-o no site e entrega-o na receção.
2. A receção confirma que recebeu o objeto e só então ele é publicado.
3. Quem o perdeu procura-o (ou regista o que perdeu e é avisado quando aparecer algo parecido), reclama-o e responde a uma pergunta de verificação.
4. A receção valida o pedido e o aluno levanta o objeto com um código.

O sistema corre em contentores Docker, com a base de dados replicada em 3 nós para continuar a funcionar quando um deles falha.

## Grupo 5

| Nome | Número |
|---|---|
| Isimar Quixito | 20242038 |
| Vivandro Kambanza | 20241805 |
| Francisco Baptista | 20240788 |

Docente: Rui Miguel Pascoal

## Tecnologias

| Parte | Tecnologia |
|---|---|
| Frontend | HTML, CSS e JavaScript (módulos ES, sem frameworks) |
| Backend | PHP 8 com uma API REST (`/api`), sessões e proteção CSRF |
| Base de dados | MariaDB 11.4 em cluster Galera (3 nós) |
| IA | Python com `sentence-transformers` (correspondências entre perdidos e achados) |
| Infraestrutura | Docker Compose, dois nginx (`nginx-front` para o site, `nginx-api` para a API), frontend e API em contentores separados (2 réplicas de cada), backups automáticos e autoheal |


### Com Docker

Precisa do Docker Desktop.

1. Criar o ficheiro de configuração e mudar as palavras-passe:
   ```bash
   cp .env.example .env
   ```
   São obrigatórias `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `GALERA_SST_PASSWORD` e `CODIGO_SEGREDO` (pelo menos 16 caracteres). Se faltar alguma, os contentores não arrancam. As variáveis `BACKUP_*` têm valores por omissão.
2. Arrancar:
   ```bash
   docker compose up -d --build
   ```
   Na primeira vez demora alguns minutos: o `galera1` cria o cluster e as tabelas a partir de `backend/database/perdidos_achados.sql`, e a imagem da IA descarrega o modelo.
3. Abrir <https://localhost:8443> (site em HTTPS, pelo `nginx-front`; <http://localhost:8080> redireciona para lá). A API também responde diretamente em <http://127.0.0.1:8081/api/> (`nginx-api`, só para testes neste computador).

   O certificado é gerado automaticamente na primeira vez (serviço `certificado`), assinado por uma CA local que só vale para `localhost` e `127.0.0.1`. Para o browser não mostrar o aviso «A ligação não é privada», corre uma vez por computador (macOS; pede a password):
   ```bash
   sh docker/certificado/confiar.sh
   ```
   e volta a abrir o browser. No Windows, os dois comandos estão no início desse ficheiro. Sem isto o site funciona na mesma: no aviso, escolhe «Avançar» / «Visitar este site». As chaves privadas ficam só no volume `certificados` e nunca vão para o GitHub; a da CA é apagada logo depois de assinar.

Ver o estado dos contentores: `docker compose ps`. Parar tudo: `docker compose down` (os dados ficam guardados nos volumes).


## Tolerância a faltas

O modelo de faltas é de **paragem com recuperação**: um componente pode parar, mas não envia dados errados.

| Falta | Reação automática |
|---|---|
| Cai 1 nó da BD | Os outros 2 têm maioria e continuam; a API passa a usar outro nó |
| Caem 2 nós | O árbitro (`controlo`) reativa o nó que resta em ~15 s |
| Param os 3 nós | Ao voltarem, o nó mais atualizado refunda o cluster |
| Cai uma réplica da `api` ou do `frontend` | O `nginx-api` ou o `nginx-front` usa a outra réplica; o site não para |
| `api`, `frontend`, `nginx-front` ou `nginx-api` doente | O `autoheal` reinicia o contentor |
| Contentor termina | Volta a arrancar sozinho (`restart`) |
| Dados corrompidos | Repor a última cópia de `./backups` |

Para demonstrar:

```bash
docker compose stop galera1      # o site continua a funcionar
docker compose start galera1     # o nó volta e sincroniza-se
```

Repor um backup (substitui os dados atuais):

```bash
sh docker/backup/repor.sh
```

Se os nós ficarem presos em «starting», há um script de recuperação manual: `sh docker/galera/recuperar-cluster.sh`.

## IA: correspondências

O contentor `ia` corre o [`ia/worker.py`](ia/worker.py):

1. Vai buscar trabalho à tabela `ia_jobs`, que a API preenche quando um objeto é publicado ou alterado.
2. Transforma o título e a descrição num vetor (*embedding*) com o modelo `paraphrase-multilingual-MiniLM-L12-v2` ([`ia/modelo.py`](ia/modelo.py)).
3. Compara o vetor com os objetos do tipo oposto (perdido ↔ achado).
4. Quando a semelhança é pelo menos **0,65**, guarda a correspondência, que aparece nas notificações do aluno.

## Segurança

- Palavras-passe guardadas só como hash e verificadas com `password_verify`.
- Sessão por cookie e proteção CSRF em todos os pedidos que alteram dados.
- Códigos de levantamento guardados como hash, com a chave `CODIGO_SEGREDO`.
- Limite de tentativas de login: 5 falhas em 15 minutos bloqueiam esse email.
- O `.env` e o `credenciais.php` não vão para o GitHub.

## Estrutura de pastas

| Pasta | Conteúdo |
|---|---|
| `frontend/` | Páginas do aluno (`aluno/`), da receção (`admin/`), CSS e JavaScript |
| `backend/` | API em PHP: rotas, controladores, modelos e configuração |
| `backend/database/` | Esquema da base de dados e migrações |
| `ia/` | Worker de IA em Python |
| `docker/` | Configuração de cada contentor (nginx-front, nginx-api, frontend, api, galera, backup, controlo) |
| `docs/` | Contrato da API, diagramas e mockups |
| `backups/` | Cópias automáticas da base de dados |

## API

O contrato completo (rotas, dados enviados, estados e erros) está em [`docs/api.md`](docs/api.md).
