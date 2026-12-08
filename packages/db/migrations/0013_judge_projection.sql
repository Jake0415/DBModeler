-- T-P2-501 판정 투영(설계 §13.3 — §4.2 model.entity_idx · attr_idx) · 세대 · 바뀐 참조 · 역참조 색인. 데이터를 지우는 변경 없음(표 · 함수 · 트리거 · 권한 추가만).
-- ① drizzle 생성분(표 7개 — 지운 항목 묘비 judge_gone 포함) ② 세대 세 행 ③ 이름 키 함수 · 세대 올리기(정의자 함수, 트랜잭션당 한 번) · 사전 · 타입 · 정책 표 트리거 ④ 표별 역할 권한(손으로 씀).
-- 투영(judge_heads · attr_idx · entity_idx · judge_refs)은 조회용이고 다시 만들 수 있다 — 쓰기 · 재구축 · 영향 범위 재판정은 502, 결정은 원본에서 다시 계산(§13.3).
CREATE TABLE "model"."attr_idx" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"item_id" text NOT NULL,
	"ent_id" text NOT NULL,
	"name" text NOT NULL,
	"phys" text DEFAULT '' NOT NULL,
	"t" text,
	"len" integer,
	"scale" integer,
	"domain_id" text,
	"term_id" text,
	"st" text NOT NULL,
	"code" text NOT NULL,
	"reason" text,
	"cand" text,
	"s" text NOT NULL,
	"gone" boolean DEFAULT false NOT NULL,
	"xt" text,
	"src_seq" bigint,
	"dict_gen" bigint NOT NULL,
	"type_gen" bigint NOT NULL,
	"policy_gen" bigint NOT NULL,
	CONSTRAINT "attr_idx_pkey" PRIMARY KEY("area_id","ver","item_id"),
	CONSTRAINT "attr_idx_st_ck" CHECK ("model"."attr_idx"."st" in ('ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na')),
	CONSTRAINT "attr_idx_code_ck" CHECK ("model"."attr_idx"."code" in ('OK', 'T-HAVE', 'T-WAIT', 'T-DONE', 'T-ENDED', 'T-GONE', 'T-COMB', 'T-SUS', 'E-NAME', 'W-PEND', 'W-CAND', 'W-UNREG', 'P-RULE', 'X-EX', 'X-NA', 'X-NA-RULE')),
	CONSTRAINT "attr_idx_reason_ck" CHECK ("model"."attr_idx"."reason" is null or "model"."attr_idx"."reason" in ('name_missing', 'term_unset', 'term_missing', 'term_link_error', 'link_basis_changed', 'term_abbr_mismatch', 'term_unapproved', 'col_name_ne_term', 'domain_missing', 'domain_changed', 'db_type_ne_domain', 'code_group_mismatch', 'entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch')),
	CONSTRAINT "attr_idx_s_ck" CHECK ("model"."attr_idx"."s" in ('ok', 'ex', 'req', 'comb', 'unreg', 'na')),
	CONSTRAINT "attr_idx_basis_ck" CHECK (("model"."attr_idx"."src_seq" is null or "model"."attr_idx"."src_seq" >= 0) and "model"."attr_idx"."dict_gen" >= 0 and "model"."attr_idx"."type_gen" >= 0 and "model"."attr_idx"."policy_gen" >= 0)
);
--> statement-breakpoint
CREATE TABLE "model"."entity_idx" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"item_id" text NOT NULL,
	"system_code" text NOT NULL,
	"name" text NOT NULL,
	"phys" text DEFAULT '' NOT NULL,
	"term_id" text,
	"st" text,
	"code" text,
	"reason" text,
	"src_seq" bigint,
	"dict_gen" bigint NOT NULL,
	"type_gen" bigint NOT NULL,
	"policy_gen" bigint NOT NULL,
	CONSTRAINT "entity_idx_pkey" PRIMARY KEY("area_id","ver","item_id"),
	CONSTRAINT "entity_idx_st_ck" CHECK ("model"."entity_idx"."st" is null or "model"."entity_idx"."st" in ('ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na')),
	CONSTRAINT "entity_idx_code_ck" CHECK ("model"."entity_idx"."code" is null or "model"."entity_idx"."code" in ('OK', 'T-HAVE', 'T-WAIT', 'T-DONE', 'T-ENDED', 'T-GONE', 'T-COMB', 'T-SUS', 'E-NAME', 'W-PEND', 'W-CAND', 'W-UNREG', 'P-RULE', 'X-EX', 'X-NA', 'X-NA-RULE')),
	CONSTRAINT "entity_idx_st_code_ck" CHECK (("model"."entity_idx"."st" is null) = ("model"."entity_idx"."code" is null)),
	CONSTRAINT "entity_idx_reason_ck" CHECK ("model"."entity_idx"."reason" is null or "model"."entity_idx"."reason" in ('name_missing', 'term_unset', 'term_missing', 'term_link_error', 'link_basis_changed', 'term_abbr_mismatch', 'term_unapproved', 'col_name_ne_term', 'domain_missing', 'domain_changed', 'db_type_ne_domain', 'code_group_mismatch', 'entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch')),
	CONSTRAINT "entity_idx_basis_ck" CHECK (("model"."entity_idx"."src_seq" is null or "model"."entity_idx"."src_seq" >= 0) and "model"."entity_idx"."dict_gen" >= 0 and "model"."entity_idx"."type_gen" >= 0 and "model"."entity_idx"."policy_gen" >= 0)
);
--> statement-breakpoint
CREATE TABLE "model"."judge_dirty" (
	"kind" text NOT NULL,
	"gen" bigint NOT NULL,
	"ref_kind" text NOT NULL,
	"ref_key" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judge_dirty_pkey" PRIMARY KEY("kind","gen","ref_kind","ref_key"),
	CONSTRAINT "judge_dirty_kind_ck" CHECK ("model"."judge_dirty"."kind" in ('dict', 'type', 'policy')),
	CONSTRAINT "judge_dirty_ref_kind_ck" CHECK ("model"."judge_dirty"."ref_kind" in ('word', 'term', 'domain', 'entity_term', 'code', 'type_map', 'policy'))
);
--> statement-breakpoint
CREATE TABLE "model"."judge_gens" (
	"kind" text PRIMARY KEY NOT NULL,
	"gen" bigint DEFAULT 1 NOT NULL,
	"xact" "xid8",
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judge_gens_kind_ck" CHECK ("model"."judge_gens"."kind" in ('dict', 'type', 'policy')),
	CONSTRAINT "judge_gens_gen_ck" CHECK ("model"."judge_gens"."gen" >= 1)
);
--> statement-breakpoint
CREATE TABLE "model"."judge_heads" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"src_kind" text NOT NULL,
	"src_seq" bigint,
	"snap_hash" text,
	"dict_gen" bigint NOT NULL,
	"type_gen" bigint NOT NULL,
	"policy_gen" bigint NOT NULL,
	"rules_ver" integer NOT NULL,
	"state" text NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_code" text,
	"built_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judge_heads_pkey" PRIMARY KEY("area_id","ver"),
	CONSTRAINT "judge_heads_src_kind_ck" CHECK ("model"."judge_heads"."src_kind" in ('work', 'snap')),
	CONSTRAINT "judge_heads_src_ck" CHECK (("model"."judge_heads"."src_kind" = 'work') = ("model"."judge_heads"."src_seq" is not null) and ("model"."judge_heads"."src_kind" = 'snap') = ("model"."judge_heads"."snap_hash" is not null)),
	CONSTRAINT "judge_heads_src_seq_ck" CHECK ("model"."judge_heads"."src_seq" is null or "model"."judge_heads"."src_seq" >= 0),
	CONSTRAINT "judge_heads_snap_hash_ck" CHECK ("model"."judge_heads"."snap_hash" is null or "model"."judge_heads"."snap_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "judge_heads_gens_ck" CHECK ("model"."judge_heads"."dict_gen" >= 0 and "model"."judge_heads"."type_gen" >= 0 and "model"."judge_heads"."policy_gen" >= 0 and "model"."judge_heads"."rules_ver" >= 1),
	CONSTRAINT "judge_heads_state_ck" CHECK ("model"."judge_heads"."state" in ('building', 'fresh', 'stale', 'failed')),
	CONSTRAINT "judge_heads_error_ck" CHECK (("model"."judge_heads"."state" = 'failed') = ("model"."judge_heads"."error_code" is not null)),
	CONSTRAINT "judge_heads_counts_ck" CHECK (jsonb_typeof("model"."judge_heads"."counts") = 'object')
);
--> statement-breakpoint
CREATE TABLE "model"."judge_refs" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"item_id" text NOT NULL,
	"ref_kind" text NOT NULL,
	"ref_key" text NOT NULL,
	CONSTRAINT "judge_refs_pkey" PRIMARY KEY("area_id","ver","item_id","ref_kind","ref_key"),
	CONSTRAINT "judge_refs_ref_kind_ck" CHECK ("model"."judge_refs"."ref_kind" in ('word', 'term', 'domain', 'entity_term', 'code'))
);
--> statement-breakpoint
CREATE TABLE "model"."judge_gone" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"item_id" text NOT NULL,
	"src_seq" bigint,
	"dict_gen" bigint NOT NULL,
	"type_gen" bigint NOT NULL,
	"policy_gen" bigint NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judge_gone_pkey" PRIMARY KEY("area_id","ver","item_id"),
	CONSTRAINT "judge_gone_basis_ck" CHECK (("model"."judge_gone"."src_seq" is null or "model"."judge_gone"."src_seq" >= 0) and "model"."judge_gone"."dict_gen" >= 0 and "model"."judge_gone"."type_gen" >= 0 and "model"."judge_gone"."policy_gen" >= 0)
);
--> statement-breakpoint
ALTER TABLE "model"."attr_idx" ADD CONSTRAINT "attr_idx_head_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."judge_heads"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."entity_idx" ADD CONSTRAINT "entity_idx_head_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."judge_heads"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."entity_idx" ADD CONSTRAINT "entity_idx_system_fk" FOREIGN KEY ("system_code") REFERENCES "catalog"."systems"("code") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "model"."judge_gone" ADD CONSTRAINT "judge_gone_head_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."judge_heads"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."judge_heads" ADD CONSTRAINT "judge_heads_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."judge_refs" ADD CONSTRAINT "judge_refs_head_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."judge_heads"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attr_idx_st_idx" ON "model"."attr_idx" USING btree ("area_id","ver","st");--> statement-breakpoint
CREATE INDEX "attr_idx_name_trgm" ON "model"."attr_idx" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "attr_idx_phys_trgm" ON "model"."attr_idx" USING gin ("phys" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "entity_idx_st_idx" ON "model"."entity_idx" USING btree ("area_id","ver","st");--> statement-breakpoint
CREATE INDEX "entity_idx_sys_phys_idx" ON "model"."entity_idx" USING btree ("system_code",lower("phys"));--> statement-breakpoint
CREATE INDEX "judge_refs_ref_idx" ON "model"."judge_refs" USING btree ("ref_kind","ref_key");--> statement-breakpoint

-- ② 세대 세 행(gen 1에서 시작 — 투영 머리가 0이면 아직 한 번도 맞추지 않은 것)
INSERT INTO model.judge_gens (kind) VALUES ('dict'), ('type'), ('policy');--> statement-breakpoint

-- ③ 이름 키 — @neodb/domain judgeNameKey와 같은 결과(NFC · 앞뒤 공백 · 탭 · 줄바꿈 제거 · 라틴 대문자 A-Z만 소문자). null이면 null
CREATE FUNCTION model.judge_name_key(n text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path = pg_catalog AS $$
  SELECT 'name:' || translate(btrim(normalize(n, NFC), E' \t\n\r'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')
$$;--> statement-breakpoint

-- 세대 올리기 — 같은 트랜잭션의 두 번째 변경부터는 올리지 않는다(xact = 지금 트랜잭션). 세대 행을 잠가 사전 쓰기 트랜잭션끼리 차례로 올린다.
-- 정의자 함수(소유 neodb_owner) — 앱 계정은 세대 표를 직접 쓰지 못하고, BE 코드 경로가 세대 올리기를 빠뜨릴 수 없다(트리거).
CREATE FUNCTION model.judge_bump(k text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, model AS $$
DECLARE
  g bigint;
  x xid8;
BEGIN
  SELECT gen, xact INTO g, x FROM model.judge_gens WHERE kind = k FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '세대 종류가 없습니다: %', k USING ERRCODE = 'no_data_found';
  END IF;
  IF x IS NOT NULL AND x = pg_current_xact_id() THEN
    RETURN g;
  END IF;
  UPDATE model.judge_gens SET gen = gen + 1, xact = pg_current_xact_id(), at = now() WHERE kind = k RETURNING gen INTO g;
  RETURN g;
END
$$;--> statement-breakpoint

-- 바뀐 참조 기록 트리거 — TG_ARGV[0] = 세대 종류(dict · type · policy), TG_ARGV[1] = 참조 종류.
-- 사전 항목(word · term · domain · entity_term · code): id:<id> + 이름 키(UPDATE면 옛 이름 · 새 이름 둘 다 — 미등록 단어는 이름으로만 걸린다).
-- code_value: 코드 id(code_id)로 code 키. type_map: sys:<시스템 코드>. logical_type · policy · TRUNCATE(문장 단위): *(전체).
CREATE FUNCTION model.judge_touch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, model AS $$
DECLARE
  k text := TG_ARGV[0];
  rk text := TG_ARGV[1];
  g bigint := model.judge_bump(k);
BEGIN
  IF TG_LEVEL = 'STATEMENT' OR rk IN ('logical_type', 'policy') THEN
    INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key)
      VALUES (k, g, CASE rk WHEN 'logical_type' THEN 'type_map' WHEN 'code_value' THEN 'code' ELSE rk END, '*') ON CONFLICT DO NOTHING;
  ELSIF rk = 'type_map' THEN
    IF TG_OP <> 'INSERT' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES (k, g, rk, 'sys:' || OLD.system_code) ON CONFLICT DO NOTHING;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES (k, g, rk, 'sys:' || NEW.system_code) ON CONFLICT DO NOTHING;
    END IF;
  ELSIF rk = 'code_value' THEN
    IF TG_OP <> 'INSERT' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES (k, g, 'code', 'id:' || OLD.code_id) ON CONFLICT DO NOTHING;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES (k, g, 'code', 'id:' || NEW.code_id) ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key)
        VALUES (k, g, rk, 'id:' || OLD.id), (k, g, rk, model.judge_name_key(OLD.name)) ON CONFLICT DO NOTHING;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key)
        VALUES (k, g, rk, 'id:' || NEW.id), (k, g, rk, model.judge_name_key(NEW.name)) ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.words FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'word');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.domains FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'domain');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.terms FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'term');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.entity_terms FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'entity_term');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.codes FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'code');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON dict.code_values FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'code_value');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON types.type_maps FOR EACH ROW EXECUTE FUNCTION model.judge_touch('type', 'type_map');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON types.logical_types FOR EACH ROW EXECUTE FUNCTION model.judge_touch('type', 'logical_type');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR UPDATE OR DELETE ON appr.org_policies FOR EACH ROW EXECUTE FUNCTION model.judge_touch('policy', 'policy');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.words FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'word');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.domains FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'domain');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.terms FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'term');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.entity_terms FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'entity_term');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.codes FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'code');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON dict.code_values FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('dict', 'code_value');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON types.type_maps FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('type', 'type_map');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON types.logical_types FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('type', 'logical_type');--> statement-breakpoint
