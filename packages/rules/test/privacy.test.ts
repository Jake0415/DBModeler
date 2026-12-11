import { describe, expect, it } from 'vitest';
import { NO_SECURITY, checkPolicyBody, checkPolicyOf, defaultCheckPolicy, defaultPolicyBody, policyBodyFrom, privacyEncLevel, type DomainSecurity, type RuleLevel } from '@neodb/domain';
import {
  attrPrivacy, attrSecurityEdit, attrSecurityOf, checkItem, dictAfterProblems, dictChangeFields, domainSecurityLookup, finalSecurity, modelCheck, policyBodyHash, policyChanges,
  privacyCells, privacyColumns, readSecurityText, securityAfter,
} from '@neodb/rules';

/** T-P3-801 개인정보 보호조치(R5 · D-111) — 상속 · 더 강하게만 · 컬럼 판정 · 경고 */
const S = (kind: DomainSecurity['kind'], enc: DomainSecurity['enc'] = 'none', method: string | null = null, basis: string | null = null): DomainSecurity => ({ kind, enc, method, basis });

describe('상속 — 도메인 → 속성(D-111 2 · 3)', () => {
  it('직접 지정이 없으면 도메인 값 · 출처 도메인', () => {
    expect(finalSecurity(S('general', 'two', '양방향(ARIA)', '법'), null)).toEqual({ kind: 'general', enc: 'two', method: '양방향(ARIA)', basis: '법', source: 'dom', why: '', issue: null });
    expect(finalSecurity(NO_SECURITY, null).source).toBe('none');
  });
  it('직접 지정은 더 강한 쪽만 남는다 — 도메인이 나중에 강해져도 낮아지지 않는다', () => {
    const own = { kind: 'general', enc: null, basis: null, why: '고객명' } as const;
    expect(finalSecurity(NO_SECURITY, own)).toMatchObject({ kind: 'general', source: 'direct', why: '고객명', issue: null });
    expect(finalSecurity(S('sensitive'), own)).toMatchObject({ kind: 'sensitive', source: 'dom', why: '', issue: null });
    expect(finalSecurity(S('general'), { ...own, enc: 'two' })).toMatchObject({ kind: 'general', enc: 'two', method: null, source: 'direct' });
    expect(finalSecurity(S('general', 'two', '양방향(ARIA)'), { ...own, enc: 'one' })).toMatchObject({ enc: 'one', method: null, source: 'direct' });
  });
  it('고유식별 ↔ 민감은 바꿀 수 없다 — 도메인 값이 남고 문제로 알린다', () => {
    expect(finalSecurity(S('unique', 'two'), { kind: 'sensitive', enc: null, basis: null, why: '사유' })).toMatchObject({ kind: 'unique', source: 'dom', issue: 'conflict' });
  });
  it('사유 없는 직접 지정은 문제 — 값을 바꾸지 않는 직접 지정은 문제가 아니다', () => {
    expect(finalSecurity(NO_SECURITY, { kind: 'general', enc: null, basis: null, why: '' }).issue).toBe('why');
    expect(finalSecurity(S('general'), { kind: 'general', enc: null, basis: null, why: '' }).issue).toBeNull();
  });
  it('근거만 적은 것은 직접 지정이 아니지만, 직접 지정의 근거는 도메인 근거보다 먼저다', () => {
    expect(finalSecurity(S('general', 'none', null, '도메인 근거'), { kind: 'sensitive', enc: null, basis: '속성 근거', why: 'x' }).basis).toBe('속성 근거');
    expect(finalSecurity(S('sensitive', 'none', null, '도메인 근거'), { kind: 'general', enc: null, basis: '속성 근거', why: 'x' }).basis).toBe('도메인 근거');
  });
});

