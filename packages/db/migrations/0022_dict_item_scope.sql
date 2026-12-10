ALTER TABLE "dict"."domains" ADD COLUMN "scope" text DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD COLUMN "target_system" text;--> statement-breakpoint
ALTER TABLE "dict"."entity_terms" ADD COLUMN "scope" text DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."entity_terms" ADD COLUMN "target_system" text;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD COLUMN "scope" text DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD COLUMN "target_system" text;--> statement-breakpoint
ALTER TABLE "dict"."words" ADD COLUMN "scope" text DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."words" ADD COLUMN "target_system" text;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "check_ver" integer;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_scope_ck" CHECK ("dict"."domains"."scope" in ('common', 'system') and ("dict"."domains"."scope" = 'system') = ("dict"."domains"."target_system" is not null));--> statement-breakpoint
ALTER TABLE "dict"."entity_terms" ADD CONSTRAINT "entity_terms_scope_ck" CHECK ("dict"."entity_terms"."scope" in ('common', 'system') and ("dict"."entity_terms"."scope" = 'system') = ("dict"."entity_terms"."target_system" is not null));--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD CONSTRAINT "terms_scope_ck" CHECK ("dict"."terms"."scope" in ('common', 'system') and ("dict"."terms"."scope" = 'system') = ("dict"."terms"."target_system" is not null));--> statement-breakpoint
ALTER TABLE "dict"."words" ADD CONSTRAINT "words_scope_ck" CHECK ("dict"."words"."scope" in ('common', 'system') and ("dict"."words"."scope" = 'system') = ("dict"."words"."target_system" is not null));