import { describe, expect, it } from 'vitest';
import { MODEL_VERSION_STATES } from '@neodb/domain';
import { MODEL_VERSION_TRANSITIONS, canVersionTransition, nextModelVersion, versionTransition } from '@neodb/rules';

// T-P2-401 모델 버전 상태(설계 §4.2 model.model_versions · §13.4 반려 · 회수되면 edit로) — RP-R01 중 ‘서버 저장 기본 · 버전 상태’ 부분
describe('모델 버전 상태 전이', () => {
  it('[RP-R01] 허용 전이 표 — edit → review(확정 신청) · review → edit(반려 · 회수) · review → confirmed(최종 승인)', () => {
    expect(MODEL_VERSION_STATES).toEqual(['edit', 'review', 'confirmed']);
    expect(MODEL_VERSION_TRANSITIONS.map((t) => `${t.from}-${t.act}->${t.to}`)).toEqual([
      'edit-submit->review',
      'review-reject->edit',
      'review-withdraw->edit',
      'review-confirm->confirmed',
    ]);
    expect(versionTransition('edit', 'submit')).toEqual({ ok: true, to: 'review' });
    expect(versionTransition('review', 'reject')).toEqual({ ok: true, to: 'edit' });
    expect(versionTransition('review', 'withdraw')).toEqual({ ok: true, to: 'edit' });
    expect(versionTransition('review', 'confirm')).toEqual({ ok: true, to: 'confirmed' });
  });

  it('[RP-R01] 거부 — 확정본은 직접 edit로 못 돌아간다 · edit에서 바로 확정 불가 · 같은 상태 신청 반복 불가', () => {
    expect(canVersionTransition('confirmed', 'edit')).toBe(false);
    expect(canVersionTransition('edit', 'confirmed')).toBe(false);
    expect(canVersionTransition('review', 'review')).toBe(false);
    expect(canVersionTransition('edit', 'review')).toBe(true);
    for (const act of ['submit', 'reject', 'withdraw', 'confirm'] as const) {
      const r = versionTransition('confirmed', act);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('CONFIRMED_IMMUTABLE');
    }
    const a = versionTransition('edit', 'confirm');
    expect(a).toEqual({ ok: false, reason: 'NOT_ALLOWED' });
    expect(versionTransition('review', 'submit')).toEqual({ ok: false, reason: 'NOT_ALLOWED' });
    expect(versionTransition('edit', 'reject')).toEqual({ ok: false, reason: 'NOT_ALLOWED' });
  });

  it('[RP-R01] 다음 버전 — 확정 뒤에만 ver+1 · edit · base_ver = 확정 ver, 확정 전이면 거부', () => {
    expect(nextModelVersion({ ver: 1, state: 'confirmed' })).toEqual({ ok: true, ver: 2, state: 'edit', baseVer: 1 });
    expect(nextModelVersion({ ver: 3, state: 'edit' })).toEqual({ ok: false, reason: 'NOT_CONFIRMED' });
    expect(nextModelVersion({ ver: 3, state: 'review' })).toEqual({ ok: false, reason: 'NOT_CONFIRMED' });
  });
});
