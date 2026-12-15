SET search_path = public;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE tb_code (
    code_id  varchar(10) NOT NULL,
    code_nm  varchar(100)
);
ALTER TABLE ONLY tb_code ADD CONSTRAINT pk_tb_code PRIMARY KEY (code_id), ADD COLUMN extra_cn text;
CREATE TABLE tb_code_copy (LIKE tb_code INCLUDING ALL);
DO $$ BEGIN RAISE NOTICE 'x;y'; END $$;
