import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { MODEL_CHECKPOINT_KINDS } from '@neodb/domain';
import { areas } from '../src/schema-catalog.js';
import { intakeBatches } from '../src/schema-intake.js';
import { MODEL_CHECKPOINT_KINDS_DB } from '../src/schema-model-store.js';
import { adminRequests } from '../src/schema-org.js';

/**
 * T-P6-101 — 0047: 업무 영역 정리(사용 중지 · 삭제 30일 보관 · 복제 원본) 칸 · F-385(intake 묶음이 시스템 영구 삭제를 막지 않게) ·
 * F-1599(역할 요청 거절 사유 선택) · F-1608(영역 이동 시점 종류 before_move). 데이터를 지우지 않는다
 */
const FILE = fileURLToPath(new URL('../migrations/0047_p6_101_area_life.sql', import.meta.url));
const SQL = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';

describe('0047 업무 영역 정리 계약', () => {
  it('[BH-system-045] catalog.areas에 사용 중지 · 삭제 공통 칸(off_at · off_by · off_why)과 복제 원본(copied_from)을 더한다', () => {
    const cols = getTableConfig(areas).columns.map((c) => c.name);
    for (const c of ['off', 'off_at', 'off_by', 'off_why', 'deleted_at', 'deleted_by', 'purge_at', 'copied_from']) expect(cols).toContain(c);
    for (const c of ['off_at', 'off_by', 'off_why', 'copied_from']) expect(SQL).toContain(`ADD COLUMN "${c}"`);
    expect(SQL).toMatch(/"copied_from"[^;]*REFERENCES "catalog"\."areas"\("id"\) ON DELETE set null/);
  });

  it('[BH-system-067] 상태 제약 — 사용 중지면 시각이 있고, 삭제는 사용 중지 + 예정일, 사유는 1000자까지', () => {
    const checks = getTableConfig(areas).checks.map((c) => c.name);
    expect(checks).toEqual(expect.arrayContaining(['areas_off_ck', 'areas_deleted_ck', 'areas_off_why_ck']));
    expect(SQL).toContain('ADD CONSTRAINT "areas_off_ck" CHECK ("catalog"."areas"."off" = ("catalog"."areas"."off_at" is not null))');
    expect(SQL).toContain('ADD CONSTRAINT "areas_deleted_ck" CHECK ("catalog"."areas"."deleted_at" is null or ("catalog"."areas"."off" and "catalog"."areas"."purge_at" is not null))');
    expect(SQL).toContain('ADD CONSTRAINT "areas_off_why_ck" CHECK ("catalog"."areas"."off_why" is null or char_length("catalog"."areas"."off_why") <= 1000)');
    // 기존 행을 제약에 맞춘다(지우지 않음) — 제약보다 먼저
    expect(SQL.indexOf('UPDATE "catalog"."areas"')).toBeGreaterThan(-1);
    expect(SQL.indexOf('UPDATE "catalog"."areas"')).toBeLessThan(SQL.indexOf('ADD CONSTRAINT "areas_off_ck"'));
  });

  it('[BH-system-071] 자동 영구 삭제 후보 색인(purge_at — 삭제한 행만)', () => {
    expect(getTableConfig(areas).indexes.map((i) => i.config.name)).toContain('areas_purge_idx');
    expect(SQL).toMatch(/CREATE INDEX "areas_purge_idx" ON "catalog"\."areas" USING btree \("purge_at"\) WHERE "catalog"\."areas"\."deleted_at" is not null/);
  });

  it('[F-385] intake.batches → catalog.systems 외래 키를 풀고, 넣을 때만 시스템이 있는지 트리거로 본다(영구 삭제 뒤 묶음은 원래 코드를 이력으로 남김)', () => {
    expect(getTableConfig(intakeBatches).foreignKeys.map((f) => f.getName())).not.toContain('batches_system_fk');
    expect(SQL).toContain('ALTER TABLE "intake"."batches" DROP CONSTRAINT "batches_system_fk"');
    expect(SQL).toMatch(/CREATE FUNCTION intake\.batches_system_exists\(\)[\s\S]*ERRCODE = 'foreign_key_violation', CONSTRAINT = 'batches_system_fk'/);
    expect(SQL).toContain('CREATE TRIGGER batches_system_exists BEFORE INSERT OR UPDATE OF system_code ON intake.batches');
  });

  it('[F-1599] 역할 변경(role_change) 거절만 사유 선택 — 다른 종류 거절은 필수, 넣은 사유는 빈 글이 아니다 · 옛 공백 값은 제약 전에 정리', () => {
    expect(getTableConfig(adminRequests).checks.map((c) => c.name)).toContain('admin_requests_reject_ck');
    expect(SQL).toContain('ALTER TABLE "org"."admin_requests" DROP CONSTRAINT "admin_requests_reject_ck"');
    const ck = 'ADD CONSTRAINT "admin_requests_reject_ck" CHECK (("org"."admin_requests"."reject_why" is null or char_length(btrim("org"."admin_requests"."reject_why")) > 0) and ("org"."admin_requests"."status" <> \'no\' or "org"."admin_requests"."kind" = \'role_change\' or "org"."admin_requests"."reject_why" is not null))';
    expect(SQL).toContain(ck);
    // 정리 UPDATE가 제약보다 먼저
    const fix = SQL.indexOf('UPDATE "org"."admin_requests" SET "reject_why"');
    expect(fix).toBeGreaterThan(0);
    expect(fix).toBeLessThan(SQL.indexOf(ck));
  });

  it('[TP6101-01 · TP6101-02] 묶음이 남은 코드의 재사용 거절 · 삭제가 사용 중지를 겸하는 트리거', () => {
    expect(SQL).toContain('CREATE TRIGGER systems_code_batch_kept BEFORE INSERT OR UPDATE OF code OR DELETE ON catalog.systems');
    // TP6101-RR1-01: 묶음 쓰기 · 시스템 코드 등록 · 변경 · 영구 삭제가 같은 코드 잠금을 공유한다
    expect(SQL).toContain('pg_advisory_xact_lock');
    expect(SQL.match(/PERFORM intake\.system_code_lock\(/g)?.length).toBe(4);
    expect(SQL).toContain('GRANT EXECUTE ON FUNCTION intake.system_code_lock(text[]) TO neodb_app');
    expect(SQL).toContain("CONSTRAINT = 'systems_code_batch_kept'");
    expect(SQL).toContain('CREATE TRIGGER areas_delete_is_off BEFORE INSERT OR UPDATE ON catalog.areas');
  });

  it('[F-1608] 시점 종류에 before_move(영역 이동 직전)를 더한다 — 값 목록 = domain MODEL_CHECKPOINT_KINDS', () => {
    expect(MODEL_CHECKPOINT_KINDS).toContain('before_move');
    expect(MODEL_CHECKPOINT_KINDS_DB).toEqual(MODEL_CHECKPOINT_KINDS);
    const list = MODEL_CHECKPOINT_KINDS_DB.map((k) => `'${k}'`).join(', ');
    expect(SQL).toContain(`ADD CONSTRAINT "ydoc_checkpoints_kind_ck" CHECK ("model"."ydoc_checkpoints"."kind" in (${list}))`);
  });

  it('지우는 문장 없음 · 되돌리기 설명 · 저널 0047', () => {
    expect(SQL).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|DELETE\s+FROM|TRUNCATE)\b/i);
    expect(SQL).toMatch(/^-- 되돌리기/m);
    const journal = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations/meta/_journal.json', import.meta.url)), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.find((e) => e.idx === 47)).toMatchObject({ idx: 47, tag: '0047_p6_101_area_life' });
  });
});
