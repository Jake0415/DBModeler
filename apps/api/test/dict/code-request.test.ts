import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type CheckItem } from '@neodb/domain';
import { runChecks, toCheckItem, visibleCtxItem, type CheckEnv } from '../../src/dict/dict-check.ctx.js';
import { parseCheckRequest } from '../../src/dict/dict-check.input.js';
import { changeSet, pickAfter } from '../../src/approvals/apply.sql.js';
import { itemCheckInputs, type ApplyFacts, type RecheckItem } from '../../src/approvals/apply-recheck.js';
import { codeLookupOf } from '../../src/dict/code-groups.js';

// T-P3-902 — 표준코드 · 코드값 신청의 서버 판정(신청 검사 · 반영이 같은 값)
type J = Record<string, unknown>;
const D = (name: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id: `D-${name}`, kind: 'domain', name, abbr: '', ver: 1, status: 'active', ...o });
const env = (orig?: CheckItem, dict: CheckDictEntry[] = []): CheckEnv => ({ ctx: { dict, open: [], policy: defaultCheckPolicy() }, common: new Set(), orig: new Map(orig ? [[`code:${orig.id}`, orig]] : []) });
const vals = [{ value: '01', meaning: '접수' }];
const add = (after: J, dom?: string) => toCheckItem({ key: 'c', kind: 'code', op: 'add', name: '상태코드', abbr: 'STAT_CD', ...(dom ? { dom } : {}), after: { values: vals, ...after } });
const chg = (after: J) => toCheckItem({ key: 'c', kind: 'code', op: 'change', itemId: 'C-1', name: '상태코드', abbr: 'STAT_CD', after });
const blocks = (it: ReturnType<typeof toCheckItem>, e: CheckEnv) => runChecks([it], e)[0]!.problems.filter((p) => p.lvl === 'block').map((p) => `${p.f}:${p.msg}`);
const orig = (o: Partial<CheckItem>): CheckItem => ({ kind: 'code', id: 'C-1', op: 'change', name: '상태코드', abbr: 'STAT_CD', vals: [{ v: '01', nm: '접수' }], ...o });
const NO_SPEC = 'dom:도메인도 자체 규격(타입 · 길이)도 없음 — 도메인을 고르거나 자체 규격을 정하세요';

describe('[MD-31] 코드값 신청 값 — rules codeValuesFrom 하나로 읽는다', () => {
  it('[MD-31] 앞자리 0 · 미사용 상태 · 상위 값 · 유효기간(칸이 있을 때만)', () => {
    expect(pickAfter('code', { values: [{ value: ' 007 ', meaning: '하나' }, { value: '1', meaning: '둘', sort: 9, parentValue: '007', status: 'retired', validTo: null }] }).values).toEqual([
      { value: '007', meaning: '하나', sort: 1, parentValue: null, status: 'active' }, { value: '1', meaning: '둘', sort: 9, parentValue: '007', status: 'retired', validTo: null },
    ]);
  });
  it('[MD-31] 모양이 틀린 값은 values 형식 오류', () => {
    for (const bad of [{ value: 1, meaning: 'x' }, { value: '1', meaning: 'x', status: '미사용' }, { value: '1', meaning: 'x', sort: -1 }, { value: '1', meaning: 'x', validFrom: '2026-02-30' }])
      expect(pickAfter('code', { values: [bad] }).problems, JSON.stringify(bad)).toEqual(['values']);
  });
  it('[MD-31] 검사도 상위 값을 본다 — 순환 · 목록에 없는 상위 값', () => {
    const it0 = add({ ownType: 'CHAR', ownLength: 1, values: [{ value: 'A', meaning: '가', parentValue: 'B' }, { value: 'B', meaning: '나', parentValue: 'A' }, { value: 'C', meaning: '다', parentValue: 'Z' }] });
    expect(it0.vals![0]).toEqual({ v: 'A', nm: '가', parent: 'B' });
    expect(blocks(it0, env())).toEqual(['vals:상위 값이 목록에 없음: C → Z', 'vals:계층 순환: A → B → A']);
  });
});

