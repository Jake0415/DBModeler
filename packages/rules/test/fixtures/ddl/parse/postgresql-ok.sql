-- PostgreSQL 정상 표본 — 소문자 · 따옴표 식별자 · IF NOT EXISTS · 배열 · 여러 낱말 타입 · 달러 따옴표 함수
CREATE TABLE IF NOT EXISTS public.tb_board (
    board_id     bigserial PRIMARY KEY,
    title_nm     character varying(200) NOT NULL,
    content_cn   text,
    view_cnt     integer DEFAULT 0 NOT NULL,
    tags         varchar(30)[],
    score        double precision,
    amt          numeric(12, 2) CHECK (amt >= 0),
    reg_dt       timestamp with time zone DEFAULT now(),
    "Writer ID"  varchar(20)
);

CREATE TABLE public.tb_reply (
    reply_id   bigint GENERATED ALWAYS AS IDENTITY,
    board_id   bigint NOT NULL,
    reply_cn   text NOT NULL,
    CONSTRAINT pk_tb_reply PRIMARY KEY (reply_id),
    CONSTRAINT fk_reply_board FOREIGN KEY (board_id) REFERENCES public.tb_board ON DELETE CASCADE,
    CONSTRAINT uk_reply UNIQUE (board_id, reply_cn)
);

CREATE OR REPLACE FUNCTION fn_touch() RETURNS trigger AS $$
BEGIN
  NEW.reg_dt := now(); RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMENT ON TABLE public.tb_board IS '게시판';
COMMENT ON COLUMN public.tb_board.board_id IS '게시판ID';
COMMENT ON COLUMN tb_board."Writer ID" IS '작성자ID';
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ux_board_title ON public.tb_board USING btree (title_nm);
CREATE INDEX ix_reply_board ON tb_reply (board_id);
