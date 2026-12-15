import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { NOTIFY_TOPICS, OUTBOX_TOPICS, SYSCOL_EXCLUDABLE } from '@neodb/domain';
import { OUTBOX_TOPICS_DB, docItems } from '../src/schema-appr.js';
import { systemColumns } from '../src/schema-catalog.js';

/** T-P5-402 — 0045: 반영 순번(사전 시점 비교) · 시스템 컬럼 제외 유형(D-159 ⑧) · 공통 엔터티 알림 토픽. 데이터를 지우지 않는다 */
const SQL = readFileSync(fileURLToPath(new URL('../migrations/0045_p5_402_w2.sql', import.meta.url)), 'utf8');

describe('0045 W2', () => {
  it('outbox 토픽 목록이 domain과 같고 알림 토픽을 모두 담는다', () => {
    expect(OUTBOX_TOPICS_DB).toEqual(OUTBOX_TOPICS);
    for (const t of NOTIFY_TOPICS) expect(OUTBOX_TOPICS_DB).toContain(t);
    // TP5402-01 — 공통 엔터티 변경 토픽은 404가 발행 · 처리기와 함께 켰다(0046). 0045는 토픽 값 목록을 건드리지 않는다
    expect(OUTBOX_TOPICS_DB).toContain('model.lib_changed');
    expect(SQL).not.toMatch(/events_topic_ck/);
  });
  it('doc_items.applied_seq — 빈 칸 허용 · applied일 때만 · 겹치지 않음', () => {
    const cfg = getTableConfig(docItems);
    expect(cfg.columns.find((c) => c.name === 'applied_seq')).toMatchObject({ notNull: false, columnType: 'PgBigInt53' });
    expect(cfg.checks.map((c) => c.name)).toContain('doc_items_applied_seq_ck');
    expect(cfg.indexes.map((i) => i.config.name)).toContain('doc_items_applied_seq_uq');
  });
  it('system_columns.excl_types — 기본 빈 배열 · SYSCOL_EXCLUDABLE 값만', () => {
    const cfg = getTableConfig(systemColumns);
    expect(cfg.columns.find((c) => c.name === 'excl_types')).toMatchObject({ notNull: true, hasDefault: true });
    expect(SQL).toContain(`array[${SYSCOL_EXCLUDABLE.map((x) => `'${x}'`).join(', ')}]::text[]`);
  });
  it('마이그레이션은 칸 · 값 목록 · 트리거를 더할 뿐 — 지우는 문장이 없다 · 되돌리기 설명 · 기존 반영 행 채우기', () => {
    expect(SQL).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|DELETE\s+FROM|TRUNCATE)\b/i);
    expect(SQL).toMatch(/^-- 되돌리기/m);
    expect(SQL).toMatch(/CREATE TRIGGER doc_items_apply_seq BEFORE INSERT OR UPDATE ON appr\.doc_items/);
    expect(SQL).toMatch(/ORDER BY d\.done_at NULLS LAST, i\.doc_id, i\.seq, i\.key/);
    const journal = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations/meta/_journal.json', import.meta.url)), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.find((e) => e.idx === 45)).toMatchObject({ idx: 45, tag: '0045_p5_402_w2' });
  });
});
