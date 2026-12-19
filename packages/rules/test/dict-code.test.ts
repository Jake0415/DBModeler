import { describe, expect, it } from 'vitest';
import {
  attrCodeIdOf, checkPolicyBody, checkPolicyOf, codeGroupLevel, defaultCheckPolicy, defaultPolicyBody, policyBodyFrom, type CheckDictEntry, type CheckItem, type RuleLevel,
} from '@neodb/domain';
import {
  allowedValuesOf, checkItem, CODE_NO_SPEC_WHY, codeGroupCandidates, codeSpecOf, codeSupplementProblems, codeValueProblems, codeValuesDiff, codeValuesFrom, dictAfterProblems, classifyDictRow, dictBatchVerify,
  dictChangeFields, dictVerifySent, formatCodeLines, modelCheck, parseCodeLines, policyBodyHash, policyChanges, type CodeGroupRow, type DictCodeMeta, type DictPlanRow, type DictVerifyRow,
} from '@neodb/rules';

/** T-P3-901 — 표준코드 · 코드값 신청(MD-30 · 31 · 33) · 모델 컬럼 코드 그룹(MD-32) · 엑셀 일괄 왕복 확인 */
const D = (id: string, name: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'domain', name, abbr: '', ver: 1, status: 'active', ...o });
const DICT = [D('D1', '코드C2'), D('D2', '여부C1', { dataType: 'CHAR', length: 1, allowed: 'Y : 여(예), N : 부(아니요)' }), D('D3', '코드V10', { dataType: 'VARCHAR', length: 10 }), D('D4', '옛코드C2', { status: 'retired' })];
const code = (o: Partial<CheckItem>): CheckItem => ({ kind: 'code', op: 'add', name: '산출물유형', abbr: 'DLVRBL_TY', vals: [{ v: '01', nm: '문서' }], ...o });
const probs = (o: Partial<CheckItem>) => checkItem(code(o), { dict: DICT }).map((p) => `${p.lvl} ${p.f} ${p.msg}`);

describe('코드 신청 — 도메인 · 자체 규격 · 적용 범위(MD-30)', () => {
  it('[MD-30] 도메인 또는 자체 규격 — 둘 다 없으면 경고, 둘 다 있거나 반쪽이면 막음', () => {
    expect(probs({ dom: '코드C2' })).toEqual([]);
    expect(probs({ ownType: 'CHAR', ownLength: 2 })).toEqual([]);
    expect(probs({})).toEqual(['warn dom 도메인도 자체 규격(타입 · 길이)도 없음 — 코드값 길이를 검사하지 않음']);
    expect(probs({ dom: '코드C2', ownType: 'CHAR', ownLength: 2 })).toEqual(['block dom 도메인을 고르면 자체 규격은 비우세요']);
    expect(probs({ ownType: 'CHAR' })).toEqual(['block dom 자체 규격은 타입과 길이를 함께 정하세요']);
    expect(probs({ ownLength: 2 })).toEqual(['block dom 자체 규격은 타입과 길이를 함께 정하세요']);
  });
  it('[MD-30] 변경은 규격이 없어도 경고하지 않는다(옛 코드)', () => {
    expect(checkItem(code({ op: 'change', id: 'C1' }), { dict: DICT, self: 'C1' })).toEqual([]);
  });
  it('[MD-30] 사전에 없는 · 사용 중지한 도메인은 신청에서 막는다 — 같이 작성 중인 새 도메인은 된다', () => {
    expect(probs({ dom: '없음C2' })).toEqual([`block dom 도메인 '없음C2'이 사전에 없음`]);
    expect(probs({ dom: '옛코드C2' })).toEqual([`block dom 도메인 '옛코드C2'이 사전에 없음`]);
    expect(checkItem(code({ dom: '새코드C2' }), { dict: DICT, batch: [{ kind: 'domain', name: '새코드C2' }] })).toEqual([]);
  });
  it('[MD-30] 공통이면 대상 시스템 금지 · 시스템이면 필수', () => {
    expect(probs({ dom: '코드C2', codeScope: 'common', sys: 'ERP' }).join()).toContain('block scope');
    expect(probs({ dom: '코드C2', codeScope: 'system' }).join()).toContain('block scope');
    expect(probs({ dom: '코드C2', codeScope: 'system', sys: 'ERP' })).toEqual([]);
  });
  it('[MD-30] 신청 값 칸 — 자체 규격의 형식', () => {
    expect(dictAfterProblems('code', { ownType: 'VARCHAR', ownLength: 10 })).toEqual([]);
    expect(dictAfterProblems('code', { ownType: null, ownLength: null })).toEqual([]);
    expect(dictAfterProblems('code', { ownType: 'BLOB', ownLength: 0 }).map((p) => p.field)).toEqual(['ownType', 'ownLength']);
    expect(dictAfterProblems('code', { ownLength: 4001 }).map((p) => p.field)).toEqual(['ownLength']);
  });
});

