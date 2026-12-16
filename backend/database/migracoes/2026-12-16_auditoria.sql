-- Registo de auditoria: quem fez o quê, quando e de onde (login, logout, registos, reclamações,
-- códigos, entregas, edições e fotos). Só aceita novas linhas: os triggers recusam UPDATE e DELETE.
-- Sem chaves estrangeiras de propósito: o registo fica mesmo que o utilizador ou o artigo deixem de existir.
-- Aplicar uma vez: docker compose exec -T galera1 bash -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" perdidos_achados' < backend/database/migracoes/2026-12-16_auditoria.sql

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `auditoria` (
  `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT,
  `criado_em` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `user_id` int UNSIGNED DEFAULT NULL,
  `email` varchar(150) DEFAULT NULL,
  `acao` varchar(50) NOT NULL,
  `alvo_tipo` varchar(30) DEFAULT NULL,
  `alvo_id` int UNSIGNED DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `servidor` varchar(64) DEFAULT NULL,
  `detalhes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`detalhes`)),
  PRIMARY KEY (`id`),
  KEY `idx_auditoria_data` (`criado_em`),
  KEY `idx_auditoria_utilizador` (`user_id`, `criado_em`),
  KEY `idx_auditoria_acao` (`acao`, `criado_em`),
  KEY `idx_auditoria_alvo` (`alvo_tipo`, `alvo_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Só se acrescentam linhas: alterar ou apagar um registo é recusado pela própria base de dados.
CREATE TRIGGER IF NOT EXISTS `auditoria_sem_alteracoes` BEFORE UPDATE ON `auditoria` FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'O registo de auditoria não pode ser alterado.';

CREATE TRIGGER IF NOT EXISTS `auditoria_sem_apagar` BEFORE DELETE ON `auditoria` FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'O registo de auditoria não pode ser apagado.';
