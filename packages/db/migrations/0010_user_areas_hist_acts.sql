-- T-P2-605a 업무 검토 단계 계약 — 할당 업무 영역 저장(iam.user_areas, FB-7 §5) · 결재 이력 서버 act attach_final(F-438 · R-02) · biz_unassigned(FB-7). 1) drizzle 생성분 2) 손으로 쓴 권한.
-- 데이터를 지우는 변경 없음 — 표 · 색인 · 외래 키 추가, doc_history_act_ck는 같은 이름으로 DROP · ADD(허용 값을 넓히기만 — 기존 행은 모두 새 제약을 만족).
-- user_areas: 사용자 삭제 = 할당 함께 삭제(CASCADE). 영역은 지우지 않고 deleted_at으로 숨기므로 영역 외래 키는 기본(NO ACTION).
--   ‘할당 영역 시스템 ⊂ 담당 시스템’은 DB 제약으로 두지 않는다 — 담당 시스템을 줄여도 할당 행은 남고 @neodb/rules(F7-04)가 무효로 본다(06-fb7-contract §7).
-- 1) drizzle 생성분(npm run db:generate)
CREATE TABLE "iam"."user_areas" (
	"user_id" text NOT NULL,
	"area_id" uuid NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_areas_user_id_area_id_pk" PRIMARY KEY("user_id","area_id")
);
--> statement-breakpoint
ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";--> statement-breakpoint
ALTER TABLE "iam"."user_areas" ADD CONSTRAINT "user_areas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_areas" ADD CONSTRAINT "user_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_areas_area_idx" ON "iam"."user_areas" USING btree ("area_id");--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'submit'));--> statement-breakpoint

-- 2) 역할 권한 — 소유 = 이 마이그레이션을 실행한 neodb_owner(0002 · 0005와 같은 방식). iam 기본 권한은 0002가 모두 회수하므로 여기서 붙인다.
--    user_areas: 앱 = SELECT · INSERT · DELETE(행은 바꾸지 않는다 — 지우고 넣기, replaceUserAreas), 읽기 전용 = SELECT. 백업 역할 = 없음.
REVOKE ALL ON iam.user_areas FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON iam.user_areas TO neodb_app;--> statement-breakpoint
GRANT SELECT ON iam.user_areas TO neodb_ro;
