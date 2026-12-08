import { describe, expect, it } from 'vitest';
import { MODEL_VERSION_STATES } from '@neodb/domain';
import { MODEL_VERSION_TRANSITIONS, canVersionTransition, nextModelVersion, versionTransition, startNextModelVersion } from '@neodb/rules';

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

describe('다음 작업 버전 시작(T-P2-602a2 — modelVersionsStartNext)', () => {
  it('[BH-model-060][CX9-04] 최신이 기대한 확정본이면 만든다 — ver + 1 · baseVer · edit(nextModelVersion 그대로)', () => {
    expect(startNextModelVersion({ ver: 3, state: 'confirmed', baseVer: 2 }, 3)).toEqual({ kind: 'create', ver: 4, state: 'edit', baseVer: 3 });
  });
  it('[BH-model-061][CX9-04] 이미 열린 다음 버전(605 확정이 만든 edit 행 · 다른 탭 · 두 번 누름)은 그것을 돌려준다 — 멱등', () => {
    expect(startNextModelVersion({ ver: 4, state: 'edit', baseVer: 3 }, 3)).toEqual({ kind: 'open', ver: 4, state: 'edit', baseVer: 3 });
    expect(startNextModelVersion({ ver: 4, state: 'review', baseVer: 3 }, 3)).toEqual({ kind: 'open', ver: 4, state: 'review', baseVer: 3 });
  });
  it('[BH-model-062][CX9-04] 기대 버전이 틀림(그사이 더 확정됨 · 다른 기준의 작업 버전) → stale + 지금 최신 ver(409 CONFLICT_STATE detail.ver)', () => {
    expect(startNextModelVersion({ ver: 5, state: 'confirmed', baseVer: 4 }, 3)).toEqual({ kind: 'stale', ver: 5, state: 'confirmed' });
    expect(startNextModelVersion({ ver: 6, state: 'edit', baseVer: 5 }, 3)).toEqual({ kind: 'stale', ver: 6, state: 'edit' });
  });
  it('[BH-model-060] 확정 전(기대 버전이 아직 작업 · 결재 중) → not_confirmed(409 CONFLICT_STATE — rules NOT_CONFIRMED)', () => {
    expect(startNextModelVersion({ ver: 3, state: 'edit', baseVer: 2 }, 3)).toEqual({ kind: 'not_confirmed', ver: 3, state: 'edit' });
    expect(startNextModelVersion({ ver: 1, state: 'review', baseVer: null }, 1)).toEqual({ kind: 'not_confirmed', ver: 1, state: 'review' });
  });
});
