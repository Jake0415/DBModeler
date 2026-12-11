import { describe, expect, it } from 'vitest';
import {
  POLICY_BASE_VER, checkPolicyBody, checkPolicyOf, defaultCheckPolicy, defaultPolicyBody, policyBodyFrom, type CheckDictEntry, type CheckItem, type PolicyBody,
} from '@neodb/domain';
import {
  abbrFor, checkItem, descLevel, domainNameFrom, impactShift, itemRuleProblems, joinAbbr, modelCheck, offRuleCount, offRules, policyBodyHash, policyChangeSummary, policyChanges, policyConflicts,
  policyExempt, policyNeedsAck, policyOf, ruleCharsText, ruleExtraText, ruleProblems, separatorImpact, splitAbbr, stdJudge,
} from '@neodb/rules';
import { mockupCheck } from './mockup-check.js';
import { mockupDomName, mockupPolicy } from './mockup-policy.js';

/** T-P3-301 검수 기준(정책 판) — 기대값은 목업 app.js 원본을 돌린 결과. 31번 문서 ‘일치 장치’ */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const M = mockupPolicy();
const P = (f: (b: PolicyBody) => void = () => undefined): PolicyBody => {
  const b = defaultPolicyBody();
  f(b);
  return b;
};
const C = (b: PolicyBody, ver = POLICY_BASE_VER) => checkPolicyOf({ ver, body: b });
/** 목업이 읽을 모양 — ver까지 같게 */
const mock = (b: PolicyBody, ver = POLICY_BASE_VER) => M.policyFrom({ ...structuredClone(b), ver });

describe('본문 — 기본값 · 옛 값', () => {
  it('기본 본문은 목업 POLICY_DEFAULT와 같고, 판 3의 검사 기준은 defaultCheckPolicy와 같다', () => {
    expect(defaultPolicyBody()).toEqual(M.POLICY_DEFAULT());
    const base = defaultCheckPolicy();
    expect(C(defaultPolicyBody())).toEqual({ ...base, naming: { ...base.naming, scaleSep: ',' } });
    expect(POLICY_BASE_VER).toBe(defaultCheckPolicy().ver);
  });
  it('저장 전 판(v3)으로 검사한 기록이 남으므로 기본값은 바꾸지 않는다 — 지문 고정', () => {
    expect(policyBodyHash(defaultPolicyBody())).toBe('92702648525a77a6a7b8b88b48a79f742cce9f39005b9297a1d2ab62916fdd82');
    expect(policyBodyHash(P((b) => { b.fields.word.abbr.max = 8; }))).not.toBe(policyBodyHash(defaultPolicyBody()));
  });
  it.each<[string, unknown]>([
    ['저장값 없음', null],
    ['빈 객체', {}],
    ['옛 모양 · 상한 없음', { ver: 2 }],
    ['옛 모양 · 상한 8', { ver: 4, wordAbbr: 8 }],
    ['옛 모양 · 글자 상한', { ver: 4, wordAbbr: '7' }],
    ['v2 · 명시적 null', { schemaVersion: 2, fields: { word: { abbr: { max: null } } } }],
    ['v2 · 빈 배열', { schemaVersion: 2, fields: { word: { name: { chars: [] } } } }],
    ['v2 · chars null · special all', { schemaVersion: 2, fields: { term: { abbr: { chars: null, special: 'all' } } } }],
    ['v2 · 일부 칸만', { schemaVersion: 2, naming: { sep: '' }, model: { entitySuffixLvl: 'off' } }],
    ['v2 · 모델 입력', { schemaVersion: 2, modelInput: { defEmpty: 'warn', defShort: 'off', minLen: 9 } }],
  ])('옛 값 옮기기: %s — 목업 policyFrom과 같다', (_n, raw) => {
    const want = M.policyFrom(raw), got = policyBodyFrom(raw);
    const pick = (o: Any) => ({ dbms: o.dbms, fields: o.fields, model: o.model, naming: o.naming, modelInput: o.modelInput });
    expect(pick(got)).toEqual(pick(want));
  });
  it('null · [] · all은 서로 다른 값으로 남는다', () => {
    const b = policyBodyFrom({ schemaVersion: 2, fields: { word: { abbr: { max: null, chars: null, special: 'all' }, name: { chars: [], special: [] } } } });
    const { abbr, name } = b.fields.word;
    expect([abbr.max, abbr.chars, abbr.special, name.chars, name.special]).toEqual([null, null, 'all', [], []]);
  });
  it('저장된 행이 없으면 판 3 = 기본값, 있으면 그 판', () => {
    expect(policyOf(null)).toEqual({ ver: 3, at: null, by: null, body: defaultPolicyBody() });
    const row = { ver: 4, at: '2026-12-11T00:00:00.000Z', by: { id: 'lee', name: '이데이터' }, body: P((b) => { b.dbms = 'postgresql'; }) };
    expect(policyOf(row)).toEqual(row);
  });
});