describe('[MD-30] 도메인 · 자체 규격', () => {
  it('[MD-30] 신규 — 둘 다 없으면 막음(rules 경고를 서버가 올린다), 하나면 통과', () => {
    expect(blocks(add({}), env())).toEqual([NO_SPEC]);
    expect(blocks(add({ ownType: 'CHAR', ownLength: 2 }), env())).toEqual([]);
    expect(blocks(add({}, '코드C2'), env(undefined, [D('코드C2')]))).toEqual([]);
    expect(blocks(add({ ownType: 'CHAR', ownLength: 2 }, '코드C2'), env(undefined, [D('코드C2')]))).toEqual(['dom:도메인을 고르면 자체 규격은 비우세요']);
  });
  it('[MD-30] 이미 저장된 옛 코드(규격 없음) — 설명 · 코드값 변경은 막지 않고, 규격 칸을 건드리면 막는다', () => {
    const e = env(orig({}));
    expect(blocks(chg({ description: '설명' }), e)).toEqual([]);
    expect(blocks(chg({ values: vals }), e)).toEqual([]);
    expect(blocks(chg({ ownType: null, ownLength: null }), e)).toEqual([NO_SPEC]);
    expect(blocks(chg({ dom: '' }), env(orig({ dom: '코드C2' }), [D('코드C2')]))).toEqual([NO_SPEC]);
  });
  it('[MD-30] 변경 — 도메인을 고르면 원본 자체 규격은 비워지고, 도메인을 비우고 자체 규격으로 바꿀 수 있다', () => {
    const dict = [D('코드C2')];
    expect(blocks(chg({ dom: '코드C2' }), env(orig({ ownType: 'CHAR', ownLength: 2 }), dict))).toEqual([]);
    expect(blocks(chg({ dom: '', ownType: 'CHAR', ownLength: 2 }), env(orig({ dom: '코드C2' }), dict))).toEqual([]);
    expect(blocks(chg({ ownType: 'CHAR', ownLength: 2 }), env(orig({ dom: '코드C2' }), dict))).toEqual(['dom:도메인을 고르면 자체 규격은 비우세요']);
    const fin = { nameAbbr: null, missingWords: [] };
    expect(changeSet('code', { dom: '코드C2' }, fin, { domainId: 'D-1', wordIds: [] })).toEqual({ domainId: 'D-1', ownType: null, ownLength: null });
    expect(changeSet('code', { dom: null, ownType: 'CHAR', ownLength: 2 }, fin, { domainId: null, wordIds: [] })).toEqual({ domainId: null, ownType: 'CHAR', ownLength: 2 });
    // 용어의 빈 도메인은 그대로 둔다(도메인 필수)
    expect(changeSet('term', { dom: '' }, fin, { domainId: null, wordIds: [] })).toEqual({});
  });
  it('[MD-30] 반영 재검사 입력도 ‘도메인 비움’을 잃지 않는다(신청 검사와 같은 판정)', () => {
    const it0: RecheckItem = { key: 'c', seq: 1, kind: 'code', op: 'change', itemId: 'C-1', itemVer: 1, name: '상태코드', abbr: 'STAT_CD', after: { dom: '', ownType: 'CHAR', ownLength: 2 } };
    const f: ApplyFacts = { current: new Map(), liveDup: new Map(), words: new Map(), domains: new Map(), dependents: new Map() };
    const [input] = itemCheckInputs([it0], new Map([['c', { nameAbbr: null, missingWords: [] }]]), f);
    expect(blocks(toCheckItem({ ...input!, kind: 'code', itemId: 'C-1' }), env(orig({ dom: '코드C2' }), [D('코드C2')]))).toEqual([]);
  });
});

describe('[MD-31] 규격 검사 — 도메인 타입 · 길이 · 허용값', () => {
  it('[MD-31] VARCHAR 도메인은 길이까지, 허용값 밖은 막음', () => {
    const dict = [D('상태V3', { dataType: 'VARCHAR', length: 3, allowed: '01:접수,02:완료' })];
    const run = (value: string) => blocks(add({ values: [{ value, meaning: '이름' }] }, '상태V3'), env(undefined, dict));
    expect(run('01')).toEqual([]);
    expect(run('09')).toEqual(['vals:도메인 상태V3 허용값에 없는 값: 09']);
  });
  it('[MD-31] 코드값 · 규격을 바꾸는 변경은 목록 전체를 다시 검사한다 — 원본에 같은 위반이 있어도 막는다', () => {
    const e = env(orig({ ownType: 'CHAR', ownLength: 2, vals: [{ v: '1', nm: '하나' }] }));
    expect(blocks(chg({ values: [{ value: '3', meaning: '셋' }] }), e)).toEqual(['vals:자체 규격 CHAR(2) 길이 2자와 다른 값: 3']);
    expect(blocks(chg({ description: '설명' }), e)).toEqual([]);
  });
});

describe('미리 검사 · 검사 문맥의 코드 칸', () => {
  const one = (o: J) => parseCheckRequest({ items: [{ key: 'c', kind: 'code', name: '상태코드', ...o }] }).items[0]!;
  it('[MD-30] 미리 검사 요청 — 자체 규격 · 상위 값을 받고, 모르는 값은 거절', () => {
    expect(one({ ownType: 'CHAR', ownLength: 2, vals: [{ v: '1', nm: '하나', parent: null }] })).toMatchObject({ ownType: 'CHAR', ownLength: 2 });
    expect(one({ ownType: null, ownLength: null })).toMatchObject({ ownType: null });
    for (const bad of [{ ownType: 'CLOB' }, { ownLength: 0 }, { ownLength: 4001 }, { ownLength: '2' }, { vals: [{ v: '1', nm: '하나', parent: 3 }] }]) expect(() => one(bad), JSON.stringify(bad)).toThrow();
  });
  it('[MD-30] 미리 검사도 같은 변경 판정(chg) — 도메인을 고르면 원본 자체 규격을 비운 것으로 본다', () => {
    const it0 = one({ op: 'change', id: 'C-1', abbr: 'STAT_CD', dom: '코드C2', chg: ['dom'] });
    expect(blocks(it0, env(orig({ ownType: 'CHAR', ownLength: 2 }), [D('코드C2')]))).toEqual([]);
  });
  it('[MD-30] 볼 수 있는 결재 중 항목에 자체 규격을 싣는다', () => {
    expect(visibleCtxItem(add({ ownType: 'CHAR', ownLength: 2 }))).toMatchObject({ ownType: 'CHAR', ownLength: 2, vals: [{ v: '01', nm: '접수' }] });
  });
});

describe('[MD-32] 모델 검증의 코드 그룹 찾기', () => {
  it('[MD-32] 코드 · 도메인(id · 이름) · 용어의 지금 도메인, 없으면 null', () => {
    const look = codeLookupOf({
      codes: [{ id: 'C-1', name: '상태코드', status: 'active', domainId: 'D-1', domainName: '코드C2' }],
      domains: [{ id: 'D-1', name: '코드C2' }], terms: [{ id: 'T-1', domainId: 'D-1', domainName: '코드C2' }],
    });
    expect(look.code('C-1')?.name).toBe('상태코드');
    expect([look.domain('D-1'), look.domain('코드C2'), look.term('T-1')]).toEqual(Array(3).fill({ id: 'D-1', name: '코드C2' }));
    expect([look.code('x'), look.domain('x'), look.term('x')]).toEqual([null, null, null]);
  });
});
