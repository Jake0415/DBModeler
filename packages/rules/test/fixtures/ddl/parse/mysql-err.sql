CREATE TABLE tb_ok (
  id INT PRIMARY KEY
);
CREATE TABLE tb_fk (
  id INT,
  CONSTRAINT fk_x FOREIGN KEY id REFERENCES tb_ok (id)
);
CREATE TABLE `tb_open (
  id INT
);
