import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { classifyDictRows, pairDictRow, type DictBatchCtx, type DictBatchKindR, type DictRowInput } from '@neodb/rules';
import {
  collectDupIds, DictIndex, DictJudgeStream, dictRowSig, pairNameOf, pairWithIndex, rowDictFor, setCodeFileVals, trustedHidden, zeroRule,
} from '../src/jobs/dict-batch-judge.js';

// T-P3-102 — worker 흘려 판정 · 사전 색인이 rules classifyDictRows(전체 사전 · 전체 행)와 같은 판정을 내는가.
const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT: CheckDictEntry[] = [
  W('W-1', '산출물', 'DLVRBL'), W('W-2', '승인', 'APRV'), W('W-3', '일자', 'YMD', { isFormat: true }), W('W-4', '검사', 'INSP'), W('W-5', '결과', 'RSLT'),
  W('W-6', '의견', 'OPNN'), W('W-7', '내용', 'CN', { isFormat: true }), W('W-8', '검', 'GM'), W('W-9', '사결과', 'SRSLT'), W('W-10', '제출자', 'SBMTR'),
  W('W-11', '명', 'NM', { isFormat: true }), W('W-12', '금액', 'AMT', { isFormat: true }), W('W-13', '고객', 'CUST', { forbid: ['손님'] }), W('W-14', '번호', 'NO', { isFormat: true }),
  W('W-15', '보류어', 'HOLD', { status: 'retired' }), W('W-16', '주문', 'ORDR'), W('W-17', '주문서', 'ORDRS'), W('W-18', '서', 'DOC'),
  { id: 'D-1', kind: 'domain', name: '연월일C8', abbr: '', ver: 1, status: 'active' },
  { id: 'D-2', kind: 'domain', name: '내용V1000', abbr: '', ver: 3, status: 'active' },
  { id: 'D-3', kind: 'domain', name: '명V100', abbr: '', ver: 1, status: 'active' },
  { id: 'D-4', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
  { id: 'T-1', kind: 'term', name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', ver: 2, status: 'active' },
  { id: 'T-2', kind: 'term', name: '고객번호', abbr: 'CUST_NO', ver: 1, status: 'active' },
  { id: 'T-3', kind: 'term', name: '주문일자', abbr: 'ORDR_YMD', ver: 4, status: 'active' },
  { id: 'C-1', kind: 'code', name: '성별코드', abbr: '', ver: 1, status: 'active' },
];
const CUR: Record<string, DictRowInput['values']> = {
  'T-1': { name: '산출물제출자명', dom: '명V100', desc: '제출한 사람', abbr: 'DLVRBL_SBMTR_NM' },
  'T-2': { name: '고객번호', dom: '번호V20', desc: '고객 0012 번호', abbr: 'CUST_NO' },
  'T-3': { name: '주문일자', dom: '연월일C8', desc: '주문한 날', abbr: 'ORDR_YMD' },
  'W-1': { name: '산출물', abbr: 'DLVRBL', eng: 'Deliverable', desc: '' },
  'W-13': { name: '고객', abbr: 'CUST', eng: 'Customer', desc: '' },
  'D-2': { name: '내용V1000', dg: '내용', type: 'V', len: '1000', scale: '', desc: '' },
};
const CTX: DictBatchCtx = {
  dict: DICT,
  policy: defaultCheckPolicy(),
  classes: [{ name: '연월일', fw: '일자', group: 'G1', active: true }, { name: '내용', fw: '내용', group: 'G2', active: true }, { name: '명', fw: '명', group: 'G2', active: true },
    { name: '금액', fw: '금액', group: 'G3', active: true }, { name: '번호', fw: '번호', group: 'G2', active: true }],
  groups: [{ id: 'G1', name: '날짜', active: true }, { id: 'G2', name: '문자', active: true }, { id: 'G3', name: '숫자', active: true }],
  types: [{ ab: 'C', n: '문자(고정)', arg: 'n', active: true, scope: '공통' }, { ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: '공통' }, { ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' }],
  open: [
    { doc: 'DR-9', docId: 'DR-9', item: { kind: 'word', op: 'add', name: '배송', abbr: 'DLVR' } },
    { doc: null, docId: 'DR-8', item: { kind: 'word', op: 'add', name: '반품', abbr: 'RTRN' } },
  ],
  edits: { 'T-3': { docId: 'DR-7', doc: null } },
  codes: { 성별코드: { id: 'C-1', len: 2, dom: '코드C2', vals: [{ v: '01', nm: '남', ord: 1 }, { v: '02', nm: '여', ord: 2 }] } },
  baseline: [{ itemId: 'T-1', ver: 2, values: CUR['T-1']! }, { itemId: 'T-2', ver: 1, values: CUR['T-2']! }, { itemId: 'T-9', ver: 1, curVer: 3, values: { name: '빠진용어' } }],
};

/** 행 입력 — 서버가 하듯 짝짓기(pairDictRow) 결과로 cur를 채운다 */
const row = (kind: DictBatchKindR, n: number, values: DictRowInput['values'], o: Partial<DictRowInput> = {}): DictRowInput => {
  const e = pairDictRow({ kind, itemId: o.itemId ?? null, values }, DICT).entry;
  return { kind, n, r: n + 1, values, ...(e ? { cur: { id: e.id, ver: e.ver, values: CUR[e.id] ?? { name: e.name, abbr: e.abbr } } } : {}), ...o };
};

const TERMS: DictRowInput[] = [
  row('term', 1, { name: '산출물승인일자', dom: '연월일C8', desc: '' }),
  row('term', 2, { name: '산출물제출자명', dom: '명V100', desc: '제출한 사람' }, { itemId: 'T-1', itemVer: 2 }),
  row('term', 3, { name: '산출물제출자명', dom: '명V100', desc: '바뀐 설명' }, { itemId: 'T-1', itemVer: 2 }),
  row('term', 4, { name: '검사결과내용', dom: '내용V1000', desc: '' }),
  row('term', 5, { name: '검사결과내용', dom: '내용V1000', desc: '같은 이름' }),
  row('term', 6, { name: '배송일자', dom: '연월일C8', desc: '' }),
  row('term', 7, { name: '반품일자', dom: '연월일C8', desc: '' }),
  row('term', 8, { name: '모르는말일자', dom: '연월일C8', desc: '' }),
  row('term', 9, { name: '손님', dom: '명V100', desc: '' }),
  row('term', 10, { name: '주문일자', dom: '연월일C8', desc: '바꿈' }, { itemId: 'T-3', itemVer: 4 }),
  row('term', 11, { name: '주문서번호', dom: '번호V20', desc: '' }),
  row('term', 12, { name: '주문서번호', dom: '번호V20', desc: '' }, { pick: 1 }),
  row('term', 13, { name: '고객번호', dom: '없는도메인', desc: '' }),
  row('term', 14, { name: '보류어명', dom: '명V100', desc: '' }),
  row('term', 15, { name: '', dom: '', desc: '' }),
];
const WORDS: DictRowInput[] = [
  row('word', 1, { name: '배송', abbr: 'DLVR', eng: 'Delivery', desc: '' }),
  row('word', 2, { name: '배송', abbr: 'DLV', eng: 'Delivery', desc: '' }),
  row('word', 3, { name: '접수', abbr: 'CUST', eng: 'Receipt', desc: '' }),
  row('word', 4, { name: '접수처', abbr: 'CUSTX', eng: 'Desk', desc: '' }),
  row('word', 5, { name: '산출물', abbr: 'DLVRBL', eng: 'Deliverables', desc: '' }),
  row('word', 6, { name: '손님', abbr: 'GST', eng: 'Guest', desc: '' }),
  row('word', 7, { name: '처리', abbr: 'PRC', eng: 'Process', desc: '' }),
  row('word', 8, { name: '처리', abbr: 'PRC', eng: 'Process', desc: '' }),
  row('word', 9, { name: '열람', abbr: 'DL', eng: 'View', desc: '' }),
];
const DOMAINS: DictRowInput[] = [
  row('domain', 1, { dg: '내용', type: 'V', len: '1000', scale: '', desc: 'x' }),
  row('domain', 2, { dg: '금액', type: 'N', len: '18', scale: '2', desc: '' }),
  row('domain', 3, { dg: '없음', type: 'V', len: '10', scale: '', desc: '' }),
  row('domain', 4, { dg: '금액', type: 'N', len: '18', scale: '2', desc: '' }),
];
const CODES: DictRowInput[] = [
  row('code', 1, { grp: '성별코드', v: '01', nm: '남', ord: '1' }),
  row('code', 2, { grp: '성별코드', v: '02', nm: '여자', ord: '2' }),
  row('code', 3, { grp: '성별코드', v: '03', nm: '기타', ord: '3' }),
  row('code', 4, { grp: '성별코드', v: '03', nm: '기타2', ord: '4' }),
  row('code', 5, { grp: '성별코드', v: '4', nm: '넷', ord: '5' }),
  row('code', 6, { grp: '새코드', v: 'A', nm: '가', ord: '1' }),
];

function streamed(rows: readonly DictRowInput[], ctx: DictBatchCtx, narrow: boolean) {
  const d = collectDupIds();
  for (const x of rows) if (x.itemId) d.add(x.itemId, x.n, x.r);
  const idx = new DictIndex(ctx.dict);
  const s = new DictJudgeStream(ctx, d.map, narrow ? (x) => ({ ...ctx, dict: rowDictFor(idx, x) }) : undefined);
  return [...rows.map((x) => s.judge(x)), ...s.missing()];
}

describe('흘려 판정 = rules classifyDictRows', () => {
  for (const [kind, rows] of [['term', TERMS], ['word', WORDS], ['domain', DOMAINS], ['code', CODES]] as const) {
    it(`[T-P3-102] ${kind} — 한 행씩 + 좁힌 사전(색인)도 전체 사전 · 전체 행 판정과 같다`, () => {
      const ctx = kind === 'term' ? CTX : { ...CTX, baseline: [] };
      const want = classifyDictRows(rows, ctx);
      expect(streamed(rows, ctx, false)).toEqual(want);
      expect(streamed(rows, ctx, true)).toEqual(want);
      // 판정이 여러 갈래를 지나는지(시험 자체가 약하지 않게)
      expect(new Set(want.map((j) => j.st)).size).toBeGreaterThanOrEqual(kind === 'term' ? 6 : 3);
    });
  }

  it('[S-23][T-P3-G6F1] 코드값 — 파일 밖 저장 값의 검수 기준 위반(그룹 오류)도 흘려 판정이 setCodeFileVals로 rules classifyDictRows와 같다', () => {
    const meta = () => ({ id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 10, vals: [{ v: '0009', nm: '기존 0-9', ord: 9 }, { v: '0008', nm: '기존 0-8', ord: 8 }] });
    const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp: '상태', v, nm, ord: String(n) } });
    // 셋째 묶음: 0008 행이 자기 오류(코드값명 위반)라 신청에서 빠진다 — 0008은 덮지 못해 0009 행도 그룹 오류(재리뷰 1 · G6F1-01)
    for (const rows of [[code(1, '0001', '하나'), code(2, '0009', '아홉')], [code(1, '0009', '아홉'), code(2, '0008', '여덟')], [code(1, '0009', '아홉'), code(2, '0008', '여덟 0-8')]]) {
      const want = classifyDictRows(rows, { ...CTX, codes: { 상태: meta() }, baseline: [] });
      const ctx: DictBatchCtx = { ...CTX, codes: { 상태: meta() }, baseline: [] };
      setCodeFileVals(ctx, rows.map((x) => ({ grp: x.values.grp!, v: x.values.v!, nm: x.values.nm! })));
      const s = new DictJudgeStream(ctx, new Map());
      expect(rows.map((x) => s.judge(x))).toEqual(want);
    }
    // 첫 묶음: 0008(파일에 없음)이 막혀 두 행 모두 그룹 오류, 둘째 묶음: 둘 다 덮어 통과
    expect(classifyDictRows([code(1, '0001', '하나'), code(2, '0009', '아홉')], { ...CTX, codes: { 상태: meta() }, baseline: [] }).map((j) => [j.st, j.bad])).toEqual([['err', 'grp'], ['err', 'grp']]);
    expect(classifyDictRows([code(1, '0009', '아홉'), code(2, '0008', '여덟')], { ...CTX, codes: { 상태: meta() }, baseline: [] }).map((j) => j.st)).toEqual(['chg', 'chg']);
    expect(classifyDictRows([code(1, '0009', '아홉'), code(2, '0008', '여덟 0-8')], { ...CTX, codes: { 상태: meta() }, baseline: [] }).map((j) => [j.st, j.bad])).toEqual([['err', 'grp'], ['err', 'nm']]);
    // 엑셀이 앞자리 0을 지운 값(X-ZERO — 숫자 칸)은 자기 오류라 덮지 못한다
    const z: DictBatchCtx = { ...CTX, codes: { 상태: { ...meta(), len: 4 } }, baseline: [] };
    setCodeFileVals(z, [{ grp: '상태', v: '0009', nm: '아홉' }, { grp: '상태', v: '8', nm: '여덟', numV: true }]);
    expect([...z.codes!['상태']!.fileVals!]).toEqual(['0009']);
  });

  it('[T-P3-102] TP3102-01 3방향 병합 뒤 값(지금 사전의 이름 · 약어)도 색인 후보에 — 병합된 이름의 금칙어 · 비슷한 약어 · 이름 안 단어가 전체 사전 판정과 같다', () => {
    // 파일 값 = 기준본 값인 칸은 병합에서 지금 값으로 바뀐다 — 파일 값으로만 좁히면 지금 값 쪽 후보가 빠진다
    const dict = [...DICT, W('W-20', '손님', 'GST', { ver: 2 }), W('W-21', '방문', 'CUSTO', { ver: 3 }),
      { id: 'T-20', kind: 'term' as const, name: '고객주문번호', abbr: 'CUST_ORDR_NO', ver: 2, status: 'active' as const }];
    const ctx: DictBatchCtx = { ...CTX, dict, baseline: [] };
    const rows: DictRowInput[] = [
      // 이름: 기준본 = 파일 '방문객', 지금 '손님'(W-13의 금칙어) → 병합 이름 '손님'
      { kind: 'word', n: 1, r: 2, values: { name: '방문객', abbr: 'GST', eng: 'Guest', desc: '바꿈' }, itemId: 'W-20', itemVer: 1,
        cur: { id: 'W-20', ver: 2, values: { name: '손님', abbr: 'GST', eng: 'Guest', desc: '' } }, base: { name: '방문객', abbr: 'GST', eng: 'Guest', desc: '' } },
      // 약어: 기준본 = 파일 'VST', 지금 'CUSTO'(W-13 CUST와 비슷) → 병합 약어 'CUSTO'
      { kind: 'word', n: 2, r: 3, values: { name: '방문', abbr: 'VST', eng: 'Visit2', desc: '' }, itemId: 'W-21', itemVer: 1,
        cur: { id: 'W-21', ver: 3, values: { name: '방문', abbr: 'CUSTO', eng: 'Visit', desc: '' } }, base: { name: '방문', abbr: 'VST', eng: 'Visit', desc: '' } },
    ];
    const terms: DictRowInput[] = [
      // 용어 이름: 기준본 = 파일 '모름이름', 지금 '고객주문번호' → 병합 이름의 단어(고객 · 주문 · 번호)
      { kind: 'term', n: 1, r: 2, values: { name: '모름이름', dom: '번호V20', desc: '새 설명' }, itemId: 'T-20', itemVer: 1,
        cur: { id: 'T-20', ver: 2, values: { name: '고객주문번호', abbr: 'CUST_ORDR_NO', dom: '번호V20', desc: '' } }, base: { name: '모름이름', abbr: 'CUST_ORDR_NO', dom: '번호V20', desc: '' } },
    ];
    for (const rs of [rows, terms]) {
      const want = classifyDictRows(rs, ctx);
      expect(streamed(rs, ctx, true)).toEqual(want);
    }
    // 시험이 약하지 않게 — 병합 값 때문에 막히거나 경고가 붙는다
    const w = classifyDictRows(rows, ctx);
    expect(w[0]!.st).toBe('err');
    expect(w[0]!.why).toContain('금칙어');
    expect(JSON.stringify(w[1]!.probs ?? w[1]!.warn)).toContain('CUST');
  });

  it('[T-P3-102] 같은 항목 ID 두 행 — 첫 행은 둘째 행을, 셋째 행 이후는 첫 행을 가리킨다(X-DUPID)', () => {
    const rows = [1, 2, 3].map((n) => row('term', n, { name: '산출물제출자명', dom: '명V100', desc: '' }, { itemId: 'T-1', itemVer: 2 }));
    const out = streamed(rows, { ...CTX, baseline: [] }, true);
    expect(out.map((j) => [j.st, j.rule, j.why])).toEqual([
      ['err', 'X-DUPID', '같은 항목 ID(T-1)가 3행에도 있음 — 행 복사?'],
      ['err', 'X-DUPID', '같은 항목 ID(T-1)가 2행에도 있음 — 행 복사?'],
      ['err', 'X-DUPID', '같은 항목 ID(T-1)가 2행에도 있음 — 행 복사?'],
    ]);
  });

  it('[T-P3-102] 판정 갈래 — 보류(같은 항목 변경 예약 · 다른 내용 결재 대기)는 waitDoc(보류 해제용)을, 볼 수 없는 문서는 doc null', () => {
    const out = streamed(TERMS, CTX, true);
    const t10 = out.find((j) => j.n === 10)!;
    expect([t10.st, t10.doc, t10.waitDoc]).toEqual(['waitDiff', null, 'DR-7']);
    const w = streamed([WORDS[0]!, { ...WORDS[1]!, n: 2 }].slice(1), { ...CTX, baseline: [] }, true);
    expect([w[0]!.st, w[0]!.doc, w[0]!.waitDoc]).toEqual(['waitDiff', 'DR-9', 'DR-9']);
    const missing = out.filter((j) => j.st === 'missing');
    expect(missing.map((j) => [j.n, j.itemId, j.curVer])).toEqual([[16, 'T-2', 1], [17, 'T-9', 3]]);
  });

  it('[BH-excel-import-052][F-1271] 빠짐 행 순번은 판정하지 않은 파일 행(범위 밖)까지 센 순번 뒤에서 이어진다 — 판정 행 최대보다 크면 그 뒤로', () => {
    const d = collectDupIds();
    const s = new DictJudgeStream(CTX, d.map);
    for (const x of TERMS.slice(0, 3)) s.judge(x);
    // 파일에 5행(4 · 5행은 범위 밖이라 판정하지 않음)
    const after = s.missing(5);
    expect(after.map((j) => j.n)).toEqual(after.map((_, i) => 6 + i));
    expect(after.length).toBeGreaterThan(0);
    // 넘긴 값이 판정 행 최대보다 작으면 판정 행 최대 뒤로(예전과 같다)
    const s2 = new DictJudgeStream(CTX, d.map);
    for (const x of TERMS.slice(0, 3)) s2.judge(x);
    expect(s2.missing(0)[0]!.n).toBe(Math.max(...TERMS.slice(0, 3).map((x) => x.n)) + 1);
  });

  it('[TP6G6B67-01] F-1140 — 쉼표 정책에서 기존 금액N15_2 행 + 신규 금액N15,2 행을 한 묶음으로: 묶음 안 중복 검사도 보존한 이름을 키로(공용 규칙과 같은 결과)', () => {
    const file = { dg: '금액', type: 'N', len: '15', scale: '2', desc: '설명' };
    const inputs: DictRowInput[] = [
      { kind: 'domain', n: 1, r: 2, values: file, itemId: 'D-1', itemVer: 1, cur: { id: 'D-1', ver: 1, values: { ...file, name: '금액N15_2' } } },
      { kind: 'domain', n: 2, r: 3, values: file },
    ];
    const ctx: DictBatchCtx = {
      dict: [{ id: 'D-1', kind: 'domain', name: '금액N15_2', abbr: '', ver: 1, status: 'active' }, W('W-1', '금액', 'AMT')],
      policy: defaultCheckPolicy(), groups: [{ id: 'g1', name: '식별', active: true }],
      classes: [{ name: '금액', fw: '금액', group: 'g1', active: true }],
      types: [{ ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' }],
    };
    const full = classifyDictRows(inputs, ctx);
    expect(full.map((j) => j.st)).toEqual(['same', 'new']);
    expect(full[1]!.rule).not.toBe('X-NAMEDUP');
    const s = new DictJudgeStream(ctx, collectDupIds().map);
    expect(inputs.map((x) => s.judge(x))).toEqual(full);
  });
});

describe('사전 색인', () => {
  it('[T-P3-102] 짝짓기 — 색인 후보로 rules pairDictRow와 같은 결과(ID · 이름+약어 · 도메인 이름 · 코드 이름)', () => {
    const idx = new DictIndex(DICT);
    const cases: Array<[DictBatchKindR, string | null, DictRowInput['values']]> = [
      ['term', 'T-1', { name: 'x' }], ['term', 'W-1', {}], ['term', null, { name: '고객번호', abbr: 'CUST_NO' }], ['term', null, { name: '고객번호', abbr: 'X' }],
      ['domain', null, { dg: '내용', type: 'V', len: '1000' }], ['code', null, { grp: '성별코드' }], ['word', null, { name: '고객', abbr: 'CUST' }],
    ];
    for (const [k, id, v] of cases) expect(pairWithIndex(idx, k, id, v)).toEqual(pairDictRow({ kind: k, itemId: id, values: v }, DICT).entry);
    expect(pairNameOf('domain', { name: '직접', dg: '내용' })).toBe('직접');
  });

  it('[T-P3-102] 행마다 좁힌 사전은 사전 크기와 상관없이 작다(10만 단어 사전에서 이름 안 단어만)', () => {
    const many: CheckDictEntry[] = [...DICT, ...Array.from({ length: 100_000 }, (_, i) => W(`X-${i}`, `낱말${i}`, `WD${i}`))];
    const idx = new DictIndex(many);
    const got = idx.rowDict('term', { name: '산출물승인일자', dom: '연월일C8' }, null);
    expect(got.map((x) => x.id)).toEqual(['W-1', 'W-2', 'W-3', 'D-1']);
    const w = idx.rowDict('word', { name: '접수', abbr: 'CUSTX' }, null);
    expect(w.map((x) => x.id)).toEqual(['W-13']);
  });
});

describe('숨김 열 서명 · 앞자리 0', () => {
  const KEY = 'test-sig-key';
  const hid = (o: Record<string, string>) => ({ _id: 'T-1', _ver: '2', _bl: 'BL-20261201-0900', ...o });
  it('[T-P3-102] 서명이 맞을 때만 항목 ID · 버전을 믿는다 — 키 없음 · 다른 키 · 바꾼 버전 · 꼴이 틀린 서명은 믿지 않음', () => {
    const sig = dictRowSig(KEY, { baselineId: 'BL-20261201-0900', itemId: 'T-1', ver: 2 });
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(trustedHidden(hid({ _sig: sig }), KEY)).toEqual({ itemId: 'T-1', itemVer: 2 });
    expect(trustedHidden(hid({ _sig: sig.toUpperCase() }), KEY)).toEqual({ itemId: 'T-1', itemVer: 2 });
    const none = { itemId: null, itemVer: null };
    expect(trustedHidden(hid({ _sig: sig }), null)).toEqual(none);
    expect(trustedHidden(hid({ _sig: sig }), 'other')).toEqual(none);
    expect(trustedHidden(hid({ _sig: sig, _ver: '3' }), KEY)).toEqual(none);
    expect(trustedHidden(hid({ _sig: 'abc' }), KEY)).toEqual(none);
    expect(trustedHidden(hid({ _sig: sig, _ver: '0' }), KEY)).toEqual(none);
    expect(trustedHidden({}, KEY)).toEqual(none);
  });

  it('[T-P3-102] X-ZERO — 숫자 셀 코드값이 도메인 길이보다 짧음 · 짝지은 항목 값에서 숫자 앞 0만 빠짐', () => {
    const code = CTX.codes!['성별코드']!;
    expect(zeroRule('code', { v: '1' }, { numeric: new Set(['v']), cur: null, code })).toEqual({ rule: 'X-ZERO', bad: 'v', why: "엑셀이 '01'를 숫자 1로 바꾼 흔적" });
    expect(zeroRule('code', { v: '1' }, { numeric: new Set(), cur: null, code })).toBeNull();
    expect(zeroRule('code', { v: '01' }, { numeric: new Set(['v']), cur: null, code })).toBeNull();
    const cur = { id: 'T-2', ver: 1, values: CUR['T-2']! };
    expect(zeroRule('term', { name: '고객번호', dom: '번호V20', desc: '고객 12 번호' }, { numeric: new Set(), cur, code: null })).toEqual({ rule: 'X-ZERO', bad: 'desc', why: "엑셀이 '고객 0012 번호'를 '고객 12 번호'로 바꾼 흔적" });
    expect(zeroRule('term', { name: '고객번호', dom: '번호V20', desc: '고객 13 번호' }, { numeric: new Set(), cur, code: null })).toBeNull();
    expect(zeroRule('term', { name: '고객번호' }, { numeric: new Set(), cur: null, code: null })).toBeNull();
  });
});

describe('T-P4-002b 도메인 영문약어명(F-1351 · BH-excel-import-075)', () => {
  it('[BH-excel-import-075][F-1351] 도메인 행의 좁힌 사전에 분류(도메인 그룹) 단어가 들어가 처음 판정도 약어를 계산한다 — 전체 사전 판정과 같은 값', () => {
    const idx = new DictIndex(DICT);
    const x: DictRowInput = { kind: 'domain', n: 1, r: 2, values: { dg: '명', type: 'V', len: '91', scale: '', desc: '' } };
    expect(rowDictFor(idx, x).map((e) => e.id)).toContain('W-11');
    const ctx: DictBatchCtx = { dict: DICT, policy: defaultCheckPolicy(), classes: [], groups: [], types: [{ ab: 'V', n: 'VARCHAR', arg: 'n', active: true }] as never, open: [] };
    const narrow = classifyDictRows([x], { ...ctx, dict: rowDictFor(idx, x) })[0]!;
    expect(narrow.values.abbr).toBe('NM_V91');
    expect(narrow.values.abbr).toBe(classifyDictRows([x], ctx)[0]!.values.abbr);
  });
});