CREATE TRIGGER judge_touch_truncate AFTER TRUNCATE ON appr.org_policies FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch('policy', 'policy');--> statement-breakpoint

-- ④ 역할 권한 — model 스키마 기본 권한(0004)이 neodb_app에 SELECT · INSERT · UPDATE · DELETE, neodb_ro에 SELECT를 이미 붙였다. 표별로 좁힌다:
--    세대 = 앱 · 읽기 SELECT만(쓰기는 정의자 함수) · 바뀐 참조 = 앱 SELECT · DELETE(502 정리 — 넣기는 트리거), 읽기 SELECT ·
--    투영 머리 · 행 · 역참조 색인 · 지운 항목 묘비 = 앱 SELECT · INSERT · UPDATE · DELETE(다시 만들 수 있는 조회용 — §13.3), 읽기 SELECT. 백업 역할 = 없음(0002 · 0007과 같음).
--    정의자 함수 EXECUTE는 PUBLIC에서 회수(트리거 실행에는 EXECUTE 권한을 보지 않는다). 이름 키 함수는 앱 · 읽기 계정이 같은 키를 만들 수 있게 EXECUTE.
REVOKE ALL ON model.judge_gens, model.judge_dirty, model.judge_heads, model.attr_idx, model.entity_idx, model.judge_refs, model.judge_gone FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT ON model.judge_gens TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, DELETE ON model.judge_dirty TO neodb_app;--> statement-breakpoint
GRANT SELECT ON model.judge_dirty TO neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON model.judge_heads, model.attr_idx, model.entity_idx, model.judge_refs, model.judge_gone TO neodb_app;--> statement-breakpoint
GRANT SELECT ON model.judge_heads, model.attr_idx, model.entity_idx, model.judge_refs, model.judge_gone TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON FUNCTION model.judge_bump(text), model.judge_touch() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON FUNCTION model.judge_name_key(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION model.judge_name_key(text) TO neodb_app, neodb_ro;