describe('속성에서 고치기 — 더 강하게만 · 사유 필수', () => {
  const why = '건강 정보를 담음';
  it('강하게 바꾼 칸만 저장한다', () => {
    expect(attrSecurityEdit(S('general'), { kind: 'sensitive', enc: 'two', basis: ' 법 ', why: ` ${why} ` })).toEqual({ ok: true, value: { kind: 'sensitive', enc: 'two', basis: '법', why } });
    expect(attrSecurityEdit(S('general', 'two'), { kind: 'general', enc: 'one', why })).toEqual({ ok: true, value: { kind: null, enc: 'one', basis: null, why } });
  });
  it('도메인과 같으면 직접 지정을 지운다(null) — 사유 없어도 된다', () => {
    expect(attrSecurityEdit(S('unique', 'one'), { kind: 'unique', enc: 'one', why: '' })).toEqual({ ok: true, value: null });
  });
  it.each<[string, DomainSecurity, Parameters<typeof attrSecurityEdit>[1], string[]]>([
    ['구분 낮춤', S('sensitive'), { kind: 'general', enc: 'none', why }, ['kind']],
    ['구분 없앰', S('general'), { kind: 'none', enc: 'none', why }, ['kind']],
    ['고유식별 → 민감', S('unique'), { kind: 'sensitive', enc: 'none', why }, ['kind']],
    ['민감 → 고유식별', S('sensitive'), { kind: 'unique', enc: 'none', why }, ['kind']],
    ['암호화 없앰', S('general', 'two'), { kind: 'general', enc: 'none', why }, ['enc']],
    ['사유 없음', S('none'), { kind: 'general', enc: 'none', why: '  ' }, ['why']],
    ['사유가 김', S('none'), { kind: 'general', enc: 'none', why: 'x'.repeat(501) }, ['why']],
    ['근거가 김', S('none'), { kind: 'general', enc: 'none', basis: 'x'.repeat(501), why }, ['basis']],
    ['이모지 501자', S('none'), { kind: 'general', enc: 'none', basis: '😀'.repeat(501), why: '😀'.repeat(501) }, ['basis', 'why']],
  ])('%s — 막는다', (_n, d, want, fields) => {
    const r = attrSecurityEdit(d, want);
    expect(r.ok ? [] : r.problems.map((p) => p.field)).toEqual(fields);
    if (!r.ok) for (const p of r.problems) expect(p.msg).toMatch(/[가-힣]/);
  });
  it('[리뷰 04] 근거 · 사유 500자는 코드 포인트로 센다 — 이모지도 한 글자', () => {
    const t = '😀'.repeat(500);
    expect(attrSecurityEdit(S('none'), { kind: 'general', enc: 'none', basis: t, why: t }).ok).toBe(true);
    expect(dictAfterProblems('domain', { privacyBasis: t })).toEqual([]);
    expect(dictAfterProblems('domain', { privacyBasis: `${t}😀` }).map((p) => p.field)).toEqual(['privacyBasis']);
  });
});

describe('옛 글 읽기', () => {
  it.each<[string, [string, string] | null]>([
    ['', ['none', 'none']], ['없음', ['none', 'none']], ['개인정보', ['general', 'none']], ['일반 개인정보', ['general', 'none']], ['민감정보', ['sensitive', 'none']],
    ['고유식별정보', ['unique', 'none']], ['암호화 대상', ['none', 'two']], ['개인정보 · 암호화(양방향)', ['general', 'two']], ['개인정보·암호화( 단방향 )', ['general', 'one']],
    ['민감정보 · 양방향', ['sensitive', 'two']], ['고유식별정보 + 암호화(단방향 SHA-256)', ['unique', 'one']], ['개인정보 · 없음', ['general', 'none']],
    ['비밀', null], ['개인정보 · 어쩌고', null], ['개인정보 · 민감정보', null],
  ])('‘%s’', (text, want) => {
    const r = readSecurityText(text);
    expect(r && [r.kind, r.enc]).toEqual(want);
  });
  it('신청 값으로 — 새 칸과 옛 칸을 함께 채운다', () => {
    expect(securityAfter({ kind: 'unique', enc: 'one' })).toEqual({ privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '단방향' });
    expect(securityAfter({ kind: 'none', enc: 'none' })).toEqual({ privacyKind: 'none', personal: false, encrypted: false, encryptMethod: null });
    expect(securityAfter({ kind: 'sensitive', enc: 'two' }, ' 법 ')).toEqual({ privacyKind: 'sensitive', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '법' });
    expect(dictAfterProblems('domain', securityAfter({ kind: 'unique', enc: 'one' }, ''))).toEqual([]);
  });
});

const ROWS = [
  { id: 'D1', name: '주민등록번호', personal: true, privacyKind: 'unique', encrypted: true, encryptMethod: '양방향(ARIA)' },
  { id: 'D2', name: '성명', personal: true, encrypted: false, encryptMethod: null },
  { id: 'D3', name: '금액', personal: false, encrypted: false, encryptMethod: null },
];
const attr = (id: string, o: Record<string, unknown> = {}) => ({ id, name: `이름${id}`, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: id === 'a1', nn: true, desc: '다섯 글자 넘는 설명', dom: null as string | null, ...o });
const ent = (attrs: ReturnType<typeof attr>[], o: Record<string, unknown> = {}) => ({ id: 'e1', name: '고객기본', phys: 'CUST_M', desc: '다섯 글자 넘는 설명', attrs, ...o });

