import { describe, expect, it } from 'vitest';
import { commonEditionLabel, emptyCommonCounts, type CommonCurrentItem, type CommonFileItem } from '@neodb/domain';
import { commonCodeValues, commonCompare, commonCounts, commonDefaultPick, commonDiff, commonIssuer, commonLocked, commonPickDeny, commonReportCsv, commonRoundProblem, commonSubmitDeny, commonUploadDeny } from '@neodb/rules';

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
  const issue = commonIssuer({ org, words, uses: (id) => (id === 'D1' ? 2 : 0) });
  const of = (curs: CommonCurrentItem[], files: CommonFileItem[]) => issue(commonDiff(curs, files, org).rows[0]!);
  it('① 같은 이름 · 다른 약어/도메인 — 막음', () => expect(of([], [file('term', '요청부서명', { abbr: 'REQ_DEPT_NM', values: { domain: '명V200' } })])).toEqual([{ code: 'same_name', level: 'block', n: 1, items: [{ id: 'TO2', name: '요청부서명', abbr: 'REQ_DEPT_NM', domain: '명V100' }] }]));
  it('② 같은 약어 · 다른 이름 — 막음(같은 종류끼리)', () => {
    expect(of([], [file('word', '납품물', { abbr: 'DLVRBL' })])[0]).toMatchObject({ code: 'same_abbr', level: 'block', items: [{ id: 'WO1' }] });
    expect(of([], [file('term', '납품물', { abbr: 'DLVRBL' })])).toEqual([]);
  });
  it('③ 같은 단어 조합의 기관 용어 — 경고(순서 무관)', () => expect(of([], [file('term', '고객요청명', { abbr: 'CUST_REQ_NM' })])[0]).toMatchObject({ code: 'same_words', level: 'warn', n: 1, items: [{ id: 'TO1' }] }));
  it('④ 폐기인데 기관 용어 · 모델에서 씀 — 경고', () => {
    expect(of([cur('word', 'W0', '요청')], [file('word', '요청', { retired: true })])[0]).toMatchObject({ code: 'retired_used', level: 'warn', n: 2 });
    expect(of([cur('domain', 'D1', '없음V1')], [file('domain', '없음V1', { retired: true })])[0]).toMatchObject({ code: 'retired_used', n: 0, uses: 2 });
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
