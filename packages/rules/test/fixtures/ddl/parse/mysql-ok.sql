# MySQL 정상 표본 — 역따옴표 · COMMENT 절 · 인라인 KEY · AUTO_INCREMENT · 테이블 옵션 · DELIMITER 블록
CREATE TABLE IF NOT EXISTS `shop`.`tb_product` (
  `prod_id` INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '상품ID',
  `prod_nm` VARCHAR(200) NOT NULL COMMENT '상품명',
  `price_amt` DECIMAL(12,2) NOT NULL DEFAULT 0.00 COMMENT '가격',
  `status_cd` ENUM('ON','OFF') DEFAULT 'ON' COMMENT '상태코드',
  `memo_cn` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT 'it\'s;memo',
  `upd_dt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`prod_id`),
  UNIQUE KEY `uk_prod_nm` (`prod_nm`),
  KEY `ix_status` (`status_cd`, `upd_dt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='상품';

CREATE TABLE tb_order_item (
  order_no BIGINT NOT NULL COMMENT '주문번호',
  prod_id INT UNSIGNED NOT NULL COMMENT '상품ID',
  qty INT NOT NULL DEFAULT 1,
  PRIMARY KEY (order_no, prod_id),
  INDEX ix_prod (prod_id),
  CONSTRAINT fk_item_prod FOREIGN KEY (prod_id) REFERENCES tb_product (prod_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT '주문상품';

DELIMITER //
CREATE PROCEDURE sp_touch()
BEGIN
  UPDATE tb_product SET upd_dt = NOW();
  SELECT 1;
END //
DELIMITER ;

CREATE INDEX ix_item_qty ON tb_order_item (qty);