describe('개인정보 컬럼 판정 — 한 함수', () => {
  const look = domainSecurityLookup(ROWS);
  it('도메인 id · 이름 둘 다로 찾는다 — 이름이 같은 도메인이 둘이면 강한 쪽, id가 이름보다 먼저', () => {
    expect([look('D1')?.kind, look('주민등록번호')?.kind, look('없는것'), look('constructor')]).toEqual(['unique', 'unique', null, null]);
    const l = domainSecurityLookup([ROWS[0]!, { ...ROWS[2]!, id: 'D9', name: '주민등록번호' }, { ...ROWS[2]!, id: '성명' }, ROWS[1]!]);
    expect([l('주민등록번호')?.kind, l('성명')?.kind]).toEqual(['unique', 'none']);
  });
  it('상속 · 직접 지정 · 지운 것 · 참조 사본 — 산출물 줄', () => {
    const E = [
      ent([
        attr('a1', { dom: 'D1' }), attr('a2', { dom: '성명' }), attr('a3', { dom: 'D3' }), attr('a4', { dom: 'D3', sec: { kind: 'sensitive', enc: 'one', why: '건강' } }),
        attr('a5', { dom: 'D2', sec: { kind: 'general' } }), attr('a6', { sec: { kind: 'general' } }), attr('a7', { dom: 'D1', del: { at: 'x' } }), attr('a8', { phys: '', dom: 'D2' }),
        attr('a9', { dom: 'D3', sec: { enc: 'two', why: '내부' } }),
      ]),
      ent([attr('b1', { dom: 'D1' })], { id: 'e2', ref: { area: 'x', id: 'y' } }), ent([attr('c1', { dom: 'D1' })], { id: 'e3', del: { at: 'x' } }), ent([attr('d1', { dom: 'D1' })], { id: 'e4', phys: '', name: '새것' }),
    ];
    const rows = privacyColumns(E, look);
    expect(rows.map((r) => [r.column, ...privacyCells(r)])).toEqual([
      ['CUST_M.A1', '고유식별정보', '양방향(ARIA)', '도메인 상속(주민등록번호)'],
      ['CUST_M.A2', '일반 개인정보', '없음', '도메인 상속(성명)'],
      ['CUST_M.A4', '민감정보', '단방향', '직접 지정 · 사유 있음'],
      ['CUST_M.A5', '일반 개인정보', '없음', '도메인 상속(성명)'],
      ['CUST_M.A6', '일반 개인정보', '없음', '직접 지정'],
      ['CUST_M.이름a8', '일반 개인정보', '없음', '도메인 상속(성명)'],
      ['새것.D1', '고유식별정보', '양방향(ARIA)', '도메인 상속(주민등록번호)'],
    ]);
    expect(rows[2]).toMatchObject({ entityId: 'e1', attrId: 'a4' });
  });
  it('테이블 정의서 — 개인정보가 아닌 컬럼도 세 칸이 나온다', () => {
    const none = { security: finalSecurity(NO_SECURITY, null), domain: null };
    expect(privacyCells(none)).toEqual(['없음', '없음', '—']);
    expect(privacyCells({ security: finalSecurity(S('none', 'two'), null), domain: null })).toEqual(['없음', '양방향', '도메인 상속']);
  });
  it('예전 꼴(sec 글자 · enc · secReason)도 직접 지정으로 읽는다', () => {
    expect(attrSecurityOf({ sec: '개인정보', enc: '양방향(ARIA)', secReason: '제휴' })).toEqual({ kind: 'general', enc: 'two', basis: null, why: '제휴' });
    expect(attrSecurityOf({ sec: true })).toEqual({ kind: 'general', enc: null, basis: null, why: '' });
    expect(attrSecurityOf({ sec: '내부 비밀', enc: '없음' })).toMatchObject({ kind: 'general', enc: null });
    expect([attrSecurityOf({}), attrSecurityOf({ sec: ' ' }), attrSecurityOf({ sec: false }), attrSecurityOf(Object.create({ sec: true }) as object)]).toEqual([null, null, null, null]);
  });
  it('[리뷰 03] 옛 ‘암호화 대상’만 있는 속성은 개인정보 컬럼이 아니다 — 암호화 표시일 뿐이고, 도메인이 개인정보면 도메인 값으로 센다', () => {
    const rows = privacyColumns([ent([attr('a1', { sec: '암호화 대상' }), attr('a2', { sec: '암호화(단방향)' }), attr('a3', { dom: 'D3', sec: { enc: 'two', why: '내부' } }), attr('a4', { dom: 'D2', sec: '암호화 대상' })])], look);
    expect(rows.map((r) => [r.attrId, ...privacyCells(r)])).toEqual([['a4', '일반 개인정보', '양방향', '직접 지정']]);
    expect(attrPrivacy({ sec: '암호화 대상' }, look).security).toMatchObject({ kind: 'none', enc: 'two', source: 'direct' });
  });
});

