-- T-P2-602a2 결재 문서 신청 시점 기록(F-455 — 603 계약 공백) — appr.documents.submit_meta(@neodb/domain ApprovalModelSubmitMeta).
-- 데이터를 지우는 변경 없음 — 칸 · 제약 · 트리거 추가만. 기존 문서는 모두 null(모델 문서 = ‘신청 시점 기록 없음’, BH-approvals-086 문구).
-- 기록은 **표시용**(신청 시점 검사 block · warn · rulesVer · 준수율 · 미준수 · 예외 목록 · 연결 용어 신청 · vN-1 대비 변경 수) — 승인 판정(§13.3)은 제출 사본 재검사.
-- ① 칸 · 제약(drizzle 생성분): 사전 문서는 null만, 모델 문서는 null(이전 문서) 또는 JSON 객체. 새 모델 문서에 반드시 쓰는 것은 602(확정 신청) 서비스 규칙 —
--    DB가 not null을 강제하지 않는 이유: 0012 이전 문서 · 시험 고정 자료가 기록 없이 들어 있고, 지우지 않는다.
-- ② 불변 트리거: 넣은 뒤 바꾸기 · 지우기 · 나중에 채우기를 막는다(소유 계정 포함 — 같은 값 다시 쓰기는 허용). 0009 documents_snapshot_legacy_guard와 같은 방식.
-- 앱 계정 권한은 0005의 표 단위 SELECT · INSERT · UPDATE가 새 칸도 덮는다.
ALTER TABLE "appr"."documents" ADD COLUMN "submit_meta" jsonb;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_submit_meta_ck" CHECK ("appr"."documents"."submit_meta" is null or ("appr"."documents"."type" = 'model' and jsonb_typeof("appr"."documents"."submit_meta") = 'object'));
--> statement-breakpoint
CREATE FUNCTION appr.documents_submit_meta_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.submit_meta IS DISTINCT FROM OLD.submit_meta THEN
    RAISE EXCEPTION '신청 시점 기록은 바꿀 수 없습니다(문서 %) — 신청 때 한 번만 씁니다', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER documents_submit_meta_guard BEFORE UPDATE OF submit_meta ON appr.documents FOR EACH ROW EXECUTE FUNCTION appr.documents_submit_meta_guard();--> statement-breakpoint
REVOKE ALL ON FUNCTION appr.documents_submit_meta_guard() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
COMMENT ON COLUMN "appr"."documents"."submit_meta" IS '모델 문서 신청 시점 기록(표시용 — 승인은 사본 재검사) · 사전 문서 null · 넣은 뒤 바꾸지 않음 (T-P2-602a2)';
