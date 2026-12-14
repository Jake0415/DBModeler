-- T-P4-203b(F-1441): 마이페이지 › 프로필 표시 이름(null = 계정 이름) · 내 연락처 저장 낙관적 잠금. 지우는 데이터 없음.
ALTER TABLE "iam"."users" ADD COLUMN "disp_name" text;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD COLUMN "profile_rev" integer DEFAULT 1 NOT NULL;