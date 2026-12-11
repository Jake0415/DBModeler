import { describe, expect, it } from 'vitest';
import { commonEditionLabel, emptyCommonCounts, type CommonCurrentItem, type CommonFileItem } from '@neodb/domain';
import { commonCodeValues, commonCompare, commonCounts, commonCountsSeen, commonSeen, commonDefaultPick, commonDiff, commonIssuer, commonLocked, commonPickDeny, commonReportCsv, commonRoundProblem, commonSubmitDeny, commonUploadDeny } from '@neodb/rules';

// T-P3-601 ② 공통표준 새 판 — 비교 · 충돌 검토 · 막는 조건
const cur = (kind: CommonCurrentItem['kind'], id: string, name: string, o: Partial<CommonCurrentItem> = {}): CommonCurrentItem =>
  ({ kind, id, ver: 1, name, abbr: '', retired: false, values: {}, ...o });
const file = (kind: CommonFileItem['kind'], name: string, o: Partial<CommonFileItem> = {}): CommonFileItem => ({ kind, name, abbr: '', retired: false, values: {}, ...o });

describe('[BH-std-common-037] 판 비교', () => {
  it('추가 · 변경 · 폐기 — 같은 것 · 이미 중지된 폐기 · 파일에서만 폐기는 뺀다', () => {
    const rows = commonDiff(
      [
        cur('word', 'W1', '가', { abbr: 'A', values: { description: '옛' } }), cur('word', 'W2', '나', { abbr: 'B' }), cur('word', 'W3', '다', { abbr: 'C' }),
        cur('word', 'W4', '라', { abbr: 'D', retired: true }),
      ],
      [
        file('word', '가', { abbr: 'A', values: { description: '새' } }), file('word', '나', { abbr: 'B' }), file('word', '다', { abbr: 'C', retired: true }),
        file('word', '라', { abbr: 'D', retired: true }), file('word', '마', { abbr: 'E' }), file('word', '바', { abbr: 'F', retired: true }),
      ],
      [],
    ).rows;
    expect(rows.map((r) => [r.change, r.name, r.itemId])).toEqual([['change', '가', 'W1'], ['retire', '다', 'W3'], ['add', '마', null]]);
    expect(rows[0]!.fields).toEqual({ description: { before: '옛', after: '새' } });
    expect(rows.map((r) => r.key)).toEqual(['change:W1', 'retire:W3', 'add:word:마:E']);
  });
  it('파일에 없는 항목은 폐기 후보(missing) — 기본으로 고르지 않는다', () => {
    const [r] = commonDiff([cur('term', 'T1', '가')], [], []).rows;
    expect([r!.change, r!.missing, commonDefaultPick({ ...r!, issues: [] })]).toEqual(['retire', true, false]);
  });
  it('중지한 항목이 새 판에 다시 있으면 다시 사용(변경)', () => {
    expect(commonDiff([cur('word', 'W1', '가', { retired: true })], [file('word', '가')], []).rows[0]!.fields).toEqual({ status: { before: 'retired', after: 'active' } });
  });
  it('같은 이름이 둘이면 약어 · 사용 중인 것부터 짝짓는다', () => {
    const r = commonDiff([cur('word', 'W1', '가', { abbr: 'A' }), cur('word', 'W2', '가', { abbr: 'B' })], [file('word', '가', { abbr: 'B', values: { eng: 'b' } }), file('word', '가', { abbr: 'A' })], []).rows;
    expect(r.map((x) => x.itemId)).toEqual(['W2']);
    const d = commonDiff([cur('domain', 'D1', '번호C9', { retired: true, values: { dataType: 'VARCHAR' } }), cur('domain', 'D2', '번호C9', { values: { dataType: 'CHAR' } })],
      [file('domain', '번호C9', { retired: true, values: { dataType: 'VARCHAR' } }), file('domain', '번호C9', { values: { dataType: 'CHAR' } })], []).rows;
    expect(d).toEqual([]);
  });
  it('빈 값 · 없음 · 빈 목록은 같고, 목록은 순서와 상관없이 같다', () => {
    expect(commonDiff([cur('word', 'W1', '가', { values: { eng: '', synonyms: ['b', 'a'], x: null } })], [file('word', '가', { values: { synonyms: ['a', 'b'] } })], []).rows).toEqual([]);
  });
  it('값까지 같은 기관 항목이 있으면 이미 충족 — 신청에서 뺀다(용어는 도메인까지)', () => {
    const org = [cur('word', 'WO', '마', { abbr: 'E' }), cur('term', 'TO', '바', { abbr: 'F', values: { domain: '명V10' } })];
    const d = commonDiff([], [file('word', '마', { abbr: 'E' }), file('term', '바', { abbr: 'F', values: { domain: '명V20' } })], org);
    expect(d.satisfied).toBe(1);
    expect(d.rows.map((r) => r.name)).toEqual(['바']);
  });
  it('건수 — 종류 × 구분 · 막음 · 경고', () => {
    const { rows } = commonDiff([], [file('word', '가'), file('term', '나')], []);
    const c = commonCounts(rows.map((r, i) => ({ ...r, issues: i ? [{ code: 'same_words' as const, level: 'warn' as const, n: 1, items: [] }] : [{ code: 'same_name' as const, level: 'block' as const, n: 1, items: [] }] })), 3);
    expect(c).toEqual({ ...emptyCommonCounts(), add: 2, word: 1, term: 1, block: 1, warn: 1, satisfied: 3, newWord: 1, newTerm: 1 });
  });
});