describe('모델 검증 — 고유식별 · 민감 + 암호화 없음(D-111 4)', () => {
  const look = domainSecurityLookup([...ROWS, { id: 'D4', name: '병력', personal: true, privacyKind: 'sensitive', encrypted: false, encryptMethod: null }]);
  const pol = (lvl?: RuleLevel) => { const p = defaultCheckPolicy(); if (lvl) p.modelInput!.privacyEnc = lvl; return p; };
  const run = (attrs: ReturnType<typeof attr>[], lvl?: RuleLevel, l: typeof look | undefined = look) =>
    modelCheck({ entities: [ent(attrs)], relations: [] }, { policy: pol(lvl), privacy: l }).items.filter((x) => x.code.startsWith('priv')).map((x) => [x.grp, x.code, x.lvl, x.ai]);
  const bad = [attr('a1', { dom: 'D4' }), attr('a2', { dom: 'D1' }), attr('a3', { dom: 'D2' }), attr('a4', { dom: 'D3', sec: { kind: 'unique', why: '번호' } })];
  it('기본은 경고, 정책이 막음 · 끔이면 그대로', () => {
    expect(run(bad)).toEqual([['std', 'privEnc', 'warn', 'a1'], ['std', 'privEnc', 'warn', 'a4']]);
    expect(run(bad, 'block').map((x) => x[2])).toEqual(['block', 'block']);
    expect(run(bad, 'off')).toEqual([]);
  });
  it('직접 지정의 사유 없음 · 서로 바꿀 수 없음은 정책과 무관하게 막음', () => {
    expect(run([attr('a1', { sec: { kind: 'general' } }), attr('a2', { dom: 'D1', sec: { kind: 'sensitive', why: 'x' } })], 'off')).toEqual([['std', 'privDirect', 'block', 'a1'], ['std', 'privDirect', 'block', 'a2']]);
  });
  it('[리뷰 02] 옛 꼴이고 사유가 없으면 막지 않고 경고(사유를 적으라는 글) — 새 꼴의 사유 없음은 그대로 막음', () => {
    const old = [attr('a1', { sec: '개인정보' }), attr('a2', { sec: true }), attr('a3', { dom: 'D1', sec: '민감정보' }), attr('a4', { sec: '개인정보', secReason: '제휴' })];
    expect(run([...old, attr('a5', { sec: { kind: 'general', why: ' ' } })], 'off')).toEqual([
      ['std', 'privDirect', 'warn', 'a1'], ['std', 'privDirect', 'warn', 'a2'], ['std', 'privDirect', 'warn', 'a3'], ['std', 'privDirect', 'block', 'a5'],
    ]);
    const msg = modelCheck({ entities: [ent([old[0]!])], relations: [] }, { policy: pol(), privacy: look }).items.find((x) => x.code === 'privDirect')!.msg;
    expect(msg).toContain('사유를 적으세요');
  });
  it('도메인 보안 값을 넘기지 않으면 검사하지 않는다(옛 호출자 그대로)', () => {
    expect(modelCheck({ entities: [ent(bad)], relations: [] }, { policy: pol() }).items.filter((x) => x.code.startsWith('priv'))).toEqual([]);
  });
});

