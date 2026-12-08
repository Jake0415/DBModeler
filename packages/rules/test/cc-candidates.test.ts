import { describe, expect, it } from 'vitest';
import { ccCandidatesOf } from '@neodb/rules';

/** T-P2-602a2 — 모델러용 참조자 후보(model.html 1495 ~ 1502줄 · BH-model-353 · 354). 최소 칸만(id · 이름 · 역할), 기본값 = 나를 뺀 기관 담당자 한 명 */
const U = (id: string, roles: string[], status: 'active' | 'stopped' | 'locked' = 'active') => ({ id, name: `이름-${id}`, roles, status, email: `${id}@x`, systems: ['ERP'] });

describe('ccCandidatesOf', () => {
  it('[BH-model-353][F-455] 후보 = 나를 뺀 사용자(사용 중지 제외) · 칸은 id · name · roles만 · 기본값 owner 1명', () => {
    const r = ccCandidatesOf([U('tmod', ['modeler']), U('town', ['owner']), U('town2', ['owner']), U('tda', ['da']), U('tstop', ['modeler'], 'stopped'), U('tlock', ['biz'], 'locked')], 'tmod');
    expect(r.items).toEqual([
      { id: 'town', name: '이름-town', roles: ['owner'] },
      { id: 'town2', name: '이름-town2', roles: ['owner'] },
      { id: 'tda', name: '이름-tda', roles: ['da'] },
      { id: 'tlock', name: '이름-tlock', roles: ['biz'] },
    ]);
    expect(r.defaultIds).toEqual(['town']);
    for (const it2 of r.items) expect(Object.keys(it2).sort()).toEqual(['id', 'name', 'roles']);
  });

  it('[BH-model-354] 기관 담당자가 나뿐이거나 없으면 기본값 없음(빈 배열 — 화면 ‘없음’) · 고를 사람이 없으면 items 빈 배열(버튼 비활성)', () => {
    expect(ccCandidatesOf([U('town', ['owner', 'modeler']), U('tda', ['da'])], 'town')).toEqual({ items: [{ id: 'tda', name: '이름-tda', roles: ['da'] }], defaultIds: [] });
    expect(ccCandidatesOf([U('tmod', ['modeler'])], 'tmod')).toEqual({ items: [], defaultIds: [] });
  });

  it('[BH-model-353] 기관 담당자가 사용 중지면 기본값으로 고르지 않는다', () => {
    expect(ccCandidatesOf([U('tmod', ['modeler']), U('town', ['owner'], 'stopped')], 'tmod').defaultIds).toEqual([]);
  });
});
