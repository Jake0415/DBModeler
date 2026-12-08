import { describe, expect, it } from 'vitest';
import { CC_CANDIDATES_MAX } from '@neodb/domain';
import { ccCandidatesOf } from '@neodb/rules';

/**
 * T-P2-602a2 — 모델러용 참조자 후보(model.html 1495 ~ 1502줄 · BH-model-353 · 354). 최소 칸만(id · 이름 · 역할), 기본값 = 나를 뺀 기관 담당자 한 명.
 * 수정 1(TP2602a2-05): 후보 공개 범위 = 그 영역 시스템 담당(inScope — 전체 담당 포함). 범위로 먼저 거른 뒤 이름순 · 상한 500명 · 기본값.
 */
const U = (id: string, roles: string[], status: 'active' | 'stopped' | 'locked' = 'active', systems: string[] = ['ERP']) => ({ id, name: `이름-${id}`, roles, status, email: `${id}@x`, systems });

describe('ccCandidatesOf', () => {
  it('[BH-model-353][F-455] 후보 = 나를 뺀 사용자(사용 중지 제외) · 칸은 id · name · roles만 · 이름순 · 기본값 owner 1명', () => {
    const r = ccCandidatesOf([U('tmod', ['modeler']), U('town', ['owner']), U('town2', ['owner']), U('tda', ['da']), U('tstop', ['modeler'], 'stopped'), U('tlock', ['biz'], 'locked')], 'tmod', 'ERP');
    expect(r.items).toEqual([
      { id: 'tda', name: '이름-tda', roles: ['da'] },
      { id: 'tlock', name: '이름-tlock', roles: ['biz'] },
      { id: 'town', name: '이름-town', roles: ['owner'] },
      { id: 'town2', name: '이름-town2', roles: ['owner'] },
    ]);
    expect(r.defaultIds).toEqual(['town']);
    for (const it2 of r.items) expect(Object.keys(it2).sort()).toEqual(['id', 'name', 'roles']);
  });

  it('[BH-model-354] 기관 담당자가 나뿐이거나 없으면 기본값 없음(빈 배열 — 화면 ‘없음’) · 고를 사람이 없으면 items 빈 배열(버튼 비활성)', () => {
    expect(ccCandidatesOf([U('town', ['owner', 'modeler']), U('tda', ['da'])], 'town', 'ERP')).toEqual({ items: [{ id: 'tda', name: '이름-tda', roles: ['da'] }], defaultIds: [] });
    expect(ccCandidatesOf([U('tmod', ['modeler'])], 'tmod', 'ERP')).toEqual({ items: [], defaultIds: [] });
  });

  it('[BH-model-353] 기관 담당자가 사용 중지면 기본값으로 고르지 않는다', () => {
    expect(ccCandidatesOf([U('tmod', ['modeler']), U('town', ['owner'], 'stopped')], 'tmod', 'ERP').defaultIds).toEqual([]);
  });

  it('[TP2602a2-05] 공개 범위 — 그 영역 시스템을 담당하지 않는 계정(다른 영역 전용)은 후보 · 기본값에 넣지 않는다 · 전체 담당은 넣는다', () => {
    const r = ccCandidatesOf(
      [U('tmod', ['modeler']), U('rq', ['modeler'], 'active', ['RQMS']), U('rqown', ['owner'], 'active', ['RQMS']), U('all', ['da'], 'active', ['전체']), U('none', ['biz'], 'active', [])],
      'tmod',
      'ERP',
    );
    expect(r.items.map((u) => u.id)).toEqual(['all']);
    expect(r.defaultIds).toEqual([]);
    expect(JSON.stringify(r)).not.toMatch(/rq|none/);
  });

  it('[TP2602a2-05] 범위로 먼저 거른 뒤 이름순 · 상한 500명(CC_CANDIDATES_MAX) · 기본값은 그 안의 첫 기관 담당자', () => {
    expect(CC_CANDIDATES_MAX).toBe(500);
    // 600명 중 절반은 다른 영역 전용 — 범위로 먼저 거르면 300 + 기관 담당 2명 = 302명(상한 안)
    const many = Array.from({ length: 600 }, (_, i) => ({ ...U(`u${i}`, ['modeler'], 'active', i % 2 ? ['RQMS'] : ['ERP']), name: `사용자${String(599 - i).padStart(3, '0')}` }));
    const r = ccCandidatesOf([...many, { ...U('o2', ['owner']), name: '하기관' }, { ...U('o1', ['owner']), name: '가기관' }], 'tmod', 'ERP');
    expect(r.items).toHaveLength(302);
    expect(r.items[0]!.name).toBe('가기관');
    expect(r.items.at(-1)!.name).toBe('하기관');
    expect(r.defaultIds).toEqual(['o1']);
    // 범위 안이 500명을 넘으면 이름순 앞 500명
    const big = Array.from({ length: 700 }, (_, i) => ({ ...U(`v${i}`, ['modeler']), name: `가${String(i).padStart(3, '0')}` }));
    const r2 = ccCandidatesOf([...big, { ...U('own', ['owner']), name: '나기관' }], 'tmod', 'ERP');
    expect(r2.items).toHaveLength(CC_CANDIDATES_MAX);
    expect(r2.items.every((u) => u.name.startsWith('가'))).toBe(true);
    expect(r2.items[0]!.name).toBe('가000');
  });
});
