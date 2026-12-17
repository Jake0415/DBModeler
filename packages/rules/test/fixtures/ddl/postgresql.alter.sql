-- NeoDB · ERP 시스템 / 주문관리 · v3 확정본 · 변경분(ALTER) — v2 확정본 대비
-- 공식 DDL · 기준 v3 확정본 · 결재 AP-2026-0012 · 스냅숏 sha256:9f2c41d0
-- 테이블 이름 변경 1건 — 겹치지 않는 순서
ALTER TABLE ERP.CUST_M RENAME TO CUSTOMER;
-- CUSTOMER 고객
ALTER TABLE ERP.CUSTOMER RENAME COLUMN CUST_NAME TO CUST_NM;
ALTER TABLE ERP.CUSTOMER ALTER COLUMN GRADE_CD TYPE CHAR(2);
ALTER TABLE ERP.CUSTOMER ALTER COLUMN GRADE_CD SET DEFAULT '01';
ALTER TABLE ERP.CUSTOMER ADD COLUMN EMAIL VARCHAR(200);
COMMENT ON COLUMN ERP.CUSTOMER.EMAIL IS '이메일';
-- 확인: CUSTOMER 고유 키(UK) 변경은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요
-- ORD 주문
-- 변경 없음 — v2 확정본과 같습니다
-- ORD_ITEM 주문항목
-- 재추가: 운영 데이터 확인 필요 (같은 물리명 ORD_ITEM을(를) 지우고 다시 만든 엔터티 — 기존 테이블에 맞춰 ALTER로 냅니다)
-- 재추가: 운영 데이터 확인 필요 (컬럼 CUST_ID을(를) 지우고 다시 추가함)