describe('수정 1 — 충족 · 코드값 · 시간', () => {
  const V = (value: string, meaning: string, o = {}) => ({ value, meaning, sort: 1, parentValue: null, status: 'active' as const, ...o });
  const one = (o: CommonCurrentItem, f: CommonFileItem) => { const d = commonDiff([], [f], [o]); return [d.satisfied, d.rows.length]; };
  it('[03] 원본이 준 값까지 같을 때만 충족 — 도메인 규격 · 코드값이 다르면 충돌로 보인다', () => {
    const d = cur('domain', 'DO', '금액N15', { values: { dataType: 'NUMERIC', length: 15, scale: null } });
    expect(one(d, file('domain', '금액N15', { values: { dataType: 'NUMERIC', length: '15' } }))).toEqual([1, 0]);
    for (const v of [{ dataType: 'CHAR' }, { length: 18 }, { scale: 2 }]) expect(one(d, file('domain', '금액N15', { values: { dataType: 'NUMERIC', length: 15, ...v } })), JSON.stringify(v)).toEqual([0, 1]);
    const c = cur('code', 'CO', '성별', { abbr: 'SEX', values: { values: [V('1', '남'), V('2', '여', { sort: 2 })] } });
    expect(one(c, file('code', '성별', { abbr: 'SEX', values: { values: [V('1', '남', { sort: 10 }), V('2', '여', { sort: 20 })] } }))).toEqual([1, 0]);
    expect(one(c, file('code', '성별', { abbr: 'SEX', values: { values: [V('1', '남자'), V('2', '여')] } }))).toEqual([0, 1]);
    const f = file('code', '성별', { abbr: 'SEX', values: { values: [V('1', '남')] } });
    expect(commonIssuer({ org: [c], words: [] })(commonDiff([], [f], [c]).rows[0]!)[0]).toMatchObject({ code: 'same_name', level: 'block' });
  });
  it('[04] 코드값 — 이름만 바뀐 것도 잡고, 순서 번호만 다른 것은 같다 · 글과 목록을 견준다', () => {
    const c = cur('code', 'C1', '성별', { values: { values: [V('1', '남'), V('2', '여', { sort: 2, parentValue: '1' })] } });
    const at = (values: unknown) => commonDiff([c], [file('code', '성별', { values: { values } as never })], []).rows;
    expect(at([V('1', '남', { sort: 5 }), V('2', '여', { sort: 9, parentValue: '1' })])).toEqual([]);
    expect(at([V('1', '남')])).toEqual([]); // 빠진 값은 지우지 않는다
    expect(at('1 : 남\n2 : 여')).toEqual([]);
    expect(at('1 남\n2 여')).toEqual([]);
    const [r] = at([V('2', '여성'), V('3', '모름')]);
    expect((r!.fields.values!.after as Array<{ value: string; meaning: string }>).map((x) => [x.value, x.meaning])).toEqual([['1', '남'], ['2', '여성'], ['3', '모름']]);
    expect(r!.values.values).toEqual(r!.fields.values!.after);
    expect(at('1 : 남자\n2 : 여')).toHaveLength(1);
  });
  it('수정 2 [03] 유효기간 — 원본이 줬을 때만 견준다(충족 · 변경 · 차수 비교)', () => {
    const A = V('1', '남', { validFrom: '2026-01-01', validTo: null });
    const c = (id: string, vs: unknown) => cur('code', id, '성별', { abbr: 'SEX', values: { values: vs } as never }), f = (vs: unknown) => file('code', '성별', { abbr: 'SEX', values: { values: vs } as never });
    expect(one(c('CO', [A]), f([V('1', '남')]))).toEqual([1, 0]);
    expect(one(c('CO', [A]), f([A]))).toEqual([1, 0]);
    expect(one(c('CO', [V('1', '남')]), f([V('1', '남', { validTo: null })]))).toEqual([1, 0]);
    for (const o of [{ validFrom: '2026-02-01' }, { validTo: '2027-01-01' }, { validFrom: null }]) {
      expect(one(c('CO', [A]), f([V('1', '남', o)])), JSON.stringify(o)).toEqual([0, 1]);
      const [r] = commonDiff([c('C1', [A])], [f([V('1', '남', o)])], []).rows;
      expect((r!.fields.values!.after as unknown[])[0]).toEqual({ ...A, ...o });
    }
    expect(commonDiff([c('C1', [A])], [f([V('1', '남')])], []).rows).toEqual([]);
    expect(commonCompare([c('C1', [A])], [c('C1', [{ ...A, validTo: '2027-01-01' }])])).toHaveLength(1);
    expect(commonCompare([c('C1', [A])], [c('C1', [A])])).toEqual([]);
  });
  it('수정 2 [04] 상위 값 — null은 상위 없음으로 바꿈, 생략은 견주지 않음', () => {
    const none = ({ parentValue: _p, ...x }: ReturnType<typeof V>) => x;
    const A = [V('1', '가'), V('2', '나', { sort: 2, parentValue: '1' })];
    const c = (id: string, vs: unknown) => cur('code', id, '구분', { abbr: 'SE', values: { values: vs } as never }), f = (vs: unknown) => file('code', '구분', { abbr: 'SE', values: { values: vs } as never });
    const cleared = [V('1', '가'), V('2', '나', { sort: 2, parentValue: null })], omitted = cleared.map(none);
    const [r] = commonDiff([c('C1', A)], [f(cleared)], []).rows;
    expect(r!.fields.values).toEqual({ before: A, after: cleared });
    expect(commonDiff([c('C1', A)], [f(omitted)], []).rows).toEqual([]);
    expect(one(c('CO', A), f(cleared))).toEqual([0, 1]);
    expect(one(c('CO', A), f(omitted))).toEqual([1, 0]);
    expect(one(c('CO', A), f('1 : 가\n2 : 나'))).toEqual([1, 0]);
    expect(commonCompare([c('C1', A)], [c('C1', cleared)])).toHaveLength(1);
    expect(commonCompare([c('C1', A)], [c('C1', omitted)])).toEqual([]);
    // 새 값은 생략하면 상위 없음
    expect(commonDiff([c('C1', A)], [f([...omitted, none(V('3', '다', { sort: 3 }))])], []).rows[0]!.fields.values!.after).toEqual([...A, V('3', '다', { sort: 3 })]);
    expect(commonCodeValues(A, cleared)).toEqual(cleared);
    expect(commonCodeValues(A, omitted)).toBeNull();
  });
  it('[04] 차수 비교 — 빠진 값 · 바뀐 이름', () => {
    const k = (values: unknown) => cur('code', 'C1', '성별', { values: { values } as never });
    expect(commonCompare([k([V('1', '남'), V('2', '여')])], [k([V('1', '남')])])).toHaveLength(1);
    expect(commonCompare([k([V('1', '남')])], [k([V('1', '남자')])])).toHaveLength(1);
    expect(commonCompare([k([V('1', '남')])], [k([{ status: 'active', parentValue: null, sort: 3, meaning: '남', value: '1' }])])).toEqual([]);
  });
  it('[05] 같은 종류 · 이름이 3만 행 몰려도 5초 안', () => {
    const N = 30_000;
    const cs = Array.from({ length: N }, (_x, i) => cur('word', `W${i}`, '가', { abbr: `A${i}` })), fs = Array.from({ length: N }, (_x, i) => file('word', '가', { abbr: `B${N - i}` }));
    const org = Array.from({ length: N }, (_x, i) => cur('word', `O${i}`, '가', { abbr: `C${i}` }));
    const at = Date.now();
    expect(commonDiff(cs, fs, org).rows).toHaveLength(N);
    const add = commonDiff([], fs, org).rows;
    const issue = commonIssuer({ org: [...org, ...org.map((o) => ({ ...o, id: `${o.id}x`, abbr: 'SAME' }))], words: [{ name: '가' }] });
    add.forEach((r) => issue(r));
    add.forEach((r) => issue({ ...r, abbr: 'SAME' }));
    expect(Date.now() - at).toBeLessThan(5000);
  });
  it('[09] 모델 사용 수는 보는 사람의 범위로 — 경고 · 집계가 거기서 나온다(R-28)', () => {
    const r = { change: 'retire' as const, kind: 'domain' as const, name: '없음V1', abbr: '', itemId: 'D1' };
    const base = commonIssuer({ org: [], words: [] })(r);
    expect(base).toEqual([]);
    expect(commonSeen({ ...r, issues: base }, 2)).toEqual({ issues: [{ code: 'retired_used', level: 'warn', n: 0, uses: 2, items: [] }], level: 'warn', uses: 2 });
    expect(commonSeen({ ...r, issues: base }, 0)).toEqual({ issues: [], level: null, uses: 0 });
    const hit = [{ code: 'retired_used' as const, level: 'warn' as const, n: 1, items: [] }];
    expect(commonSeen({ ...r, issues: hit }, 3).issues).toEqual([{ ...hit[0], uses: 3 }]);
    expect(commonSeen({ ...r, change: 'change', issues: [] }, 3)).toMatchObject({ issues: [], level: null, uses: 3 });
    const c = { ...emptyCommonCounts(), retire: 3, warn: 1 };
    const rows = [{ itemId: 'D1', issues: [] }, { itemId: 'D2', issues: hit }, { itemId: 'D3', issues: [] }];
    expect(commonCountsSeen(c, rows, (id) => (id === 'D3' ? 0 : 5)).warn).toBe(2);
    expect(commonCountsSeen(c, rows, () => 0)).toEqual(c);
  });
});