describe('본문 검증', () => {
  const bad = (f: (b: Any) => void): string | true => {
    const b = structuredClone(defaultPolicyBody());
    f(b);
    const r = checkPolicyBody(b);
    return r.ok ? true : r.field;
  };
  it('기본값과 null · [] · all · 빈 구분자를 받는다', () => {
    expect(bad(() => undefined)).toBe(true);
    expect(bad((b) => { Object.assign(b.fields.word.abbr, { max: null, chars: [], special: 'all' }); b.naming.sep = ''; b.model.entitySuffix = []; })).toBe(true);
  });
  it.each<[string, (b: Any) => void, string]>([
    ['길이 0', (b) => { b.fields.word.abbr.max = 0; }, 'fields.word.abbr.max'],
    ['길이 4001', (b) => { b.fields.word.abbr.max = 4001; }, 'fields.word.abbr.max'],
    ['길이 글자', (b) => { b.fields.word.abbr.max = '6'; }, 'fields.word.abbr.max'],
    ['모르는 등급', (b) => { b.fields.term.name.lvl = 'stop'; }, 'fields.term.name.lvl'],
    ['조건이 참 · 거짓이 아님', (b) => { b.fields.term.name.noReserved = 1; }, 'fields.term.name.noReserved'],
    ['규칙이 객체가 아님', (b) => { b.fields.term.name = null; }, 'fields.term.name'],
    ['모르는 글자 종류', (b) => { b.model.attr.phys.chars = ['kanji']; }, 'model.attr.phys.chars'],
    ['겹친 글자 종류', (b) => { b.model.attr.phys.chars = ['upper', 'upper']; }, 'model.attr.phys.chars'],
    ['기호 아닌 특수문자', (b) => { b.fields.code.abbr.special = ['A']; }, 'fields.code.abbr.special'],
    ['공백 특수문자', (b) => { b.fields.code.abbr.special = [' ']; }, 'fields.code.abbr.special'],
    ['두 글자 특수문자', (b) => { b.fields.code.abbr.special = ['__']; }, 'fields.code.abbr.special'],
    ['칸 빠짐', (b) => { delete b.fields.domain.desc; }, 'fields.domain.desc'],
    ['모르는 칸', (b) => { b.fields.word.extra = b.fields.word.name; }, 'fields.word.extra'],
    ['모르는 윗 칸', (b) => { b.props = []; }, 'props'],
    ['모르는 구분자', (b) => { b.naming.sep = '/'; }, 'naming.sep'],
    ['모르는 소수점', (b) => { b.naming.scaleSep = '.'; }, 'naming.scaleSep'],
    ['모르는 명명 등급', (b) => { b.naming.composeLvl = 'x'; }, 'naming.composeLvl'],
    ['모르는 DBMS', (b) => { b.dbms = 'mysql'; }, 'dbms'],
    ['빈 분류어', (b) => { b.model.entitySuffix.push({ w: '', a: 'X' }); }, 'model.entitySuffix'],
    ['겹친 분류어', (b) => { b.model.entitySuffix.push({ w: '기본', a: 'X' }); }, 'model.entitySuffix'],
    ['분류어 등급', (b) => { b.model.entitySuffixLvl = 'x'; }, 'model.entitySuffixLvl'],
    ['정의 비어 있음 끔', (b) => { b.modelInput.defEmpty = 'off'; }, 'modelInput.defEmpty'],
    ['짧음 등급', (b) => { b.modelInput.defShort = 'x'; }, 'modelInput.defShort'],
    ['최소 글자 수 101', (b) => { b.modelInput.minLen = 101; }, 'modelInput.minLen'],
    ['저장 형식', (b) => { b.schemaVersion = 1; }, 'schemaVersion'],
  ])('거절: %s', (_n, f, field) => expect(bad(f)).toBe(field));
  it('객체가 아니면 거절한다', () => {
    for (const v of [null, [], 'x', 3]) expect(checkPolicyBody(v)).toEqual({ ok: false, field: 'body' });
  });
});

