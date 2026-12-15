USE shop;
SET NAMES utf8mb4;
DROP TABLE IF EXISTS tb_user;
CREATE TABLE tb_user (
  user_id VARCHAR(20) NOT NULL,
  user_nm VARCHAR(50)
) ENGINE=InnoDB;
INSERT INTO tb_user VALUES ('a', 'b;c');
ALTER TABLE tb_user ADD COLUMN email VARCHAR(100);