describe('코드값', () => {
  const v = (value: string, meaning: string, sort = 1) => ({ value, meaning, sort, parentValue: null, status: 'active' as const });
  it('[BH-std-common-037] 지금 값 + 새 값 — 빠진 값은 지우지 않고 이름은 새 판대로', () => {
    expect(commonCodeValues([v('1', '가'), v('2', '나', 2)], [v('2', '나나'), v('3', '다')])!.map((x) => [x.value, x.meaning, x.sort])).toEqual([['1', '가', 1], ['2', '나나', 2], ['3', '다', 3]]);
    expect(commonCodeValues([v('1', '가')], [v('1', '가')])).toBeNull();
  });
  it('[BH-std-common-024] 보완이 있으면 보완 값 그대로', () => {
    expect(commonCodeValues([v('1', '가')], [v('9', '자')], [v('1', '가'), v('2', '나')])!.map((x) => x.value)).toEqual(['1', '2']);
    expect(commonCodeValues([v('1', '가')], [v('9', '자')], [v('1', '가')])).toBeNull();
  });
});

describe('[BH-std-common-038][BH-std-common-054] 충돌 검토', () => {
  const org = [
    cur('word', 'WO1', '산출물', { abbr: 'DLVRBL' }), cur('term', 'TO1', '요청고객명', { abbr: 'REQ_CUST_NM', values: { domain: '명V100' } }), cur('term', 'TO2', '요청부서명', { abbr: 'REQ_DEPT_NM', values: { domain: '명V100' } }),
    cur('term', 'TO9', '고객중지명', { abbr: 'X', retired: true, values: { domain: '명V100' } }),
  ];
  const words = ['요청', '고객', '명', '부서', '산출물'].map((name, i) => ({ id: `W${i}`, name }));
  const issue = commonIssuer({ org, words });
  const of = (curs: CommonCurrentItem[], files: CommonFileItem[]) => issue(commonDiff(curs, files, org).rows[0]!);
  it('① 같은 이름 · 다른 약어/도메인 — 막음', () => expect(of([], [file('term', '요청부서명', { abbr: 'REQ_DEPT_NM', values: { domain: '명V200' } })])).toEqual([{ code: 'same_name', level: 'block', n: 1, items: [{ id: 'TO2', name: '요청부서명', abbr: 'REQ_DEPT_NM', domain: '명V100' }] }]));
  it('② 같은 약어 · 다른 이름 — 막음(같은 종류끼리)', () => {
    expect(of([], [file('word', '납품물', { abbr: 'DLVRBL' })])[0]).toMatchObject({ code: 'same_abbr', level: 'block', items: [{ id: 'WO1' }] });
    expect(of([], [file('term', '납품물', { abbr: 'DLVRBL' })])).toEqual([]);
  });
  it('③ 같은 단어 조합의 기관 용어 — 경고(순서 무관)', () => expect(of([], [file('term', '고객요청명', { abbr: 'CUST_REQ_NM' })])[0]).toMatchObject({ code: 'same_words', level: 'warn', n: 1, items: [{ id: 'TO1' }] }));
  it('④ 폐기인데 기관 용어 · 모델에서 씀 — 경고', () => {
    expect(of([cur('word', 'W0', '요청')], [file('word', '요청', { retired: true })])[0]).toMatchObject({ code: 'retired_used', level: 'warn', n: 2 });
    expect(of([cur('word', 'W8', '전혀')], [file('word', '전혀', { retired: true })])).toEqual([]);
  });
  it('⑤ 공통 도메인 변경 — 그 도메인의 기관 용어에 영향(사용 중만)', () => expect(of([cur('domain', 'D2', '명V100')], [file('domain', '명V100', { values: { length: 200 } })])[0]).toMatchObject({ code: 'domain_used', level: 'warn', n: 2 }));
  it('막음이 있으면 고를 수 없다', () => {
    const r = { change: 'add' as const, missing: false, issues: of([], [file('word', '납품물', { abbr: 'DLVRBL' })]) };
    expect([commonDefaultPick(r), commonPickDeny(r)]).toEqual([false, '기관 항목과 충돌 — DA가 먼저 정리한 뒤 고를 수 있습니다']);
    expect([commonDefaultPick({ ...r, issues: [] }), commonPickDeny({ ...r, issues: [] })]).toEqual([true, null]);
  });
  it('[BH-std-common-055] 보고서 CSV — 수식으로 시작하는 값에 작은따옴표 · BOM', () => {
    const csv = commonReportCsv([{ change: 'add', kind: 'word', name: '=납품', itemId: null, issues: [{ code: 'same_abbr', level: 'block', n: 1, items: [{ id: 'WO1', name: '산출"물', abbr: 'D', domain: null }] }] }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')).toEqual(['"번호","수준","구분","종류","이름","항목 ID","내용"', '"②","막음","신규","단어","\'=납품","","같은 약어를 기관 항목이 이미 씀: ‘산출""물’(WO1)"', '']);
  });
  it('3만 행도 5초 안에', () => {
    const many = Array.from({ length: 30_000 }, (_x, i) => file('term', `고객${i}요청명`, { abbr: `A${i}`, values: { domain: '명V100' } }));
    const at = Date.now();
    const rows = commonDiff([], many, org).rows;
    rows.forEach((r) => issue(r));
    expect(rows).toHaveLength(30_000);
    expect(Date.now() - at).toBeLessThan(5000);
  });
});

describe('막는 조건', () => {
  const ok = { role: true, ver: '2026.05', round: 9, current: { ver: '2025.11', round: 8 }, open: false, picked: 3, blocked: 0 };
  it('[BH-std-common-028][BH-std-common-029][BH-std-common-052] 올리기 · 차수', () => {
    expect(commonUploadDeny({ ver: '2026.05', current: ok.current, open: false })).toBeNull();
    expect(commonUploadDeny({ ver: '2025.11', current: ok.current, open: false })).toBe('done');
    expect(commonUploadDeny({ ver: '2026.05', current: ok.current, open: true })).toBe('open');
    expect(commonUploadDeny({ ver: '2025.11', current: null, open: false })).toBeNull();
    expect([commonRoundProblem(9, 8), commonRoundProblem(8, 8), commonRoundProblem(9.5, 8)]).toEqual([null, '제정 차수는 지금 차수(8차)보다 커야 합니다', '제정 차수는 지금 차수(8차)보다 커야 합니다']);
    expect(commonEditionLabel({ round: 9, ver: '2026.05' })).toBe('9차(2026.05)');
  });
  it('[BH-std-common-045] 신청', () => {
    expect(commonSubmitDeny(ok)).toBeNull();
    expect(commonSubmitDeny({ ...ok, role: false })).toBe('role');
    expect(commonSubmitDeny({ ...ok, open: true })).toBe('open');
    expect(commonSubmitDeny({ ...ok, ver: '2025.11' })).toBe('done');
    expect(commonSubmitDeny({ ...ok, round: 8 })).toBe('round');
    expect(commonSubmitDeny({ ...ok, picked: 0 })).toBe('empty');
    expect(commonSubmitDeny({ ...ok, blocked: 1 })).toBe('blocked');
  });
  it('공통 항목은 공통표준 신청 문서에서만 바꾼다', () => {
    for (const s of ['basket', 'excel'] as const) expect(commonLocked({ op: 'change', src: 'common' }, s)).toBe(true);
    expect(commonLocked({ op: 'retire', src: 'common' }, 'common')).toBe(false);
    expect(commonLocked({ op: 'delete', src: 'common' }, 'common')).toBe(true);
    expect(commonLocked({ op: 'change', src: 'org' }, 'common')).toBe(true);
    expect(commonLocked({ op: 'change', src: 'org' }, 'basket')).toBe(false);
    expect(commonLocked({ op: 'add', src: null }, 'basket')).toBe(false);
  });
});

describe('차수 사이 비교', () => {
  it('항목 id로 짝짓는다 — 한쪽에만 · 값 · 상태', () => {
    const a = [cur('word', 'W1', '가', { abbr: 'A' }), cur('word', 'W2', '나'), cur('word', 'W4', '라')], b = [cur('word', 'W1', '가', { abbr: 'B' }), cur('word', 'W2', '나', { retired: true }), cur('word', 'W3', '다'), cur('word', 'W4', '라')];
    expect(commonCompare(a, b).map((x) => [x.change, x.id, x.fields])).toEqual([['change', 'W1', { abbr: { before: 'A', after: 'B' } }], ['retire', 'W2', { status: { before: 'active', after: 'retired' } }], ['add', 'W3', {}]]);
  });
});