/* ---------- (정책, 값) → 판정 표 ---------- */
const BODIES: Array<[string, PolicyBody]> = [
  ['기본', P()],
  ['단어 약어 8자 · 소문자 허용', P((b) => { b.fields.word.abbr.max = 8; b.fields.word.abbr.chars = ['upper', 'lower', 'digit']; })],
  ['제한 없음(null)', P((b) => { b.fields.word.name.chars = null; Object.assign(b.fields.word.abbr, { max: null, chars: null }); })],
  ['허용 없음([])', P((b) => { b.fields.word.name.chars = []; b.fields.term.abbr.special = []; })],
  ["모든 기호('all')", P((b) => { b.fields.term.abbr.special = 'all'; b.model.attr.phys.special = 'all'; })],
  ['고른 기호 _ -', P((b) => { b.fields.term.abbr.special = ['_', '-']; })],
  ['구분자 -', P((b) => { b.naming.sep = '-'; })],
  ['구분자 - · 용어 허용', P((b) => { b.naming.sep = '-'; b.fields.term.abbr.special = ['_', '-']; })],
  ['구분자 없음', P((b) => { b.naming.sep = ''; b.naming.composeLvl = 'off'; })],
  ['구분자 _ · 물리명이 막음', P((b) => { b.model.entity.phys.special = []; })],
  ['경고만', P((b) => { b.fields.word.abbr.lvl = 'warn'; b.fields.term.abbr.lvl = 'warn'; })],
  ['검사 안 함', P((b) => { b.fields.word.abbr.lvl = 'off'; b.fields.term.abbr.lvl = 'off'; b.model.entity.phys.lvl = 'off'; b.naming.splitSuspectLvl = 'off'; b.model.entitySuffixLvl = 'off'; })],
  ['최소 길이 · 예약어 끔', P((b) => { b.fields.term.abbr.min = 4; b.fields.term.abbr.noReserved = false; })],
  ['PostgreSQL', P((b) => { b.dbms = 'postgresql'; b.fields.term.abbr.max = 70; b.model.entity.phys.max = 64; })],
  ['물리명 따옴표 필요 글자', P((b) => { b.model.entity.phys.chars = ['upper', 'hangul', 'space']; b.model.attr.phys.chars = null; b.model.attr.phys.special = ['_', '-', '$']; })],
  ['단어 약어 기호 허용', P((b) => { b.fields.word.abbr.special = ['-']; })],
  ['단어 약어 모든 기호', P((b) => { b.fields.word.abbr.special = 'all'; b.fields.word.abbr.chars = null; })],
];
const VALUES = [
  '', ' ', '—', 'CUST', 'custNo', 'CUST-NO', 'CUST_NO', 'CUST__NO', 'CUST NO', '1ST_DT', 'TABLE', 'ANALYZE', 'TOOLONGWORD', 'A/B', '고객', '고객 번호', '고객(주)', 'e메일', '漢字', 'ＡＢ',
  '가'.repeat(101), 'A'.repeat(64),
];
const FIELDS: Record<string, string[]> = { word: ['name', 'abbr', 'eng', 'desc'], domain: ['name', 'desc'], term: ['name', 'abbr', 'desc'], code: ['abbr', 'name', 'value', 'valueName'] };