describe('코드값 검사(MD-31)', () => {
  const V = (...s: string[]) => s.map((x) => ({ v: x, nm: `이름${x}` }));
  const C2 = codeSpecOf({ dom: '코드C2' });
  it('[MD-31] 길이 — 도메인 이름 끝 숫자, CHAR는 꼭 맞게', () => {
    expect(codeValueProblems(V('01', '1', '003'), C2)).toEqual(['도메인 코드C2 길이 2자와 다른 값: 1, 003']);
    expect(codeValueProblems(V('01', '99'), C2)).toEqual([]);
  });
  it('[MD-31] 길이 — VARCHAR는 길이까지, NUMERIC은 숫자만', () => {
    expect(codeValueProblems(V('A', 'ABC', 'ABCD'), codeSpecOf({ ownType: 'VARCHAR', ownLength: 3 }))).toEqual(['자체 규격 VARCHAR(3) 길이 3자를 넘는 값: ABCD']);
    expect(codeValueProblems(V('1', '12', '123', 'A'), codeSpecOf({ ownType: 'NUMERIC', ownLength: 2 }))).toEqual(['자체 규격 NUMERIC(2)에 맞지 않는 값(숫자 2자리까지): 123, A']);
    expect(codeValueProblems(V('A'), codeSpecOf({ dom: '코드V10', domain: { dataType: 'VARCHAR', length: 10 } }))).toEqual([]);
  });
  it('[MD-31] 허용값 — 도메인의 값 목록에 없는 값', () => {
    expect(probs({ dom: '여부C1', vals: [{ v: 'Y', nm: '예' }, { v: 'X', nm: '모름' }] })).toEqual(['block vals 도메인 여부C1 허용값에 없는 값: X']);
    expect(allowedValuesOf('Y : 여(예), N : 부(아니요)')).toEqual(['Y', 'N']);
    expect(allowedValuesOf('01, 02')).toEqual(['01', '02']);
    for (const raw of ['', 'YYYY : 0001~9999', 'MM : 01~12, DD : 01~31', 'M(복수여권) S(단수여권)', '001 : 본인, 002 : 처 …', '영문대문자', '영문, 숫자', 'Y : 여, 예, N : 부']) expect(allowedValuesOf(raw), raw).toBeNull();
  });
  it('[MD-31] 허용값 — 길이가 제각각이어도 읽는다 · 길이 검사와 따로 · 길이를 몰라도 본다', () => {
    const spec = (o: object) => codeSpecOf({ dom: '상태V5', domain: { dataType: 'VARCHAR', length: 5, allowed: 'A : 가, BB : 나, CCC : 다', ...o } });
    expect(codeValueProblems(V('A', 'BB', 'CCC'), spec({}))).toEqual([]);
    expect(codeValueProblems(V('A', 'D', 'TOOLONG'), spec({}))).toEqual(['도메인 상태V5 길이 5자를 넘는 값: TOOLONG', '도메인 상태V5 허용값에 없는 값: D, TOOLONG']);
    expect(codeValueProblems(V('A', 'D'), codeSpecOf({ dom: '상태', domain: { dataType: 'VARCHAR', length: null, allowed: 'A : 가, BB : 나' } }))).toEqual(['도메인 상태 허용값에 없는 값: D']);
  });
  it('[MD-31] 중복 · 빈 값 · 이름 없음', () => {
    expect(codeValueProblems([{ v: '01', nm: '가' }, { v: '01', nm: '나' }, { v: '', nm: '다' }, { v: '02', nm: ' ' }], C2)).toEqual(['코드값 중복: 01', '값이 빈 코드값이 있음', '이름이 빈 코드값: 02']);
    expect(codeValueProblems([], C2)).toEqual(['코드값이 없음']);
  });
  it('[MD-31] 계층 — 없는 상위 값 · 순환', () => {
    const t = (v: string, parent?: string) => ({ v, nm: v, ...(parent ? { parent } : {}) });
    expect(codeValueProblems([t('A'), t('B', 'A'), t('C', 'B')], null)).toEqual([]);
    expect(codeValueProblems([t('A', 'Z')], null)).toEqual(['상위 값이 목록에 없음: A → Z']);
    expect(codeValueProblems([t('A', 'C'), t('B', 'A'), t('C', 'B'), t('D', 'D'), t('E', 'A')], null)).toEqual(['계층 순환: A → C → B → A', '계층 순환: D → D']);
  });
  it('[MD-31] 신청 값 values 읽기 — 앞자리 0 · 순서 · 미사용을 지킨다, 모양이 틀리면 몇 번째인지', () => {
    expect(codeValuesFrom([{ value: ' 01 ', meaning: ' 문서 ' }, { value: '02', meaning: '코드', sort: 9, parentValue: '01', status: 'retired' }])).toEqual({
      ok: true,
      values: [{ value: '01', meaning: '문서', sort: 1, parentValue: null, status: 'active' }, { value: '02', meaning: '코드', sort: 9, parentValue: '01', status: 'retired' }],
    });
    expect(codeValuesFrom([{ value: '01', meaning: 'x' }, { value: 1, meaning: 'x' }])).toEqual({ ok: false, index: 1 });
    expect(codeValuesFrom([{ value: '01', meaning: 'x', status: '미사용' }])).toEqual({ ok: false, index: 0 });
    expect(codeValuesFrom([{ value: '01', meaning: 'x', parentValue: 3 }])).toEqual({ ok: false, index: 0 });
    expect(codeValuesFrom([{ value: '01', meaning: 'x', sort: 2147483648 }])).toEqual({ ok: false, index: 0 });
    expect(codeValuesFrom('01')).toEqual({ ok: false, index: -1 });
  });
});