describe('검수 기준 — 고유식별 · 민감 암호화 경고', () => {
  const P = (lvl: RuleLevel) => { const b = defaultPolicyBody(); b.modelInput.privacyEnc = lvl; return b; };
  it('없으면 경고 — 판 3의 본문 · 지문은 그대로', () => {
    expect('privacyEnc' in defaultPolicyBody().modelInput).toBe(false);
    expect(privacyEncLevel(defaultCheckPolicy())).toBe('warn');
    expect(privacyEncLevel(null)).toBe('warn');
    expect(policyBodyHash(defaultPolicyBody())).toBe('92702648525a77a6a7b8b88b48a79f742cce9f39005b9297a1d2ab62916fdd82');
  });
  it('저장 · 읽기 · 검사에 이어진다', () => {
    expect(checkPolicyBody(P('block')).ok).toBe(true);
    expect(checkPolicyBody({ ...P('warn'), modelInput: { ...P('warn').modelInput, privacyEnc: 'stop' } })).toEqual({ ok: false, field: 'modelInput.privacyEnc' });
    expect(policyBodyFrom(P('off')).modelInput.privacyEnc).toBe('off');
    expect('privacyEnc' in policyBodyFrom({ schemaVersion: 2, modelInput: { privacyEnc: 'x' } }).modelInput).toBe(false);
    expect(privacyEncLevel(checkPolicyOf({ ver: 4, body: P('block') }))).toBe('block');
  });
  it('변경 이력 — 없음과 경고는 같은 값', () => {
    expect(policyChanges(defaultPolicyBody(), P('block'))).toEqual([{ k: 'input', f: 'privacyEnc', label: '모델 입력 · 고유식별 · 민감정보 암호화 없음', from: '경고', to: '막음' }]);
    expect(policyChanges(defaultPolicyBody(), P('warn'))).toEqual([]);
  });
  it('사전 신청 검사도 같은 기준 — 도메인만', () => {
    const ctx = (lvl: RuleLevel) => ({ dict: [], policy: checkPolicyOf({ ver: 4, body: P(lvl) }) });
    const lv = (lvl: RuleLevel, it: Record<string, unknown>) => checkItem({ kind: 'domain', name: '주민등록번호C13', ...it } as never, ctx(lvl)).filter((p) => p.f === 'security').map((p) => [p.lvl, p.rule, p.ver]);
    expect(lv('warn', { privacyKind: 'unique', encrypted: false })).toEqual([['warn', 'privacy.enc', 4]]);
    expect(lv('block', { privacyKind: 'sensitive' })).toEqual([['block', 'privacy.enc', 4]]);
    expect([lv('off', { privacyKind: 'unique' }), lv('warn', { privacyKind: 'unique', encrypted: true }), lv('warn', { privacyKind: 'general' }), lv('warn', {}), lv('warn', { kind: 'word', privacyKind: 'unique' })]).toEqual([[], [], [], [], []]);
  });
});

describe('사전 신청 값 · 변경 내역', () => {
  it('새 칸 형식 — 구분은 넷 중 하나, 근거는 500자까지', () => {
    expect(dictAfterProblems('domain', { privacyKind: 'unique', privacyBasis: '개인정보 보호법 제24조', personal: true })).toEqual([]);
    expect(dictAfterProblems('domain', { privacyKind: '민감정보', privacyBasis: 'x'.repeat(501) }).map((p) => p.field)).toEqual(['privacyKind', 'privacyBasis']);
    expect(dictAfterProblems('domain', { privacyBasis: null })).toEqual([]);
    expect(dictAfterProblems('word', { privacyKind: 'x' })).toEqual([]);
  });
  it('옛 개인정보 칸과 어긋나면 막는다', () => {
    expect(dictAfterProblems('domain', { personal: false, privacyKind: 'general' }).map((p) => p.field)).toEqual(['privacyKind']);
    expect(dictAfterProblems('domain', { personal: true, privacyKind: 'none' }).map((p) => p.field)).toEqual(['privacyKind']);
  });
  it('변경 내역 — 구분은 한글 이름, 옛 개인정보 칸과 겹쳐 나오지 않는다', () => {
    expect(dictChangeFields({ personal: true, protectLevel: null }, { personal: true, privacyKind: 'unique', privacyBasis: '법' })).toEqual([
      { field: 'privacyKind', label: '개인정보 구분', before: '일반 개인정보', after: '고유식별정보' }, { field: 'privacyBasis', label: '법정 근거', before: '', after: '법' },
    ]);
    expect(dictChangeFields({ personal: false }, { personal: true }).map((f) => f.field)).toEqual(['personal']);
    expect(dictChangeFields({ privacyKind: 'none', personal: false }, { privacyKind: 'general', personal: true }).map((f) => [f.field, f.before, f.after])).toEqual([['privacyKind', '없음', '일반 개인정보']]);
  });
});
