import { describe, expect, it } from 'vitest';
import {
  APPR_ACTS, APPR_HIST_ACTS, APPR_SYS_ACTS, APPR_DENY_ERROR, APPR_DENY_REASONS, APPR_HIDDEN_ERROR, APPR_STEPS, DEFAULT_APPROVAL_POLICY, OUTBOX_MAX_ATTEMPTS, OUTBOX_TOPICS,
  apprActLabel, apprDocKey, isErrorCode, outboxRetryDelaySec,
} from '../src/index.js';

// T-P2-201 결재 계약 상수 · 문구(설계 §13.4 · §13.5).
describe('결재 계약 상수', () => {
  it('[ARCH-13.4] outbox 주제 — 결재 알림 · 사전 반영 · 엑셀 가져오기 읽기(T-P2-301 수정 2)', () => {
    expect(OUTBOX_TOPICS).toEqual(['appr.notify', 'dict.applied', 'intake.read']);
  });

  it('[ARCH-13.4] 단계 · 행위 · 거부 이유 → 오류 코드(모두 domain 코드)', () => {
    expect(APPR_STEPS).toEqual(['da', 'biz', 'final', 'done', 'rejected', 'withdrawn']);
    expect(APPR_ACTS).toEqual(['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail']);
    for (const r of APPR_DENY_REASONS) expect(isErrorCode(APPR_DENY_ERROR[r]), r).toBe(true);
    for (const c of Object.values(APPR_HIDDEN_ERROR)) expect(c).toBe('NOT_FOUND');
  });

  it('[ARCH-13.4] 이력 문구 — 단계별 승인 · 반려(rules daIds · bizIds가 ‘승인’으로 찾는다), 그 밖은 단계 무관', () => {
    expect(apprActLabel('da', 'approve')).toBe('DA 승인');
    expect(apprActLabel('biz', 'approve')).toBe('업무 검토 승인');
    expect(apprActLabel('final', 'approve')).toBe('최종 승인');
    expect(apprActLabel('final', 'reject')).toBe('최종 반려');
    expect(apprActLabel(undefined, 'reject')).toBe('DA 반려');
    expect(apprActLabel('da', 'reject_items')).toBe('항목 반려');
    expect(apprActLabel('final', 'withdraw')).toBe('회수');
    expect(apprActLabel('final', 'recheck_fail')).toBe('재검사 실패');
    for (const act of APPR_ACTS.filter((a) => a !== 'approve')) expect(apprActLabel('da', act)).not.toMatch(/승인/);
    // 서버 이력 act 중 attach_final만 ‘승인’이 들어간다(목업 903줄) — rules daIds가 ‘단계 추가’로 거른다
    expect(apprActLabel('biz', 'biz_unassigned')).not.toMatch(/승인/);
  });

  it('[F-438][FB-7][R-02] 서버가 남기는 이력 act는 사용자 요청 행위와 나뉜다 — 전이표 · 요청 act에 없다', () => {
    expect(APPR_SYS_ACTS).toEqual(['attach_final', 'biz_unassigned']);
    expect(APPR_HIST_ACTS).toEqual([...APPR_ACTS, ...APPR_SYS_ACTS]);
    for (const a of APPR_SYS_ACTS) expect((APPR_ACTS as readonly string[]).includes(a), a).toBe(false);
  });

  it('[F-438][R-02] attach_final 문구 = 목업 903줄(단계와 상관없음)', () => {
    expect(apprActLabel('da', 'attach_final')).toBe('자기 승인 — 최종 승인 단계 추가');
    expect(apprActLabel(undefined, 'attach_final')).toBe('자기 승인 — 최종 승인 단계 추가');
  });

  it('[FB-7] biz_unassigned 문구 = 목업 910줄', () => {
    expect(apprActLabel('biz', 'biz_unassigned')).toBe('업무 검토 담당자 없음 — 할당 필요');
  });

  it('[ARCH-13.4] 문서 key — 모델 = 영역마다, 사전 = 바구니마다 · 기본 정책', () => {
    expect(apprDocKey({ type: 'model', area: 'e_hr' })).toBe('model:e_hr');
    expect(apprDocKey({ type: 'dict', basket: 'dr1' })).toBe('dict:dr1');
    expect(DEFAULT_APPROVAL_POLICY).toEqual({ ver: 0, finalDict: true, selfAppr: true });
  });

  it('[ARCH-13.5] outbox 재시도 지연 — 30초 × 2^(n−1), 최대 1시간 · 상한 5회', () => {
    expect([0, 1, 2, 3, 4, 7, 8, 30].map(outboxRetryDelaySec)).toEqual([30, 30, 60, 120, 240, 1920, 3600, 3600]);
    expect(OUTBOX_MAX_ATTEMPTS).toBe(5);
  });
});