describe('코드값 줄 입력(MD-33)', () => {
  it('[MD-33] 값 이름 (미사용) ↔ 목록 왕복', () => {
    const r = parseCodeLines('01 문서\n\n 02 코드 값 (미사용)\n03');
    expect(r).toEqual({
      values: [
        { value: '01', meaning: '문서', sort: 1, parentValue: null, status: 'active' },
        { value: '02', meaning: '코드 값', sort: 2, parentValue: null, status: 'retired' },
        { value: '03', meaning: '', sort: 3, parentValue: null, status: 'active' },
      ],
      bad: [],
    });
    expect(formatCodeLines(r.values)).toBe('01 문서\n02 코드 값 (미사용)\n03');
  });
  it('[MD-33] 줄에 없는 칸(상위 값 · 유효기간)은 같은 값의 기존 행에서 지킨다', () => {
    const base = [{ value: '02', meaning: '옛', sort: 7, parentValue: '01', status: 'retired' as const, validFrom: '2026-01-01', validTo: null }];
    const r = parseCodeLines('01 문서\n02 코드', ' ', base).values;
    expect(r).toEqual([{ value: '01', meaning: '문서', sort: 1, parentValue: null, status: 'active' }, { value: '02', meaning: '코드', sort: 2, parentValue: '01', status: 'active', validFrom: '2026-01-01', validTo: null }]);
    expect(codeValuesFrom(r)).toEqual({ ok: true, values: r });
    expect(codeValuesFrom([{ value: '1', meaning: 'x', validTo: '내일' }])).toEqual({ ok: false, index: 0 });
    expect(codeValuesFrom([{ value: '1', meaning: 'x', validTo: '2026-02-30' }])).toEqual({ ok: false, index: 0 });
    expect(codeValuesDiff(base, [{ ...base[0]!, validTo: '2026-12-31' }])[0]!.kind).toBe('edit');
    expect(codeValuesDiff(base, [{ value: '02', meaning: '옛', sort: 7, parentValue: '01', status: 'retired' }])[0]!.kind).toBe('same');
  });
  it('[BH-std-common-014] 공통표준 보완은 값 : 이름 — 한 줄에 여럿도, 꼴이 아니면 bad', () => {
    expect(parseCodeLines('001 : 본인, 002 : 처\n003', ':')).toMatchObject({ values: [{ value: '001', meaning: '본인' }, { value: '002', meaning: '처' }], bad: ['003'] });
    expect(formatCodeLines([{ value: '1', meaning: '가', status: 'active' }], ':')).toBe('1 : 가');
  });
  it('[MD-33] 변경은 목록 전체의 전후 — 빠진 값은 사용 중지', () => {
    const v = (value: string, meaning: string, o = {}) => ({ value, meaning, sort: 1, parentValue: null, status: 'active' as const, ...o });
    const d = codeValuesDiff([v('01', '문서'), v('02', '코드'), v('03', '기타'), v('04', '옛', { status: 'retired' })], [v('01', '문서'), v('02', '코드값'), v('05', '새')]);
    expect(d.map((x) => [x.value, x.kind])).toEqual([['01', 'same'], ['02', 'edit'], ['05', 'add'], ['03', 'stop']]);
    expect(codeValuesDiff([v('01', '가')], [v('01', '가', { sort: 2 })])[0]!.kind).toBe('edit');
  });
  it('[MD-33] 변경 내역 — 코드값 목록을 글로 보인다(값이 같으면 나오지 않는다)', () => {
    const a = [{ value: '01', meaning: '문서', status: 'active' }, { value: '02', meaning: '코드', status: 'retired' }];
    expect(dictChangeFields({ values: a.slice(0, 1) }, { values: a })).toEqual([{ field: 'values', label: '코드값', before: '01 문서', after: '01 문서, 02 코드 (미사용)' }]);
    expect(dictChangeFields({ values: a }, { values: a })).toEqual([]);
    // 순서만 바뀐 것은 값이 바뀐 것처럼 보이지 않고 ‘순서’로 보인다
    expect(dictChangeFields({ values: a }, { values: [a[1], a[0]] })).toEqual([{ field: 'values', label: '코드값 순서', before: '01, 02', after: '02, 01' }]);
    const s = (x: number, y: number) => ({ values: [{ ...a[0], sort: x }, { ...a[1], sort: y }] });
    expect(dictChangeFields(s(1, 2), s(2, 1))).toEqual([{ field: 'values', label: '코드값 순서', before: '01, 02', after: '02, 01' }]);
    expect(dictChangeFields(s(1, 2), s(10, 20))).toEqual([]);
    expect(dictChangeFields({ ownType: null, ownLength: null }, { ownType: 'CHAR', ownLength: 2 }).map((x) => x.label)).toEqual(['자체 규격 타입', '자체 규격 길이']);
  });
  it('[BH-std-common-014] 보완 — 지금 값과 같으면 막고, 같은 값 검사를 쓴다', () => {
    const base = [{ value: '001', meaning: '본인', sort: 1, parentValue: null, status: 'active' as const }];
    const spec = codeSpecOf({ dom: '코드C3' });
    expect(codeSupplementProblems(base, base, spec)).toEqual(['지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요']);
    expect(codeSupplementProblems(base, [...base, { ...base[0]!, value: '02', meaning: '처' }], spec)).toEqual(['도메인 코드C3 길이 3자와 다른 값: 02']);
    expect(codeSupplementProblems(base, [...base, { ...base[0]!, value: '002', meaning: '처', sort: 2 }], spec)).toEqual([]);
  });
});

