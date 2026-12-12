import { describe, expect, it } from 'vitest';
import { COMMON_CODE_ORG_MAX, COMMON_CODE_ORG_NONE, COMMON_CODE_PARTS, DICT_SEARCH_MATCH, TEST_ACCOUNTS, type Actor } from '@neodb/domain';
import {
  COMMON_CODE_RULE, DICT_SEARCH_MATCH_RULE, canUser, checkBaseFrom, commonCodeSummary, listMatchName, parseCommonCodeFilters, parseSearchFilters, planSearch, rulesCtxFrom,
} from '../src/index.js';

/** T-P4-001 — 공통표준 코드 목록 질의(F-1262) · worker 판정 문맥 조립 공용화(F-999) */
describe('T-P4-001 공통표준 코드 목록 질의(F-1262)', () => {
  it('공통 코드 목록 숫자 · 값은 domain 사본과 같다', () => {
    expect(COMMON_CODE_RULE).toEqual({ orgNone: COMMON_CODE_ORG_NONE, orgMax: COMMON_CODE_ORG_MAX, parts: COMMON_CODE_PARTS });
  });
  it('[BH-std-common-005] match=list는 공통 행정표준코드 목록(kind=code · src=common)에만 — 다른 조합은 VALIDATION_FORMAT field match', () => {
    expect(DICT_SEARCH_MATCH_RULE).toEqual(DICT_SEARCH_MATCH);
    expect(parseSearchFilters({ kind: 'code', src: 'common', match: 'list' })).toEqual({ ok: true, kind: 'code', src: 'common', match: 'list' });
    expect(parseSearchFilters({ kind: 'code', src: 'org', match: 'list' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'match' });
    expect(parseSearchFilters({ match: 'list' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'match' });
    // 서버 계획은 목록 전체(SQL 검색 갈래 없음) — 칸별 일치는 listMatchName으로 거른다
    expect(planSearch('가족', { match: 'list' })).toEqual({ mode: 'all', countCap: null });
  });
  it('[BH-std-common-006][BH-std-common-007] org · part — 공통 코드 목록에서만, 꼴이 틀리면 VALIDATION_FORMAT', () => {
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common' })).toEqual({ ok: true, org: null, part: null });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common', org: '행정안전부', part: 'p' })).toEqual({ ok: true, org: '행정안전부', part: 'p' });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common', org: '-', part: 'f' })).toEqual({ ok: true, org: '-', part: 'f' });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common', org: '', part: '' })).toEqual({ ok: true, org: null, part: null });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common', part: 'x' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'part' });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'common', org: 'ㄱ'.repeat(101) })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'org' });
    expect(parseCommonCodeFilters({ kind: 'term', src: 'common', org: '행정안전부' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'org' });
    expect(parseCommonCodeFilters({ kind: 'code', src: 'all', part: 'p' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'part' });
  });
  it('[BH-std-common-005] 칸별 일치(목업 listMatch name 갈래) — 초성 · 여러 단어 · 띄어쓰기 무시 · 한 단어는 한 칸 안에서', () => {
    const f = ['가족관계코드', 'FMLY_REL_CD', '행정안전부', '가족관계', 'FMLY_REL'];
    expect(listMatchName('', f)).toBe(true);
    expect(listMatchName('가족', f)).toBe(true);
    expect(listMatchName('ㄱㅈㄱㄱ', f)).toBe(true);
    expect(listMatchName('ㅎㅈㅇ', f)).toBe(true);
    expect(listMatchName('관계', f)).toBe(false); // 한 단어 2글자 이하는 앞 두 칸(코드명 · 영문)의 앞부분만
    expect(listMatchName('관계코', f)).toBe(true);
    expect(listMatchName('fmly rel', f)).toBe(true);
    expect(listMatchName('가족 관계', f)).toBe(true); // 붙여 쓴 검색어
    expect(listMatchName('가족 안전', f)).toBe(true); // 단어마다 다른 칸
    expect(listMatchName('가족안 전부', f)).toBe(false);
    expect(listMatchName('ＦＭＬＹ', f)).toBe(true); // 전각 → 반각
    expect(listMatchName('행정 안전부', ['코드', 'CD', '행정 안전부'])).toBe(true);
  });
  it('[BH-std-common-008] 머리 집계 — 전체 기준 코드 수 · 원문 일부 · 전체 · 연결 용어 합 · 소관기관 가나다 순(표기 없음 맨 끝)', () => {
    const s = commonCodeSummary([
      { orgName: '행정안전부', partial: true, linkedTermCount: 3 },
      { orgName: '국토교통부', partial: false, linkedTermCount: 0 },
      { orgName: '', partial: false, linkedTermCount: 2 },
      { orgName: null, partial: true, linkedTermCount: 1 },
      { orgName: '행정안전부', partial: false, linkedTermCount: 4 },
    ]);
    expect(s).toEqual({
      codes: 5, partial: 2, full: 3, linkedTerms: 10,
      orgs: [{ org: '국토교통부', count: 1 }, { org: '행정안전부', count: 2 }, { org: null, count: 2 }],
    });
    expect(commonCodeSummary([])).toEqual({ codes: 0, partial: 0, full: 0, linkedTerms: 0, orgs: [] });
  });
});

