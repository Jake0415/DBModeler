import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS } from '@neodb/domain';
import { actorOf, denyCodeOf, lookupDenyCode, matrixCtx, visibleSystems } from '../src/index.js';

// T-P2-401 수정 1 — 조회 범위 판정(15-rbac model.view · 29-rbac-r2 R-11 · 설계 §13.2): 목록은 거르고, 직접 조회는 403 · 404를 가른다.
const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx = matrixCtx(actors);
const who = (id: string) => {
  const u = actors.find((a) => a.id === id);
  if (!u) throw new Error(id);
  return u;
};

describe('[TP2401-02] visibleSystems — 목록 거르기', () => {
  it('[TP2401-02] 담당 시스템 범위(외주 모델러)는 담당 시스템만, 기관 전체 범위는 모두, 권한 없음 · 중지는 빈 목록 — 입력 순서를 지킨다', () => {
    expect(visibleSystems(ctx, who('tmod'), 'model.view', ['RQMS', 'ERP', 'HR'])).toEqual(['ERP']);
    expect(visibleSystems(ctx, who('tmodin'), 'model.view', ['RQMS', 'ERP', 'HR'])).toEqual(['RQMS', 'ERP', 'HR']);
    expect(visibleSystems(ctx, who('texp'), 'model.view', ['ERP'])).toEqual([]);
    expect(visibleSystems(ctx, who('tstop'), 'model.view', ['ERP'])).toEqual([]);
    expect(visibleSystems(ctx, undefined, 'model.view', ['ERP'])).toEqual([]);
  });
});

describe('[TP2401-02] lookupDenyCode — 직접 조회 응답 코드', () => {
  it('[TP2401-02] 있는 대상 — 범위 안이면 null, 범위 밖이면 FORBIDDEN_SCOPE(denyCodeOf와 같음)', () => {
    expect(lookupDenyCode(ctx, who('tmod'), 'model.view', { system: 'ERP' }, true)).toBeNull();
    expect(lookupDenyCode(ctx, who('tmod'), 'model.view', { system: 'RQMS' }, true)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, who('tadm'), 'model.view', { system: 'RQMS' }, true)).toBe(denyCodeOf(ctx, who('tadm'), 'model.view', { system: 'RQMS' }));
  });
  it('[TP2401-02] 없는 코드 — 담당 시스템 범위 계정에겐 범위 밖이라 FORBIDDEN_SCOPE(존재를 알리지 않음), 기관 전체 범위 계정은 NOT_FOUND, 역할 없음은 FORBIDDEN', () => {
    expect(lookupDenyCode(ctx, who('tmod'), 'model.view', { system: 'NOPE' }, false)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, who('taud'), 'model.view', { area: 'no-such-area' }, false)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, who('tmodin'), 'model.view', { system: 'NOPE' }, false)).toBe('NOT_FOUND');
    expect(lookupDenyCode(ctx, who('tadm'), 'model.view', { area: 'no-such-area' }, false)).toBe('NOT_FOUND');
    expect(lookupDenyCode(ctx, who('texp'), 'model.view', { system: 'NOPE' }, false)).toBe('FORBIDDEN');
    expect(lookupDenyCode(ctx, undefined, 'model.view', { system: 'ERP' }, true)).toBe('FORBIDDEN');
  });
  it('[TP2401-R01] 담당 코드인데 없음 → NOT_FOUND(범위 안), 담당 밖 코드인데 없음 → FORBIDDEN_SCOPE(범위 밖), 역할 · 상태 거부가 먼저', () => {
    expect(lookupDenyCode(ctx, who('tmod'), 'model.view', { system: 'ERP' }, false)).toBe('NOT_FOUND');
    expect(lookupDenyCode(ctx, who('taud'), 'model.view', { system: 'ERP' }, false)).toBe('NOT_FOUND');
    expect(lookupDenyCode(ctx, who('tmod'), 'model.view', { system: 'RQMS' }, false)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, who('tstop'), 'model.view', { system: 'ERP' }, false)).toBe('FORBIDDEN');
  });
});