describe('엑셀 일괄의 코드값 검사 — 신청과 같은 규격 · 같은 함수(MD-31)', () => {
  const judge = (v: string, meta: Partial<DictCodeMeta>, nm = '이름') => {
    const j = classifyDictRow({ kind: 'code', n: 1, r: 2, values: { grp: '상태', v, nm, ord: '1' } }, { dict: [], codes: { 상태: { id: 'C1', len: null, vals: [], ...meta } } });
    return `${j.st} ${j.rule ?? ''} ${j.bad ?? ''} ${j.why}`;
  };
  it('[MD-31] VARCHAR 도메인 · 자체 규격 · 허용값', () => {
    const V5 = { dom: '상태V5', len: 5, dataType: 'VARCHAR', allowed: 'A : 가, BB : 나' };
    expect(judge('BB', V5)).toBe('new   새 코드값');
    expect(judge('C', V5)).toBe('err X-CHECK v 도메인 상태V5 허용값에 없는 값: C');
    expect(judge('ABCDEF', V5)).toBe('err CV-LEN v 도메인 상태V5 길이 5자를 넘는 값: ABCDEF');
    expect(judge('12', { ownType: 'NUMERIC', ownLength: 2 })).toBe('new   새 코드값');
    expect(judge('1A', { ownType: 'NUMERIC', ownLength: 2 })).toBe('err CV-LEN v 자체 규격 NUMERIC(2)에 맞지 않는 값(숫자 2자리까지): 1A');
    expect(judge('1', { dom: '코드C2', len: 2 })).toBe(`err CV-LEN v 코드값 '1'는 1자리 — 도메인 코드C2은 2자리`);
  });
  it('[MD-31] 빈 값 · 빈 이름도 검증에서 알린다(신청에서 막히기 전에)', () => {
    // 규격은 있는 코드(자체 규격) — 무규격 코드는 값 추가부터 막힌다(F-1205, 아래)
    const own = { ownType: 'VARCHAR', ownLength: 10 };
    expect(judge('', own)).toBe('err X-CHECK v 값이 빈 코드값이 있음');
    expect(judge('1', own, ' ')).toBe('err X-CHECK nm 이름이 빈 코드값: 1');
    expect(judge('', own, '')).toBe('err X-CHECK v 값이 빈 코드값이 있음');
    expect(judge('1', {})).toBe(`err X-CHECK grp ${CODE_NO_SPEC_WHY}`);
  });
  it('[MD-31] 허용값에 없는 값 + 빈 이름 — 알리는 오류(허용값)의 칸에 표시한다', () => {
    expect(judge('C', { dom: '상태V5', len: 5, dataType: 'VARCHAR', allowed: 'A : 가, BB : 나' }, '')).toBe('err X-CHECK v 도메인 상태V5 허용값에 없는 값: C');
  });
});

