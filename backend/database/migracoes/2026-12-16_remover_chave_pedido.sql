-- Remove as colunas chave_pedido e pedido_hash de `items` (e o índice uq_items_pedido).
-- Eram de um mecanismo antigo para não criar o mesmo registo duas vezes, que já foi retirado:
-- nenhum código as lê nem escreve. A chave estrangeira de user_id continua coberta por idx_items_user.
-- Aplicar uma vez: docker compose exec -T galera1 bash -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" perdidos_achados' < backend/database/migracoes/2026-12-16_remover_chave_pedido.sql
-- (MAMP: colar no separador SQL do phpMyAdmin.)

SET NAMES utf8mb4;

ALTER TABLE `items`
  DROP INDEX IF EXISTS `uq_items_pedido`,
  DROP COLUMN IF EXISTS `chave_pedido`,
  DROP COLUMN IF EXISTS `pedido_hash`;
