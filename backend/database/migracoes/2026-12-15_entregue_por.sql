-- «Entregue por»: quem trouxe à receção um objeto publicado pela equipa (ex.: «aluno não identificado»).
-- Antes ia dentro das observações internas como «Entregue por: …»; passa a ter coluna própria,
-- para se poder mostrar, editar e pesquisar à parte. Move as notas antigas para a coluna nova.
-- Aplicar uma vez: docker compose exec -T galera1 bash -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" perdidos_achados' < backend/database/migracoes/2026-12-15_entregue_por.sql

ALTER TABLE `items`
  ADD COLUMN IF NOT EXISTS `entregue_por` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `observacoes_internas`;

UPDATE `items`
   SET `entregue_por` = LEFT(TRIM(SUBSTRING(`observacoes_internas`, LENGTH('Entregue por:') + 1)), 100),
       `observacoes_internas` = NULL
 WHERE `entregue_por` IS NULL
   AND `observacoes_internas` LIKE 'Entregue por:%'
   AND `observacoes_internas` NOT LIKE '%\n%';