describe('모델 컬럼 코드 그룹(MD-32)', () => {
  const C = (id: string, name: string, o: Partial<CodeGroupRow> = {}): CodeGroupRow => ({ id, name, abbr: id, status: 'active', scope: 'common', targetSystem: null, domainId: null, domainName: null, ...o });
  const CODES = [C('C1', '상태', { domainId: 'D1', domainName: '코드C2' }), C('C2', '여부', { domainId: 'D2', domainName: '여부C1' }), C('C3', '가유형', { domainId: 'D1', domainName: '코드C2' }),
    C('C4', '옛것', { domainId: 'D1', domainName: '코드C2', status: 'retired' }), C('C5', '남의것', { domainId: 'D1', domainName: '코드C2', scope: 'system', targetSystem: 'HR' }), C('C6', '자체')];
  const ids = (o: Parameters<typeof codeGroupCandidates>[1]) => codeGroupCandidates(CODES, o).map((x) => `${x.id}:${x.match}`);

  it('[MD-32] 속성 칸 — 없음 · 빈 값 · 이상한 값은 연결 없음', () => {
    expect(attrCodeIdOf({ codeId: ' C1 ' })).toBe('C1');
    for (const a of [{}, { codeId: null }, { codeId: '' }, { codeId: 3 }, Object.create({ codeId: 'C1' }) as object]) expect(attrCodeIdOf(a)).toBeNull();
  });
  it('[MD-32] 후보 — 같은 도메인이 기본, 찾으면 나머지도 뒤에, 사용 중지 · 다른 시스템은 뺀다', () => {
    expect(ids({ domainId: 'D1', system: 'ERP' })).toEqual(['C3:domain', 'C1:domain']);
    expect(ids({ domainId: 'D1', system: 'HR' })).toEqual(['C3:domain', 'C5:domain', 'C1:domain']);
    expect(ids({ domainId: 'D1', termCodeId: 'C1', system: 'ERP' })).toEqual(['C1:domain', 'C3:domain']);
    expect(ids({ domainId: 'D1', termCodeId: 'C2', system: 'ERP' })).toEqual(['C3:domain', 'C1:domain', 'C2:term']);
    expect(ids({ domainId: 'D1', system: 'ERP', q: '자' })).toEqual(['C6:other']);
    expect(ids({ domainId: null, system: 'ERP' })).toEqual(['C3:other', 'C1:other', 'C2:other', 'C6:other']);
  });

  const model = (a: Record<string, unknown>) => ({ entities: [{ id: 'e', name: '고객', phys: 'TB', desc: '고객 정보를 담는다', attrs: [{ id: 'a', name: '상태', phys: 'ST', type: 'C', len: 2, scale: null, pk: true, nn: true, desc: '상태를 나타낸다', ...a }] }], relations: [] }) as never;
  const codes = { code: (id: string) => CODES.find((x) => x.id === id) ?? null, domain: (d: string) => DICT.find((x) => x.id === d || x.name === d) ?? null, term: (id: string) => (id === 'T1' ? { id: 'D2', name: '여부C1' } : null) };
  const pol = (lvl?: RuleLevel) => { const p = defaultCheckPolicy(); if (lvl) p.modelInput!.codeGroup = lvl; return p; };
  const found = (a: Record<string, unknown>, lvl?: RuleLevel) => modelCheck(model(a), { policy: pol(lvl), codes }).items.filter((x) => x.code.startsWith('code')).map((x) => `${x.grp} ${x.code} ${x.lvl} ${x.msg}`);

  it('[MD-32] 도메인이 다르면 경고(기본) · 검수 기준으로 막음 · 끔', () => {
    const bad = { dom: '여부C1', codeId: 'C1' };
    expect(found(bad)).toEqual(['std codeDom warn 용어와 코드 그룹의 도메인이 다름 — 속성 여부C1 · 코드 그룹 상태(코드C2)']);
    expect(found(bad, 'block')[0]).toContain(' block ');
    expect(found(bad, 'off')).toEqual([]);
  });
  it('[MD-32] 같은 도메인(id · 이름) · 연결 없음 · 도메인 없음 · 자체 규격 코드는 말하지 않는다', () => {
    for (const a of [{ dom: 'D1', codeId: 'C1' }, { dom: '코드C2', codeId: 'C1' }, { dom: '여부C1' }, { codeId: 'C1' }, { dom: '없는것', codeId: 'C1' }, { dom: '여부C1', codeId: 'C6' }]) expect(found(a), JSON.stringify(a)).toEqual([]);
    expect(modelCheck(model({ dom: '여부C1', codeId: 'C1' }), { policy: pol() }).items.filter((x) => x.code === 'codeDom')).toEqual([]);
  });
  it('[MD-32] 용어가 연결돼 있으면 컬럼의 dom이 아니라 용어의 지금 도메인을 본다', () => {
    expect(found({ term: 'T1', dom: '코드C2', codeId: 'C1' })).toEqual(['std codeDom warn 용어와 코드 그룹의 도메인이 다름 — 용어 여부C1 · 코드 그룹 상태(코드C2)']);
    expect(found({ term: 'T1', dom: '코드C2', codeId: 'C2' })).toEqual([]);
    expect(found({ term: 'T9', dom: '여부C1', codeId: 'C1' })).toEqual([]); // 사라진 용어는 attrGone이 알린다
    const m = { ...(model({ dom: '코드C2', codeId: 'C1' }) as object), extra: { attrs: { a: { term: 'T1' } } } } as never;
    expect(modelCheck(m, { policy: pol(), codes }).items.map((x) => x.code)).toContain('codeDom');
  });
  it('[MD-32] 사라진 · 사용 중지한 코드 그룹', () => {
    expect(found({ codeId: 'C9' })[0]).toMatch(/^std codeGone warn .*사전에 없음/);
    expect(found({ codeId: 'C4' })[0]).toMatch(/^std codeGone warn .*옛것.*사용 중지/);
  });
  it('[MD-32] 검수 기준 칸 — 없으면 경고, 기본 본문 · 지문은 그대로', () => {
    const P = (lvl: RuleLevel) => { const b = defaultPolicyBody(); b.modelInput.codeGroup = lvl; return b; };
    expect(codeGroupLevel(null)).toBe('warn');
    expect('codeGroup' in defaultPolicyBody().modelInput).toBe(false);
    expect(policyBodyHash(defaultPolicyBody())).toBe('92702648525a77a6a7b8b88b48a79f742cce9f39005b9297a1d2ab62916fdd82');
    expect(checkPolicyBody(P('block')).ok).toBe(true);
    expect(checkPolicyBody({ ...P('warn'), modelInput: { ...P('warn').modelInput, privacyEnc: 'off' } }).ok).toBe(true);
    expect(checkPolicyBody({ ...P('warn'), modelInput: { ...P('warn').modelInput, codeGroup: 'x' } })).toEqual({ ok: false, field: 'modelInput.codeGroup' });
    expect(policyBodyFrom(P('off')).modelInput.codeGroup).toBe('off');
    expect('codeGroup' in policyBodyFrom({ schemaVersion: 2, modelInput: { codeGroup: 'x' } }).modelInput).toBe(false);
    expect(codeGroupLevel(checkPolicyOf({ ver: 4, body: P('block') }))).toBe('block');
    expect(policyChanges(defaultPolicyBody(), P('block'))).toEqual([{ k: 'input', f: 'codeGroup', label: '모델 입력 · 코드 그룹 도메인 다름', from: '경고', to: '막음' }]);
  });
});

