import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { OPS_ALERT_OUTBOX_TOPIC, OUTBOX_TOPICS } from '@neodb/domain';
import { OUTBOX_TOPICS_DB } from '../src/schema-appr.js';
import { ATTR_REASONS_DB, ENTITY_REASONS_DB } from '../src/schema-judge.js';
import { ROLLBACK_PRECHECKS, UPGRADE_PRECHECKS } from '../src/upgrade-checks.js';

/**
 * T-P6-103 계약③ — 0049(F-1408 메일 주소 열 권한 · 201 요청 ops.alert 토픽 + neodb_ops_worker outbox 넣기) ·
 * F-562 업그레이드 사전 점검 · F-471 / F-1657 되돌림 조건. 데이터를 지우지 않는다(권한 · 값 목록 넓히기만).
 */
const read = (rel: string) => {
  const f = fileURLToPath(new URL(rel, import.meta.url));
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
};
const SQL = read('../migrations/0049_p6_103_hygiene.sql');
const ROLES = read('../../../infra/postgres/initdb/10-roles.sql');
const JOURNAL = JSON.parse(read('../migrations/meta/_journal.json')) as { entries: Array<{ idx: number; tag: string }> };
const block = (text: string, name: string) => {
  const m = new RegExp(`-- ops-grants:${name}:begin\\r?\\n([\\s\\S]*?)-- ops-grants:${name}:end`).exec(text);
  return m ? m[1]!.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : null;
};

describe('0049 계약', () => {
  it('마이그레이션 0049_p6_103_hygiene가 저널 다음 번호 · 지우는 문장 없음', () => {
    expect(JOURNAL.entries.find((e) => e.idx === 49)).toMatchObject({ idx: 49, tag: '0049_p6_103_hygiene' }); // 다음 번호는 0050(T-P6-201 · D-187)
    expect(JOURNAL.entries.findIndex((e) => e.idx === 49)).toBe(49);
    expect(SQL).not.toMatch(/\bDROP\s+(TABLE|SCHEMA|COLUMN)\b|\bDELETE\s+FROM\b|\bTRUNCATE\b/i);
  });

  it('[F-1408] notify.mails.to_addr — 앱 계정 UPDATE 열 권한(보낼 때 바뀐 주소를 기록에 남긴다)', () => {
    expect(SQL).toContain('GRANT UPDATE ("to_addr") ON "notify"."mails" TO neodb_app;');
  });

  it('[201 요청] outbox 토픽 ops.alert — domain = db 상수 · 0049 제약 값 목록', () => {
    expect(OPS_ALERT_OUTBOX_TOPIC).toBe('ops.alert');
    expect(OUTBOX_TOPICS_DB).toEqual(OUTBOX_TOPICS);
    expect(OUTBOX_TOPICS_DB.at(-1)).toBe('ops.alert');
    const list = OUTBOX_TOPICS_DB.map((t) => `'${t}'`).join(', ');
    expect(SQL).toContain(`ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in (${list}))`);
  });

  it('[201 요청] neodb_ops_worker outbox 넣기 권한 — 0049와 10-roles.sql이 같은 문장(역할이 있을 때만 · 없으면 NOTICE)', () => {
    const a = block(SQL, 'worker-outbox');
    expect(a).toEqual([
      'REVOKE ALL ON outbox.events FROM neodb_ops_worker;',
      'REVOKE ALL ON SEQUENCE outbox.events_id_seq FROM neodb_ops_worker;',
      'GRANT USAGE ON SCHEMA outbox TO neodb_ops_worker;',
      'GRANT INSERT ON outbox.events TO neodb_ops_worker;',
      'GRANT SELECT (id, biz_key) ON outbox.events TO neodb_ops_worker;',
      'GRANT USAGE ON SEQUENCE outbox.events_id_seq TO neodb_ops_worker;',
    ]);
    expect(block(ROLES, 'worker-outbox')).toEqual(a);
    expect(SQL).toMatch(/RAISE NOTICE '역할 neodb_ops_worker 없음/);
    expect(SQL).not.toMatch(/RAISE EXCEPTION/);
    // 0048 문장 일치(p6-102-schema)는 그대로 — 새 묶음은 따로 표시
    expect(block(ROLES, 'worker')).not.toContain('GRANT INSERT ON outbox.events TO neodb_ops_worker;');
  });
});

describe('[F-562] 업그레이드 사전 점검 — 0014 판정 사유 범위', () => {
  it('[F-562] 0014 위반 행 두 갈래(속성 사유 · 엔터티 사유 · 판정 없는 엔터티 사유)를 센다 — 값 목록은 표 제약과 같다', () => {
    const c = UPGRADE_PRECHECKS.filter((x) => x.migration === '0014_judge_reason_kind');
    expect(c.map((x) => x.id)).toEqual(['0014.attr_reason', '0014.entity_reason']);
    for (const r of ATTR_REASONS_DB) expect(c[0]!.sql).toContain(`'${r}'`);
    for (const r of ENTITY_REASONS_DB) expect(c[1]!.sql).toContain(`'${r}'`);
    expect(c[1]!.sql).toMatch(/code is null/);
    for (const x of UPGRADE_PRECHECKS) {
      expect(x.sql).toMatch(/^select count\(\*\)::int as n/i);
      expect(x.sql).not.toMatch(/\b(update|delete|insert|drop|alter)\b/i);
      expect(x.fix.length).toBeGreaterThan(10);
    }
  });
});

describe('[F-471][F-1657] 되돌림 조건 — 문서 · 사전 점검 SQL', () => {
  const n0010 = read('../rollback/0010-notes.md');
  const n0045 = read('../rollback/0045-notes.md');
  it('[F-471] 0010 — 스키마 유지 · 이전 앱 복귀 조건 · 복구점 복원 조건 · 새 이력 · 할당 행 보존 조건', () => {
    for (const h of ['## 스키마 유지(권장)', '## 이전 앱으로 돌아가는 조건', '## 복구점 복원 조건', '## 제약을 되돌릴 때 행 보존']) expect(n0010, h).toContain(h);
    expect(n0010).toContain("'attach_final'");
    expect(n0010).toContain("'biz_unassigned'");
    expect(n0010).toContain('iam.user_areas');
    expect(ROLLBACK_PRECHECKS.filter((x) => x.migration === '0010_user_areas_hist_acts').map((x) => x.id)).toEqual(['0010.new_acts', '0010.user_areas']);
  });
  it('[F-1657] 0045 — 제외 유형 · 반영 순번 보존 · 복원, 새 토픽 행(model.lib_changed · 0046) 처리 조건', () => {
    for (const h of ['## 되돌리기 전 확인', '## 보존', '## 복원', '## 새 토픽 행']) expect(n0045, h).toContain(h);
    expect(n0045).toContain('excl_types');
    expect(n0045).toContain('applied_seq');
    expect(n0045).toContain("'model.lib_changed'");
    expect(ROLLBACK_PRECHECKS.filter((x) => x.migration === '0045_p5_402_w2').map((x) => x.id)).toEqual(['0045.excl_types', '0045.applied_seq', '0045.lib_changed_pending']);
    for (const x of ROLLBACK_PRECHECKS) expect(x.sql).toMatch(/^select count\(\*\)::int as n/i);
  });
});