describe('판정 — 목업과 같다', () => {
  it.each(BODIES)('%s: 칸 규칙', (_n, b) => {
    const mp = mock(b);
    let hit = 0;
    for (const [k, fs] of Object.entries(FIELDS))
      for (const f of fs)
        for (const v of VALUES) {
          const want = M.ruleProblems(k, f, v, mp);
          hit += want.length;
          expect(ruleProblems(k as 'word', f, v, C(b)), `${k}.${f} ‘${v}’`).toEqual(want);
        }
    expect(hit).toBeGreaterThan(50);
  });
  it.each(BODIES)('%s: 항목 규칙 · 설정 충돌 · 끈 규칙 · 글로 쓴 규칙', (_n, b) => {
    const mp = mock(b);
    const code: CheckItem = { kind: 'code', name: '등급 코드', abbr: 'grd-cd', vals: [{ v: '가', nm: 'A/B' }, { v: '01', nm: '정상' }] };
    expect(itemRuleProblems(code, C(b))).toEqual(M.itemRuleProblems({ ...code, k: 'code' }, mp));
    expect(policyConflicts(b)).toEqual(M.policyConflicts(mp));
    expect(offRules(b)).toEqual(M.offRules(mp));
    expect(offRules(b)).toHaveLength(offRuleCount({ ...C(b), dbms: 'Oracle' } as Any));
    for (const r of Object.values(b.fields).flatMap((x) => Object.values(x))) {
      expect(ruleCharsText(r)).toBe(M.ruleCharsText(r));
      expect(ruleExtraText(r)).toBe(M.ruleExtraText(r));
    }
    expect(joinAbbr(['CUST', 'NO'], b)).toBe(M.joinAbbr(['CUST', 'NO'], mp));
    expect(splitAbbr('CUST_NO-X', b)).toEqual(M.splitAbbr('CUST_NO-X', 2, mp));
  });
  it('설정 충돌은 기본값에서 0건, 구분자 -는 막음, 용어가 허용하면 물리명 경고 둘', () => {
    const of = (n: string) => policyConflicts(BODIES.find((x) => x[0] === n)![1]).map((c) => c.lvl);
    expect(of('기본')).toEqual([]);
    expect(of('구분자 -')).toContain('block');
    expect(of('구분자 - · 용어 허용')).toEqual(['warn', 'warn']);
  });
  // F-1186 — 목업에는 없는 충돌(소수점 기호 × 도메인명 허용 기호). 막는 값은 아래 ‘도메인 이름 검사’가 실제로 domain.name.chars로 걸리는 값과 같다
  it.each<[string, (b: PolicyBody) => void, Array<'block' | 'warn'>]>([
    ['기본(,)', () => undefined, []],
    ['_만 바꿈', (b) => { b.naming.scaleSep = '_'; }, ['block']],
    ['_ + 도메인명 _ 허용', (b) => { b.naming.scaleSep = '_'; b.fields.domain.name.special = ['_']; }, []],
    ['_ + 도메인명 모든 기호', (b) => { b.naming.scaleSep = '_'; b.fields.domain.name.special = 'all'; }, []],
    [', + 도메인명 기호 없음', (b) => { b.fields.domain.name.special = []; }, ['block']],
    ['_ + 도메인명 경고', (b) => { b.naming.scaleSep = '_'; b.fields.domain.name.lvl = 'warn'; }, ['warn']],
    ['_ + 도메인명 검사 안 함', (b) => { b.naming.scaleSep = '_'; b.fields.domain.name.lvl = 'off'; }, []],
  ])('소수점 기호를 도메인명이 허용하지 않으면 충돌 — %s', (_n, f, want) => {
    const got = policyConflicts(P(f));
    expect(got.map((c) => c.lvl)).toEqual(want);
    for (const c of got) expect([c.k, c.f]).toEqual(['domain', 'name']);
  });
  it('소수점 기호 충돌 문구', () => {
    const msg = (lvl: 'block' | 'warn') => policyConflicts(P((b) => { b.naming.scaleSep = '_'; b.fields.domain.name.lvl = lvl; }))[0]?.msg;
    expect(msg('block')).toBe('도메인 소수점 구분자 ‘_’를 도메인명이 허용하지 않습니다 — 소수점이 있는 도메인이 모두 차단됩니다');
    expect(msg('warn')).toBe('도메인 소수점 구분자 ‘_’를 도메인명이 허용하지 않습니다 — 소수점이 있는 도메인마다 경고가 나옵니다');
  });
  it('약어 표기 — 소문자를 허용하지 않을 때만 대문자로', () => {
    const r = (chars: PolicyBody['fields']['word']['abbr']['chars']) => ({ ...P().fields.word.abbr, chars });
    expect([abbrFor('custNo', P().fields.word.abbr), abbrFor('custNo', r(['upper', 'lower'])), abbrFor('custNo', r(null)), abbrFor(null, r([]))]).toEqual(['CUSTNO', 'custNo', 'custNo', '']);
  });
  const TYPES = [
    { ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' },
    { ab: 'V', n: '문자', arg: 'n', active: true, scope: '공통' },
    { ab: 'T', n: '일시', arg: 'f', active: true, scope: '공통' },
    { ab: 'D', n: '날짜', arg: '', active: true, scope: '공통' },
  ] as const;
  const scale = (scaleSep: ',' | '_', f: (b: PolicyBody) => void = () => undefined) => P((b) => { b.naming.scaleSep = scaleSep; f(b); });
  it.each([',', '_'] as const)('도메인 이름 만들기 — 소수점 기호 %s를 정책에서 읽는다(목업 domName과 같다)', (sep) => {
    const want = mockupDomName(TYPES, sep), pol = C(scale(sep), 4);
    for (const ab of ['N', 'V', 'T', 'D', 'X']) for (const len of ['', '0', '18']) for (const sc of ['', '0', '2']) expect(domainNameFrom({ cls: '금액', ab, len, sc }, TYPES, pol), `${ab}${len}/${sc}`).toBe(want('금액', ab, len, sc));
    expect(domainNameFrom({ cls: '금액', ab: 'N', len: '18', sc: '2' }, TYPES, pol)).toBe(`금액N18${sep}2`);
  });
  it('소수점 기호가 없는 정책(기본 검사 기준)은 쉼표', () => expect(domainNameFrom({ cls: '금액', ab: 'N', len: '18', sc: '2' }, TYPES, defaultCheckPolicy())).toBe('금액N18,2'));
  it.each<[string, PolicyBody, string[]]>([
    ['기본(,)', P(), []],
    ['_만 바꿈 — 도메인명이 _를 허용하지 않아 목업도 막는다', scale('_'), ['domain.name.chars']],
    ['_ + 도메인명에 _ 허용', scale('_', (b) => { b.fields.domain.name.special = ['_']; }), []],
  ])('도메인 이름 검사 — %s', (_n, b, rules) => {
    const pol = C(b);
    const ctx = { dict: [], classes: [{ name: '금액', fw: '금액', group: 'g', active: true }], types: [...TYPES], policy: pol };
    const it0: CheckItem = { kind: 'domain', name: domainNameFrom({ cls: '금액', ab: 'N', len: '18', sc: '2' }, TYPES, pol) };
    const got = checkItem(it0, ctx);
    expect(got).toEqual(mockupCheck(it0, ctx, pol));
    expect(got.map((p) => p.rule)).toEqual(rules);
  });
  it('공통표준 항목은 기관 기준 예외', () => expect([policyExempt({ src: 'common' }), policyExempt({ src: 'org' }), policyExempt(null)]).toEqual([true, false, false]));
});

/* ---------- 기본 정책 회귀 ---------- */
describe('기본 정책이면 지금과 같은 결과', () => {
  const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
  const dict: CheckDictEntry[] = [
    W('W-1', '고객', 'CUST'),
    W('W-2', '번호', 'NO', { isFormat: true, cls: '번호' }),
    W('W-3', '대', 'LRG'),
    { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
  ];
  const items: CheckItem[] = [
    { kind: 'word', name: '신규어', abbr: 'TOOLONGW' },
    { kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' },
    { kind: 'term', name: '대고객', abbr: 'X' },
    { kind: 'entity-term', name: '고객', abbr: 'CUST' },
    { kind: 'domain', name: '번호 V2' },
    { kind: 'code', name: '코드', abbr: 'cd', vals: [{ v: '1', nm: '가' }] },
    { kind: 'class', name: '새분류' },
  ];
  it('사전 검사 — 정책을 안 주는 것 · 기본 정책 · 저장된 기본 본문이 같다', () => {
    for (const x of items) {
      const base = checkItem(x, { dict });
      expect(checkItem(x, { dict, policy: defaultCheckPolicy() }), x.name).toEqual(base);
      expect(checkItem(x, { dict, policy: C(policyBodyFrom(null)) }), x.name).toEqual(base);
    }
  });
  const model = {
    entities: [{ id: 'e1', name: '고객', phys: 'cust-m', desc: '고객', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST NO', type: 'V', len: 20, scale: null, pk: true, nn: true, desc: '' }] }],
    relations: [],
  } as Any;
  it('모델 검사 · 표준 판정 — 같은 입력에 같은 답, 새 판은 다른 답', () => {
    const a = defaultCheckPolicy(), b = C(policyBodyFrom(null));
    const run = (policy: typeof a) => [modelCheck(model, { policy, dbms: 'Oracle' } as Any), stdJudge(model, { entries: dict }, { policy })];
    expect(run(b)).toEqual(run(a));
    expect(run(C(P((x) => { x.modelInput.defEmpty = 'warn'; }), 4))).not.toEqual(run(a));
  });
  it('판이 바뀌면 판정이 달라지고 문구에 새 판이 실린다', () => {
    const v4 = C(P((b) => { b.fields.word.abbr.max = 8; }), 4);
    const over = (policy?: typeof v4) => checkItem(items[0]!, { dict, ...(policy ? { policy } : {}) }).some((p) => p.rule === 'word.abbr.max');
    expect([over(), over(v4)]).toEqual([true, false]);
    expect(ruleProblems('word', 'abbr', 'TOOLONGWORD', v4)[0]).toMatchObject({ ver: 4, msg: '단어 영문약어명 11자 — 8자 초과(검수 기준 v4)' });
  });
});

describe('바뀐 것 · 영향', () => {
  it('차이는 규칙마다 한 줄 — 이름 · 전 · 후', () => {
    const b = P((x) => {
      x.fields.word.abbr.max = 8;
      Object.assign(x.naming, { sep: '', composeLvl: 'warn' });
      Object.assign(x.model, { entitySuffixLvl: 'off', entitySuffix: [{ w: '기본', a: 'M' }] });
      x.dbms = 'postgresql';
      x.modelInput = { defEmpty: 'warn', defShort: 'off', minLen: 3 };
    });
    expect(policyChanges(P(), P())).toEqual([]);
    expect(policyChanges(P(), b)).toEqual([
      { k: 'word', f: 'abbr', label: '단어 · 단어 영문약어명', from: '6자 · 영문 대문자 · 숫자 · 차단', to: '8자 · 영문 대문자 · 숫자 · 차단' },
      { k: 'naming', f: 'sep', label: '단어 구분자', from: '_', to: '없음' },
      { k: 'naming', f: 'composeLvl', label: '용어 약어 조합 일치', from: '차단', to: '경고' },
      { k: 'naming', f: 'entitySuffixLvl', label: '엔터티 분류어 종결', from: '경고', to: '미적용' },
      { k: 'sfx', f: '', label: '엔터티 분류어 · 접미어', from: '기본→M 내역→D 이력→H 관계→R 정보→I', to: '기본→M' },
      { k: 'naming', f: 'dbms', label: '대상 DBMS', from: 'oracle', to: 'postgresql' },
      { k: 'input', f: 'defEmpty', label: '모델 입력 · 정의 비어 있음', from: '막음', to: '경고' },
      { k: 'input', f: 'defShort', label: '모델 입력 · 이름과 같음 · 짧음', from: '경고', to: '끔' },
      { k: 'input', f: 'minLen', label: '모델 입력 · 최소 글자 수', from: '5자', to: '3자' },
    ]);
  });
  it('요약 — 한 건이면 전 → 후, 여럿이면 외 n곳, 없으면 빈 글', () => {
    const ch = policyChanges(P(), P((x) => { x.fields.word.abbr.max = 8; x.naming.sep = ''; }));
    expect([policyChangeSummary(ch.slice(1)), policyChangeSummary(ch), policyChangeSummary([])]).toEqual(['단어 구분자: _ → 없음', '단어 · 단어 영문약어명 외 1곳', '']);
  });
  it('항목 하나의 영향 — 막음 · 경고 · 통과', () => {
    const p = (...l: Array<'block' | 'warn'>) => l.map((lvl) => ({ f: 'x', msg: '', lvl }));
    const cases = [[p(), p('block')], [p('warn'), p('block', 'warn')], [p(), p('warn')], [p('block'), p('warn')], [p('block'), p('block')], [p('block', 'warn'), p('warn')], [p('warn'), p()]] as const;
    expect(cases.map(([a, b]) => impactShift(a, b))).toEqual(['block', 'block', 'warn', 'warn', null, 'pass', null]);
  });
  it('구분자 변경 — 다시 검사할 용어와 이름이 겹치는 쌍', () => {
    const terms = [{ name: '고객번호', abbr: 'CUST_NO' }, { name: '고객넘버', abbr: 'CUSTNO' }, { name: '금액', abbr: 'AMT' }, { name: '빈', abbr: '' }];
    expect(separatorImpact(terms, '_', '')).toEqual({ terms: 1, clashes: 1, examples: [{ abbr: 'CUSTNO', a: '고객번호', b: '고객넘버' }] });
    expect(separatorImpact(terms, '', '_')).toEqual({ terms: 3, clashes: 0, examples: [] });
    expect(separatorImpact(terms, '_', '_')).toEqual({ terms: 0, clashes: 0, examples: [] });
  });
  it('설명 한 칸 — 막음 · 경고 · 끔 · 최소 글자 수', () => {
    const R = defaultPolicyBody().modelInput;
    const cases = [['고객', ''], ['고객', '고객'], ['고객 명', '고객명'], ['고객', '고객정보'], ['고객', '서비스를 이용하는 개인 · 법인']] as const;
    expect(cases.map(([n, d]) => descLevel(n, d, R))).toEqual([{ lvl: 'block', why: 'empty' }, { lvl: 'warn', why: 'same' }, { lvl: 'warn', why: 'same' }, { lvl: 'warn', why: 'short' }, null]);
    expect(descLevel('고객', '고객', { ...R, defShort: 'off' })).toBeNull();
    expect(descLevel('고객', '고객정보', { ...R, minLen: 4 })).toBeNull();
    expect(descLevel('고객', ' ', { ...R, defEmpty: 'warn' })).toEqual({ lvl: 'warn', why: 'empty' });
  });
  it('구분자 변경 또는 새로 막히는 것이 20건을 넘으면 확인이 필요하다', () => {
    const sep = policyChanges(P(), P((x) => { x.naming.sep = ''; })), len = policyChanges(P(), P((x) => { x.fields.word.abbr.max = 5; }));
    expect([policyNeedsAck(sep, { dictBlock: 0, attrs: 0 }), policyNeedsAck(len, { dictBlock: 12, attrs: 8 }), policyNeedsAck(len, { dictBlock: 12, attrs: 9 })]).toEqual([true, false, true]);
  });
});
