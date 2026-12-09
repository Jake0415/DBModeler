import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { APPR_HIST_ACTS, APPR_ITEM_STATUS, APPR_REVIEW_STEPS, APPR_STEPS, DICT_ITEM_OPS, DICT_KINDS, OUTBOX_TOPICS } from '@neodb/domain';
import { isOpenDocKeyConflict, reservationConflict, reservationRow } from '../src/appr.js';
import {
  APPR_ACTS_DB, APPR_ITEM_STATUS_DB, APPR_REVIEW_STEPS_DB, APPR_STEPS_DB, DICT_ITEM_OPS_DB, DICT_KINDS_DB, OUTBOX_TOPICS_DB,
  docHistory, docItems, documents, itemReservations, orgPolicies, outboxEvents,
} from '../src/schema-appr.js';

// T-P2-201 appr · outbox · 예약 스키마 계약(drizzle 정의 — 마이그레이션 0005가 여기서 생성). DB 동작은 integration/appr.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const idx = (t: PgTable) => Object.fromEntries(cfg(t).indexes.map((i) => [i.config.name, i.config]));

describe('appr · outbox 스키마 정의', () => {
  it('[ARCH-13.4] 표 위치 — appr(documents · doc_items · doc_history · org_policies) · dict.item_reservations · outbox.events', () => {
    for (const t of [documents, docItems, docHistory, orgPolicies]) expect(cfg(t).schema).toBe('appr');
    expect(cfg(itemReservations).schema).toBe('dict');
    expect(cfg(outboxEvents).schema).toBe('outbox');
  });

  it('[ARCH-13.4] 값 목록이 @neodb/domain과 같다(이력 행위는 신청 submit 하나 더)', () => {
    expect(APPR_STEPS_DB).toEqual(APPR_STEPS);
    expect(APPR_REVIEW_STEPS_DB).toEqual(APPR_REVIEW_STEPS);
    expect(APPR_ACTS_DB).toEqual([...APPR_HIST_ACTS, 'submit']); // 서버 이력 act attach_final · biz_unassigned(T-P2-605a · F-438) · final_unassigned · 의견 comment(T-P2-G6F15) 포함
    expect(APPR_ITEM_STATUS_DB).toEqual(APPR_ITEM_STATUS);
    expect(DICT_KINDS_DB).toEqual(DICT_KINDS);
    expect(DICT_ITEM_OPS_DB).toEqual(DICT_ITEM_OPS);
    expect(OUTBOX_TOPICS_DB).toEqual(OUTBOX_TOPICS);
  });

  it('[ARCH-13.4] 결재 문서 — 결재선 스냅샷 칸(line · system_code · policy_ver) · rev · 같은 key 진행 중 하나(부분 고유 색인)', () => {
    const cols = cfg(documents).columns.map((c) => c.name);
    for (const c of ['id', 'type', 'step', 'line', 'system_code', 'policy_ver', 'req', 'cc', 'key', 'area', 'rev', 'done_at']) expect(cols).toContain(c);
    const u = idx(documents).documents_key_open_uq;
    expect(u?.unique).toBe(true);
    expect(u?.where).toBeDefined();
  });

  it('[ARCH-13.4][MD-01] 예약 — 수정은 (종류, 항목 ID), 신규는 (종류, 이름 키, 약어 키) 부분 고유', () => {
    const i = idx(itemReservations);
    expect(i.item_reservations_edit_uq?.unique).toBe(true);
    expect(i.item_reservations_new_uq?.unique).toBe(true);
    expect(i.item_reservations_new_uq?.columns.map((c) => (c as { name: string }).name)).toEqual(['kind', 'name_key', 'abbr_key']);
    expect(i.item_reservations_edit_uq?.columns.map((c) => (c as { name: string }).name)).toEqual(['kind', 'item_id']);
  });

  it('[ARCH-13.5] outbox — 업무 키 고유 · 전달 대기 부분 색인 · 시도 수 · 마지막 오류 · 실패 시각', () => {
    expect(idx(outboxEvents).events_biz_key_uq?.unique).toBe(true);
    const cols = cfg(outboxEvents).columns.map((c) => c.name);
    for (const c of ['biz_key', 'topic', 'payload', 'created_at', 'available_at', 'delivered_at', 'attempts', 'last_error', 'failed_at']) expect(cols).toContain(c);
  });
});

describe('예약 · 문서 도우미', () => {
  it('[ARCH-13.4] reservationRow — 수정 키는 이름 칸 null, 신규 키는 항목 칸 null', () => {
    expect(reservationRow('D1', 'i1', { res: 'edit', kind: 'term', itemId: 'T-1', expectedVer: 2 })).toEqual({
      docId: 'D1', itemKey: 'i1', res: 'edit', kind: 'term', itemId: 'T-1', expectedVer: 2, nameKey: null, abbrKey: null,
    });
    expect(reservationRow('D1', 'i2', { res: 'new', kind: 'word', nameKey: '고객', abbrKey: 'CUST' })).toEqual({
      docId: 'D1', itemKey: 'i2', res: 'new', kind: 'word', itemId: null, expectedVer: null, nameKey: '고객', abbrKey: 'CUST',
    });
  });

  it('[ARCH-13.4] 충돌 가리기 — 예약 고유 위반 duplicate · 기대 버전 stale · 진행 중 key · 그 밖 null(cause까지)', () => {
    expect(reservationConflict({ code: '23505', constraint: 'item_reservations_new_uq' })).toBe('duplicate');
    expect(reservationConflict({ cause: { code: '23505', constraint: 'item_reservations_edit_uq' } })).toBe('duplicate');
    expect(reservationConflict({ code: '23514', constraint: 'item_reservations_expected_ver' })).toBe('stale');
    expect(reservationConflict({ code: '23505', constraint: 'documents_key_open_uq' })).toBeNull();
    expect(reservationConflict(new Error('x'))).toBeNull();
    expect(reservationConflict(undefined)).toBeNull();
    expect(isOpenDocKeyConflict({ cause: { code: '23505', constraint: 'documents_key_open_uq' } })).toBe(true);
    expect(isOpenDocKeyConflict({ code: '23505', constraint: 'item_reservations_new_uq' })).toBe(false);
  });
});

describe('결재 문서 신청 시점 기록(T-P2-602a2 · 0012)', () => {
  it('[F-455] submit_meta jsonb 칸 · 사전 문서는 null 제약(documents_submit_meta_ck)', () => {
    const c = cfg(documents).columns.find((x) => x.name === 'submit_meta');
    expect(c?.getSQLType()).toBe('jsonb');
    expect(c?.notNull).toBe(false);
    expect(cfg(documents).checks.map((x) => x.name)).toContain('documents_submit_meta_ck');
  });
});
