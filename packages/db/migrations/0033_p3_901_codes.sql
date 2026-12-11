-- T-P3-901 코드 자체 규격(MD-30) — 도메인을 고르지 않은 코드의 타입 · 길이. 지우는 변경 없음 — 열 둘(null) · 제약 하나를 더한다. 지금 코드는 모두 비어 있어 제약에 걸리지 않는다.
-- 되돌리기: 제약 codes_own_ck DROP → 열 own_type · own_length DROP. 신청으로 정한 자체 규격은 잃고 코드 · 코드값은 남는다.
ALTER TABLE "dict"."codes" ADD COLUMN "own_type" text;--> statement-breakpoint
ALTER TABLE "dict"."codes" ADD COLUMN "own_length" integer;--> statement-breakpoint
ALTER TABLE "dict"."codes" ADD CONSTRAINT "codes_own_ck" CHECK (("dict"."codes"."own_type" is null) = ("dict"."codes"."own_length" is null) and ("dict"."codes"."own_type" is null or ("dict"."codes"."own_type" in ('CHAR', 'VARCHAR', 'NUMERIC') and "dict"."codes"."own_length" between 1 and 4000 and "dict"."codes"."domain_id" is null)));