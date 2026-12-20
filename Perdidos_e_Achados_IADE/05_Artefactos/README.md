# 05 — Artefactos

| Pasta | Conteúdo |
|---|---|
| Repositório Git | https://github.com/HamiltonPrado/Perdidos-e-Achados-IADE (código, scripts de arranque, infraestrutura Docker e histórico completo) |
| `Slides/` | Apresentações das fases (a da 3.ª entrega em PDF e PPTX) |
| `Mockups/` | 24 ecrãs do design (Figma) |
| `Poster/` | Poster do projeto |
| `Base_de_Dados/` | Cópia completa da base de dados a 20/12/2026 (`mariadb-dump`, estrutura, triggers e dados; sem as sessões) |
| `Imagens_fases_anteriores/` | Imagens das entregas anteriores, com menos de 3000 px |

Para restaurar a base de dados num cluster a correr:

```bash
docker compose exec -T galera1 sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" perdidos_achados' < Perdidos_e_Achados_IADE/05_Artefactos/Base_de_Dados/perdidos_achados_2026-12-20.sql
```