describe('엑셀 일괄 왕복 확인(MD-08)', () => {
  const plan = (n: number, st: DictPlanRow['st'], values: DictPlanRow['values'], o: Partial<DictPlanRow & { old: DictPlanRow['values'] | null }> = {}) => ({ n, r: n + 1, st, itemId: null, itemVer: null, curVer: null, values, choice: null, pick: null, unuseWhy: null, old: null, ...o });
  it('[MD-08] 견줄 행 — 신청해 반영된 행만, 그 행이 낸 칸만', () => {
    const v = { name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', desc: '' };
    const rows = [
      plan(1, 'new', v), plan(2, 'chg', v, { itemId: 'T2', old: { desc: '옛 설명' } }), plan(3, 'conflict', v, { itemId: 'T3', choice: 'file', old: { dom: '번호V10' } }),
      plan(4, 'missing', v, { r: null, itemId: 'T4', choice: 'unuse' }), plan(5, 'same', v), plan(6, 'conflict', v, { choice: 'keep' }), plan(7, 'err', v), plan(8, 'waitDiff', v), plan(9, 'new', v),
    ];
    const got = dictVerifySent('term', rows, new Set(['r2', 'r3', 'r4', 'rn4', 'r6', 'r7']));
    expect(got.map((x) => [x.key, x.retire, x.fields])).toEqual([['r2', false, ['name', 'dom', 'abbr']], ['r3', false, ['desc']], ['r4', false, ['dom']], ['rn4', true, []]]);
  });
  it('[MD-08] 코드값은 올린 값 한 줄만 — 코드 하나의 항목이 반영됐으면 그 코드의 올린 행 모두', () => {
    const rows = [plan(1, 'new', { grp: '상태', v: '03', nm: '완료', ord: '3' }), plan(2, 'chg', { grp: '상태', v: '01', nm: '접수', ord: '1' }, { old: { nm: '신청' } }), plan(3, 'same', { grp: '상태', v: '02', nm: '진행' }), plan(4, 'new', { grp: '반려됨', v: '1', nm: '가' })];
    expect(dictVerifySent('code', rows, new Set(['code:상태'])).map((x) => [x.n, x.key, x.fields])).toEqual([[1, 'code:상태', ['grp', 'v', 'nm', 'ord']], [2, 'code:상태', ['nm', 'ord']]]);
  });
  it('[MD-08] 코드값 — 함께 신청한 순서도 견준다(나중에 순서가 바뀌면 왕복 완료가 아니다), 내지 않은 순서는 보지 않는다', () => {
    const go = (ord: string | undefined, cur: string, o: Parameters<typeof plan>[3] = { old: { nm: '신청' } }) => {
      const values = { grp: '상태', v: '01', nm: '접수', ...(ord === undefined ? {} : { ord }) };
      const [s] = dictVerifySent('code', [plan(1, o.old ? 'chg' : 'new', values, o)], new Set(['code:상태']));
      return dictBatchVerify('code', [{ ...s!, current: { itemId: 'C1', retired: false, values: { ...values, ord: cur } } }]).rows.map((x) => x.why);
    };
    expect(go('1', '1')).toEqual([]);
    expect(go('1', '2')).toEqual(['반영본과 다름 — 순서: 반영본 1 · 현재 2']);
    expect(go('01', '1')).toEqual([]);
    // 비었거나 0 · 숫자가 아닌 순서는 신청에 실리지 않는다(저장 값 · 자동 순번을 쓴다)
    for (const ord of [undefined, '', '0', '가']) for (const o of [{ old: { nm: '신청' } }, {}]) expect(go(ord, '7', o), `${ord}`).toEqual([]);
  });
  it('[MD-08] 낸 칸이 아니면 달라도 세지 않고, 비운 칸을 냈으면 견준다', () => {
    const cur = { itemId: 'T1', retired: false, values: { name: '고객번호', dom: '번호V10', desc: '나중 설명' } };
    const go = (fields: DictVerifyRow['fields']) => dictBatchVerify('term', [{ n: 1, r: 2, itemId: 'T1', retire: false, values: { name: '고객번호', dom: '번호V20', desc: '' }, fields, current: cur }]);
    expect(go(['name']).diff).toBe(0);
    expect(go(['desc']).rows[0]!.fields).toEqual([{ field: 'desc', label: '설명', file: '', cur: '나중 설명' }]);
    expect(go(['desc']).rows[0]!.why).toBe('반영본과 다름 — 설명: 반영본 (빈 값) · 현재 나중 설명');
  });
  const row = (n: number, values: DictVerifyRow['values'], o: Partial<DictVerifyRow> = {}): DictVerifyRow => ({ n, r: n + 1, itemId: `T${n}`, retire: false, values, fields: (Object.keys(values) as Array<keyof typeof values>).filter((f) => values[f]), current: { itemId: `T${n}`, retired: false, values }, ...o });
  const T = { name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', desc: '고객의 번호' };
  it('[MD-08] 모두 같으면 다름 0', () => {
    expect(dictBatchVerify('term', [row(1, T), row(2, T, { retire: true, current: { itemId: 'T2', retired: true, values: T } })])).toEqual({ total: 2, diff: 0, rows: [] });
  });
  it('[MD-08] 다른 칸마다 반영본 · 현재 값', () => {
    const r = dictBatchVerify('term', [row(1, { ...T, desc: '' }, { current: { itemId: 'T1', retired: false, values: { ...T, dom: '번호V10', desc: '새 설명' } } }), row(2, T)]);
    expect(r).toEqual({
      total: 2, diff: 1,
      rows: [{ n: 1, r: 2, itemId: 'T1', name: '고객번호', fields: [{ field: 'dom', label: '도메인명', file: '번호V20', cur: '번호V10' }], why: '반영본과 다름 — 도메인명: 반영본 번호V20 · 현재 번호V10' }],
    });
  });
  it('[MD-08] 사전에 없음 · 사용상태 다름', () => {
    const r = dictBatchVerify('word', [row(1, { name: '고객', abbr: 'CUST' }, { current: null }), row(2, { name: '번호' }, { current: { itemId: 'T2', retired: true, values: { name: '번호' } } }), row(3, { name: '금액' }, { retire: true })]);
    expect(r.rows.map((x) => x.why)).toEqual(['반영본과 다름 — 사전에 없음', '반영본과 다름 — 사용상태: 반영본 사용 · 현재 사용 중지', '반영본과 다름 — 사용상태: 반영본 사용 중지 · 현재 사용']);
  });
  it('[MD-08] 코드값은 값마다 이름 · 순서를 본다', () => {
    const v = { grp: '상태', v: '01', nm: '접수', ord: '1' };
    const r = dictBatchVerify('code', [row(1, v, { current: { itemId: 'C1', retired: false, values: { ...v, nm: '신청' } } })]);
    expect(r.rows[0]).toMatchObject({ name: '상태 01', fields: [{ field: 'nm', label: '코드값명' }] });
  });
  it('[MD-08] 다른 행은 200건까지 싣고 수는 전부 센다', () => {
    const r = dictBatchVerify('term', Array.from({ length: 250 }, (_x, i) => row(i + 1, T, { current: null })));
    expect([r.total, r.diff, r.rows.length]).toEqual([250, 250, 200]);
  });
});
