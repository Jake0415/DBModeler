import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NOTIFY_TOPICS, OUTBOX_TOPICS } from '@neodb/domain';
import { OUTBOX_TOPICS_DB } from '../src/schema-appr.js';

/** T-P5-404 — 0046: outbox 토픽 model.lib_changed를 켠다(TP5402-01). 데이터를 지우지 않는다 */
const SQL = readFileSync(fileURLToPath(new URL('../migrations/0046_p5_404_lib_changed.sql', import.meta.url)), 'utf8');

describe('0046 공통 엔터티 변경 알림 토픽', () => {
  it('[RP-R03] 토픽 값 목록 = domain OUTBOX_TOPICS — model.lib_changed가 알림 토픽이자 outbox 토픽', () => {
    expect(OUTBOX_TOPICS_DB).toEqual(OUTBOX_TOPICS);
    expect(NOTIFY_TOPICS).toContain('model.lib_changed');
    expect(OUTBOX_TOPICS_DB).toContain('model.lib_changed');
  });
  it('제약을 같은 목록으로 다시 만든다 — 지우는 문장 없음 · 되돌리기 설명 · 저널 마지막', () => {
    // 0046 당시 목록 = 'model.lib_changed'까지(0049가 'ops.alert'를 더함 — T-P6-103)
    const upto = OUTBOX_TOPICS_DB.indexOf('model.lib_changed');
    expect(upto).toBeGreaterThan(0);
    const list = OUTBOX_TOPICS_DB.slice(0, upto + 1).map((t) => `'${t}'`).join(', ');
    expect(SQL).toContain(`ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in (${list}))`);
    expect(SQL).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|DELETE\s+FROM|TRUNCATE)\b/i);
    expect(SQL).toMatch(/^-- 되돌리기/m);
    const journal = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations/meta/_journal.json', import.meta.url)), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.find((e) => e.idx === 46)).toMatchObject({ idx: 46, tag: '0046_p5_404_lib_changed' }); // 다음 번호는 0047(T-P6-101)
  });
});
