import { describe, expect, it } from 'vitest';
import { MODELER_CANDIDATES_MAX, type Actor } from '@neodb/domain';
import type { RulesCtx } from '@neodb/rules';
import { isModelerCandidate, modelerCandidatesOf, type ModelerCandidateInput } from '../../src/catalog/modeler-candidates.js';

// T-P2-G6F23 할 일 1(F-737) — 담당 모델러 후보 판정(조각 catalog areasListModelerCandidates 설명 그대로):
// stopped 아님 · 기한(until) 지나지 않음 · canUser(model.edit, { system }) 참 → 이름순(같으면 id) 앞 500명 · 넘으면 truncated. 칸 id · name · org만.
const ctx: RulesCtx = { today: '2026-12-09', systemOfArea: () => null } as unknown as RulesCtx;
const u = (id: string, o: Partial<Actor> & { org?: string } = {}): ModelerCandidateInput =>
  ({ id, name: o.name ?? `시험 ${id}`, roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'in', org: '데이터팀', ...o }) as ModelerCandidateInput;

describe('[T-P2-G6F23] 담당 모델러 후보(F-737)', () => {
  it('[F-737] model.edit · 담당 범위 · 사용 중 · 기한 안 계정만 — 권한 없음 · 범위 밖 · 중지 · 기한 지남 제외, 잠김 · 전체 범위 · 업무 담당자 포함', () => {
    const users = [
      u('mod', { name: '가모델러' }),
      u('all', { name: '나전체', systems: ['전체'] }),
      u('biz', { name: '다업무', roles: ['biz'] }),
      u('locked', { name: '라잠김', status: 'locked' as Actor['status'] }),
      u('today', { name: '마오늘까지', until: '2026-12-09' }),
      u('da', { name: '바DA', roles: ['da'] }),
      u('adm', { name: '사관리자', roles: ['admin'], systems: ['전체'] }),
      u('rqms', { name: '아다른시스템', systems: ['RQMS'] }),
      u('stop', { name: '자중지', status: 'stopped' }),
      u('exp', { name: '차기한지남', until: '2026-12-08' }),
    ];
    const r = modelerCandidatesOf(ctx, users, 'ERP');
    expect(r.items.map((x) => x.id)).toEqual(['mod', 'all', 'biz', 'locked', 'today']);
    expect(r.truncated).toBe(false);
    for (const id of ['da', 'adm', 'rqms', 'stop', 'exp']) expect(isModelerCandidate(ctx, users.find((x) => x.id === id), 'ERP'), id).toBe(false);
    expect(isModelerCandidate(ctx, undefined, 'ERP')).toBe(false);
    expect(isModelerCandidate(ctx, users[0], 'ERP')).toBe(true);
  });

  it('[F-737] 칸은 id · name · org만(org 없으면 빈 문자열) · 이름순, 같은 이름은 id순', () => {
    const r = modelerCandidatesOf(ctx, [u('b', { name: '같음' }), u('a', { name: '같음', org: undefined }), u('c', { name: '가' })], 'ERP');
    expect(r.items).toEqual([
      { id: 'c', name: '가', org: '데이터팀' },
      { id: 'a', name: '같음', org: '' },
      { id: 'b', name: '같음', org: '데이터팀' },
    ]);
  });

  it('[F-737] 500명을 넘으면 앞 500명 + truncated true, 꼭 500명이면 truncated false', () => {
    const many = Array.from({ length: MODELER_CANDIDATES_MAX + 1 }, (_, i) => u(`m${String(i).padStart(4, '0')}`, { name: `모델러${String(i).padStart(4, '0')}` }));
    const over = modelerCandidatesOf(ctx, many, 'ERP');
    expect(over.items).toHaveLength(MODELER_CANDIDATES_MAX);
    expect(over.truncated).toBe(true);
    expect(over.items.at(-1)!.id).toBe('m0499');
    const exact = modelerCandidatesOf(ctx, many.slice(0, MODELER_CANDIDATES_MAX), 'ERP');
    expect(exact.items).toHaveLength(MODELER_CANDIDATES_MAX);
    expect(exact.truncated).toBe(false);
  });
});
