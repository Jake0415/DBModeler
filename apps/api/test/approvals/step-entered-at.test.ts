import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { stepEnteredAt, stepEnteredSql } from '../../src/approvals/approvals.service.js';
import type { HistRow } from '../../src/approvals/approvals.sql.js';

/*
 * TP4202-R02 — 문서가 지금 단계에 (다시) 들어온 시각. 대리 거절 403 · 존재 숨김 404 구분의 기준(29-rbac-r2:138).
 * 단계를 옮기는 이력: 다른 단계에서 한 처리(승인 · 반려 · 회수 — 처리한 단계로 기록) + 실행 취소(복귀한 단계로 기록 — 그 단계 재진입).
 * 같은 단계에 남는 이력(의견 · 재검사 실패 · 인계 · 할당 필요)은 재진입이 아니다.
 */
const t = (m: number) => new Date(Date.UTC(2026, 11, 14, 9, m));
const row = (m: number, step: HistRow['step'], act: HistRow['act']): HistRow =>
  ({ docId: 'D', at: t(m), step, act, who: 'u', forId: null, self: false, why: '', items: [] });
const doc = (step: string) => ({ step, createdAt: t(0) });

describe('stepEnteredAt(TP4202-R02)', () => {
  it('이력 없음 → 문서 생성 시각 · 신청만 → 신청 시각', () => {
    expect(stepEnteredAt(doc('da'), [])).toEqual(t(0));
    expect(stepEnteredAt(doc('da'), [row(1, 'da', 'submit')])).toEqual(t(1));
  });

  it('다른 단계의 승인으로 들어옴 → 그 승인 시각(같은 단계의 의견 · 할당 필요는 건너뜀)', () => {
    const h = [row(1, 'da', 'submit'), row(2, 'da', 'approve'), row(2, 'final', 'final_unassigned'), row(5, 'final', 'comment')];
    expect(stepEnteredAt(doc('final'), h)).toEqual(t(2));
  });

  it('실행 취소로 이전 단계에 복귀 → 실행 취소 시각(같은 단계의 신청 · 승인 이력보다 뒤)', () => {
    const h = [row(1, 'da', 'submit'), row(2, 'da', 'approve'), row(7, 'da', 'undo')];
    expect(stepEnteredAt(doc('da'), h)).toEqual(t(7));
  });

  it('반려 되돌림 — 같은 단계 재진입도 실행 취소 시각', () => {
    const h = [row(1, 'da', 'submit'), row(2, 'da', 'approve'), row(3, 'biz', 'reject'), row(8, 'biz', 'undo')];
    expect(stepEnteredAt(doc('biz'), h)).toEqual(t(8));
  });

  it('실행 취소 뒤 다시 승인해 다음 단계로 → 그 승인 시각 · 실행 취소 뒤 의견은 건너뜀', () => {
    const h = [row(1, 'da', 'submit'), row(2, 'da', 'approve'), row(7, 'da', 'undo'), row(9, 'da', 'approve')];
    expect(stepEnteredAt(doc('final'), h)).toEqual(t(9));
    const c = [row(1, 'da', 'submit'), row(2, 'da', 'approve'), row(7, 'da', 'undo'), row(9, 'da', 'comment'), row(10, 'da', 'recheck_fail')];
    expect(stepEnteredAt(doc('da'), c)).toEqual(t(7));
  });
});

describe('stepEnteredSql(TP4202-R02 — DB 정밀도)', () => {
  const render = (q: ReturnType<typeof stepEnteredSql>) => { const { sql, params } = new PgDialect().sqlToQuery(q); return { sql, params }; };
  const withId = (id: number, m: number, step: HistRow['step'], act: HistRow['act']): HistRow => ({ ...row(m, step, act), id });
  it('진입 이력 행이 있으면 그 행의 at을 DB에서 그대로(밀리초로 자르지 않음) — 같은 규칙으로 고른 행', () => {
    const h = [withId(11, 1, 'da', 'submit'), withId(12, 2, 'da', 'approve'), withId(13, 7, 'da', 'undo'), withId(14, 9, 'da', 'comment')];
    expect(render(stepEnteredSql({ id: 'D', step: 'da' }, h))).toEqual({ sql: '(select at from appr.doc_history where id = $1)', params: [13] });
  });
  it('이력 없음 → 문서 생성 시각을 DB에서 · id 없는 이력(DB에서 읽지 않은 입력) → 그 시각 값', () => {
    expect(render(stepEnteredSql({ id: 'D', step: 'da' }, []))).toEqual({ sql: '(select created_at from appr.documents where id = $1)', params: ['D'] });
    expect(render(stepEnteredSql({ id: 'D', step: 'da' }, [row(1, 'da', 'submit')]))).toEqual({ sql: '$1::timestamptz', params: [t(1).toISOString()] });
  });
});
