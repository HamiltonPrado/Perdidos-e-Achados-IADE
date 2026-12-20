# 06 — Dados de investigação

| Pasta / ficheiro | Conteúdo |
|---|---|
| `ensaios_tolerancia_falhas_2026-12-20/` | Ensaios de tolerância a faltas (E1–E5) feitos a 20/12/2026: scripts e resultados em bruto |
| `avaliacao_ia/` | Avaliação do modelo de IA: dados de treino (`treino.csv`, 1456 exemplos), dados de teste (`teste.csv`) e comparação modelo original vs. afinado |
| `entrevistas/` | Vídeos das entrevistas da 1.ª fase (`ENT-01` a `ENT-03`, MP4 1080p; não estão no GitHub por excederem 100 MB) |
| `guiao-teste-utilizadores-ia.pdf` | Guião dos testes com utilizadores da IA (Milestone 3) |

## Ensaios de tolerância a faltas

Cada ensaio corre o sistema completo (`docker compose --profile ia up -d`) com três geradores de carga e provoca uma falha num instante fixo:

- **escritor** (`scripts/escritor.py`, dentro do contentor `ia`): uma escrita a cada 100 ms na tabela `teste_falhas.escritas`;
- **leitor da API** (`scripts/leitor.sh`): `GET https://localhost:8443/api/categories` a cada 100 ms;
- **leitor do site**: `GET https://localhost:8443/` a cada 100 ms.

Antes do primeiro ensaio, criar a base de dados de teste (no fim pode ser apagada com `DROP DATABASE teste_falhas`):

```sql
CREATE DATABASE teste_falhas;
CREATE TABLE teste_falhas.escritas (id INT AUTO_INCREMENT PRIMARY KEY, seq INT, no VARCHAR(20), criado TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3));
```

Exemplo (E3: queda do nó da base de dados em uso aos 5 s, regresso aos 25 s, 60 s no total):

```bash
06_Dados_Investigacao/ensaios_tolerancia_falhas_2026-12-20/scripts/ensaio.sh e3_galera1 60 "5:docker compose kill galera1" "25:docker compose start galera1"
```

### Ficheiros de resultados (`resultados/`)

| Ficheiro | Colunas (separadas por tab) |
|---|---|
| `*.escritas.tsv` | segundos desde o início · número da escrita · nó que a aceitou · tempo da escrita (ms) · erro (vazio se correu bem) |
| `*.pedidos.tsv` / `*.site.tsv` | segundos desde o início · código HTTP · réplica que respondeu (cabeçalho `X-Servido-Por`) |
| `*.eventos.tsv` | segundo em que cada comando de falha foi executado |
| `e3_galera1.sincronizacao.txt` | estado do galera1 a voltar ao cluster (Joining → Synced) |

Os resultados estão resumidos no capítulo 8 do relatório final (`01_Memoria_Descritiva/Relatorio_Final_Grupo5.pdf`).