describe('T-P4-001 판정 문맥 조립 공용화(F-999)', () => {
  const users: Actor[] = [TEST_ACCOUNTS.find((a) => a.roles.includes('modeler'))!, TEST_ACCOUNTS.find((a) => a.roles.includes('admin'))!].map((a) => ({
    id: a.id, name: a.name, roles: [...a.roles], systems: [...(a.systems ?? [])], areas: [], status: 'active', kind: a.kind ?? 'in',
  }) as Actor);
  it('rulesCtxFrom — 오늘 · 결재 정책(없으면 기본) · 시스템별 모델 최종 승인 · 영역 → 시스템', () => {
    const { ctx, users: byId } = rulesCtxFrom('2026-12-13', { policy: { ver: 3, finalDict: false, selfAppr: true }, systems: [{ code: 'ERP', finalModel: false }, { code: 'RQMS', finalModel: true }], areas: [{ id: 'a1', systemCode: 'ERP' }] }, users);
    expect(ctx.today).toBe('2026-12-13');
    expect(ctx.org).toEqual({ finalDict: false, selfAppr: true, finalModel: { ERP: false } });
    expect(ctx.systemOfArea('a1')).toBe('ERP');
    expect(ctx.systemOfArea('zz')).toBeNull();
    expect(ctx.users).toEqual(users);
    expect([...byId.keys()]).toEqual(users.map((u) => u.id));
    expect(canUser(ctx, byId.get(users[0]!.id), 'dict.view')).toBe(true);
    const none = rulesCtxFrom('2026-12-13', { policy: undefined, systems: [], areas: [] }, []);
    expect(none.ctx.org).toEqual({ finalDict: true, selfAppr: true, finalModel: {} });
  });
  it('checkBaseFrom — 단어 · 도메인 사전 항목, 분류 · 그룹 · 타입 · 시스템 이름(apps/api loadCheckBase · worker loadBase와 같은 모양)', () => {
    const b = checkBaseFrom({
      words: [{ id: 'W1', name: '고객', abbr: 'CUST', ver: 1, status: 'active', syn: ['손님'], forbid: [], isFormat: false, cls: null, eng: 'customer', description: '' },
        { id: 'W2', name: '번호', abbr: 'NO', ver: 2, status: 'active', syn: [], forbid: [], isFormat: true, cls: '번호', eng: '', description: '' }],
      domains: [{ id: 'D1', name: '번호V10', abbr: '', ver: 1, status: 'retired', description: '', dataType: 'VARCHAR', length: 10, allowed: '' }],
      classes: [{ id: 'C1', name: '번호', fw: '번호', group: 'G1', active: true }],
      groups: [{ id: 'G1', name: '식별', active: true }],
      types: [{ ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: 'common' }],
      systems: [{ code: 'ERP', name: '전사자원' }],
    });
    expect(b.dict).toEqual([
      { id: 'W1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active', syn: ['손님'], forbid: [], isFormat: false },
      { id: 'W2', kind: 'word', name: '번호', abbr: 'NO', ver: 2, status: 'active', syn: [], forbid: [], isFormat: true, cls: '번호' },
      { id: 'D1', kind: 'domain', name: '번호V10', abbr: '', ver: 1, status: 'retired', dataType: 'VARCHAR', length: 10, allowed: '' },
    ]);
    expect(b.classes).toEqual([{ id: 'C1', name: '번호', fw: '번호', group: 'G1', active: true }]);
    expect(b.groups).toEqual([{ id: 'G1', name: '식별', active: true }]);
    expect(b.types).toEqual([{ ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: 'common' }]);
    expect(b.sysName).toEqual({ ERP: '전사자원' });
  });
});
