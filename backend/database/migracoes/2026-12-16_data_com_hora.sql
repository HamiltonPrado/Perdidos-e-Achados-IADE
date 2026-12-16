-- O formulário pede dia e hora («Quando?»), mas a coluna só guardava o dia e o site mostrava sempre 00:00.
-- Passa a DATETIME; os registos antigos ficam com a hora 00:00.
-- Aplicar uma vez: docker compose exec -T galera1 bash -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" perdidos_achados' < backend/database/migracoes/2026-12-16_data_com_hora.sql

ALTER TABLE `items` MODIFY `data_ocorrencia` datetime NOT NULL;
