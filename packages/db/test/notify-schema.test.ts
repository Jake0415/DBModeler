import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { NOTIFY_APP_OFF_KINDS, NOTIFY_CHANNEL, NOTIFY_KINDS, NOTIFY_LIMITS, NOTIFY_MAIL_OFF_KINDS, NOTIFY_TARGET_KINDS, OUTBOX_TOPICS } from '@neodb/domain';
import { NOTIFY_APP_OFF_DB, NOTIFY_CHANNEL_DB, NOTIFY_KINDS_DB, NOTIFY_LIMITS_DB, NOTIFY_MAIL_OFF_DB, NOTIFY_TARGET_KINDS_DB, notifications, notifyPrefs } from '../src/schema-notify.js';
import { OUTBOX_TOPICS_DB } from '../src/schema-appr.js';

// T-P3-701 마이그레이션 0027 — notify 스키마 · outbox 토픽. DB 동작은 integration/notify.integration.ts.
const dir = new URL('../migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => /^0027_.*\.sql$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

describe('0027 notify 스키마', () => {
  it('[MD-27] 값 목록이 domain과 같다(종류 · 끌 수 있는 종류 · 대상 · 길이 · 신호 채널 · outbox 토픽)', () => {
    expect(NOTIFY_KINDS_DB).toEqual(NOTIFY_KINDS);
    expect(NOTIFY_APP_OFF_DB).toEqual(NOTIFY_APP_OFF_KINDS);
    expect(NOTIFY_MAIL_OFF_DB).toEqual(NOTIFY_MAIL_OFF_KINDS);
    expect(NOTIFY_TARGET_KINDS_DB).toEqual(NOTIFY_TARGET_KINDS);
    expect(NOTIFY_LIMITS_DB).toEqual({ title: NOTIFY_LIMITS.title, body: NOTIFY_LIMITS.body, href: NOTIFY_LIMITS.href });
    expect(NOTIFY_CHANNEL_DB).toBe(NOTIFY_CHANNEL);
    expect(OUTBOX_TOPICS_DB).toEqual(OUTBOX_TOPICS);
  });

  it('[MD-27] 색인 — 받는 사람 최신순 · 안 읽음 · 중복 막기(받는 사람 + 업무 키) · 보관 기간 정리', () => {
    const c = getTableConfig(notifications);
    expect(c.schema).toBe('notify');
    const ix = Object.fromEntries(c.indexes.map((i) => [i.config.name, i.config]));
    expect(Object.keys(ix).sort()).toEqual(['notifications_created_idx', 'notifications_event_uq', 'notifications_unread_idx', 'notifications_user_idx']);
    expect(ix.notifications_event_uq!.unique).toBe(true);
    expect(ix.notifications_unread_idx!.where).toBeDefined();
    expect(getTableConfig(notifyPrefs).schema).toBe('notify');
  });

  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|DROP SCHEMA)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
    expect(body).toMatch(/DROP CONSTRAINT "events_topic_ck"/);
  });
});
