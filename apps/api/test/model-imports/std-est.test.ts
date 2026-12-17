import { describe, expect, it } from 'vitest';
import { stdJudge, type CheckCtxInput } from '@neodb/rules';
import { defaultCheckPolicy } from '@neodb/domain';
import { importStdOf, stdEstColumns, stdEstOf } from '../../src/model-imports/std-est.js';
import { pickStdTerm, stdMarkOf, stdPickOf, type StdTermRef, type StdTerms } from '../../src/model-imports/ddl-upload.service.js';
import { importStdKey } from '@neodb/model-doc';

const word = (name: string, abbr: string, status: 'active' | 'retired' = 'active') => ({ id: `W-${name}`, kind: 'word' as const, name, abbr, ver: 1, status, syn: [], forbid: [], isFormat: false });
const ctx = (open: string[] = []): CheckCtxInput => ({
  dict: [word('고객', 'CUST'), word('명', 'NM'), word('부서', 'DEPT'), word('코드', 'CD')],
  open: open.map((n) => ({ doc: null, item: { key: n, kind: 'word', op: 'add', name: n, abbr: 'X' } })) as CheckCtxInput['open'],
});

describe('[F-1727] 가져오기 표준 상태(stdMarkOf) ↔ 다시 판정(rules stdJudge) — 같은 입력 비교(맞춤 규칙: std-est.ts 머리)', () => {
  const term = (name: string, abbr: string) => ({ id: `T-${name}`, kind: 'term' as const, name, abbr, ver: 1, status: 'active', syn: [], forbid: [], isFormat: false });
  const entries = [word('고객', 'CUST'), word('명', 'NM'), word('부서', 'DEPT'), word('코드', 'CD'), term('고객명', 'CUST_NM')];
  const open = [
    { doc: null, item: { key: 'k1', kind: 'term', op: 'add', name: '부서코드', abbr: 'DEPT_CD' } },
    { doc: null, item: { key: 'k2', kind: 'word', op: 'add', name: '빙글', abbr: 'BG' } },
  ] as unknown as CheckCtxInput['open'];
  // 이름 · 물리명 — 사용 용어 · 단어로 나뉨(용어 없음) · 결재 중 용어 · 결재 중 단어 · 모르는 단어 · 비대상 규칙(등록일시 · REG_DT)
  const cols: Array<[string, string]> = [['고객명', 'CUST_NM'], ['고객코드', 'CUST_CD'], ['부서코드', 'DEPT_CD'], ['빙글코드', 'BG_CD'], ['미상명', 'MS_NM'], ['등록일시', 'REG_DT']];
  it('가져오기 s(목업 이름 기준 ok · comb · unreg)를 그대로 쓴 모델을 다시 판정하면 — ok → OK · comb → 조합(T-COMB) · 결재 중 용어 comb → 신청 중(T-WAIT) · 결재 중 단어 unreg → W-PEND · 모르는 단어 unreg → W-UNREG · 비대상 규칙 unreg → 비대상(X-NA-RULE)', () => {
    const mark = stdMarkOf(new Set(['고객명']), { dict: entries, open });
    const s = cols.map(([n]) => mark(n));
    expect(s).toEqual(['ok', 'comb', 'comb', 'unreg', 'unreg', 'unreg']);
    const attrs = cols.map(([name, phys], i) => ({ id: `a${i}`, name, phys, type: 'V', len: 20, pk: i === 0, nn: i === 0, desc: '' }));
    const model = { entities: [{ id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs }], relations: [], extra: { attrs: Object.fromEntries(attrs.map((a, i) => [a.id, { s: s[i] }])) } } as never;
    const rows = stdJudge(model, { entries, open }, { policy: defaultCheckPolicy() });
    expect(rows.map((r) => [r.a, r.s, r.code])).toEqual([
      ['고객명', 'ok', 'OK'], ['고객코드', 'comb', 'T-COMB'], ['부서코드', 'req', 'T-WAIT'], ['빙글코드', 'unreg', 'W-PEND'], ['미상명', 'unreg', 'W-UNREG'], ['등록일시', 'na', 'X-NA-RULE'],
    ]);
  });
});

describe('stdEst — 사전 기준 표준 예상(F-735 ①)', () => {
  it('[BH-import-excel-090] 사용 용어 = term · 단어로 모두 나뉨 = comb · 모르는 조각 = 미등록 단어(서로 다른 것만 · 처음 나온 순 · 앞 5개)', () => {
    const r = stdEstOf(['고객명', '부서코드', '빙글코드', '빙글명', '가a', '나b', '다c', '라d', '마e'], new Set(['고객명']), ctx(), 2);
    expect(r).toEqual({ cols: 9, term: 1, comb: 1, unreg: 6, unregWords: ['빙글', '가a', '나b', '다c', '라d'], pend: 2 });
  });

  it('[BH-import-excel-090] 결재 중인 신규 단어로만 나뉘면 comb가 아니다(목업 decompose ok = 신청 중 단어 없음) · 미등록 단어도 아니다', () => {
    expect(stdEstOf(['빙글코드'], new Set(), ctx(['빙글']), 0)).toEqual({ cols: 1, term: 0, comb: 0, unreg: 0, unregWords: [], pend: 0 });
  });

  it('[BH-import-excel-090] 대상 컬럼 = 반영 가능한 테이블(추가 · 되살리기)만 — 건너뜀 · 제외 테이블 컬럼은 세지 않는다', () => {
    const col = (logical: string) => ({ logical }) as never;
    const draft = { tables: [
      { phys: 'A', columns: [col('고객명'), col('부서코드')] }, { phys: 'B', columns: [col('빙글')] },
      { phys: 'C', columns: [col('코드')] }, { phys: 'D', columns: [col('명')] },
    ] } as never;
    const plan = { tables: [{ phys: 'A', action: 'add' }, { phys: 'B', action: 'skip' }, { phys: 'C', action: 'revive' }, { phys: 'D', action: 'exclude' }] } as never;
    expect(stdEstColumns(draft, plan)).toEqual(['고객명', '부서코드', '코드']);
    expect(stdEstOf([], new Set(), ctx(), 0)).toEqual({ cols: 0, term: 0, comb: 0, unreg: 0, unregWords: [], pend: 0 });
  });

  it('[BH-import-excel-090][TPG6F19-06] 파일 전체 막힘(summary.blocking > 0 — commitGate blocked)이면 가져올 컬럼 0개(목업 import-excel.html 488 ‘막힘(가져올 컬럼 0개)’) — 반영 가능한 테이블이 남아 있어도', () => {
    const draft = { tables: [{ phys: 'A', columns: [{ logical: '고객명' }] }] } as never;
    const tables = [{ phys: 'A', action: 'add' }];
    expect(stdEstColumns(draft, { tables, summary: { blocking: 0 } } as never)).toEqual(['고객명']);
    expect(stdEstColumns(draft, { tables, summary: { blocking: 1 } } as never)).toEqual([]);
  });
});

describe('importStdOf — 가져온 속성의 표준 상태(T-P5-G6F6 · BH-import-021 · 목업 import.html 253줄 stdOf)', () => {
  const ref = (id: string, abbr: string, system = false): StdTermRef => ({ id, abbr, system });
  const terms = (m: Record<string, StdTermRef[]>): StdTerms => new Map(Object.entries(m));
  const k = importStdKey;

  it('[BH-import-021] 사용 용어 = ok · 단어로 모두 나뉨 = comb · 그 밖 unreg — DDL 리버스 점검 stdMarkOf와 같은 규칙', () => {
    const cols = [{ logical: '고객명', phys: 'CUST_NM' }, { logical: '부서코드', phys: 'DEPT_CD' }, { logical: '빙글코드', phys: 'BG_CD' }, { logical: '고객명', phys: 'cust_nm' }];
    const tm = terms({ 고객명: [ref('T-고객명', 'CUST_NM')] });
    const r = importStdOf(cols, tm, ctx());
    expect(r).toEqual({ [k('고객명', 'CUST_NM')]: { s: 'ok', term: 'T-고객명' }, [k('부서코드', 'DEPT_CD')]: { s: 'comb' }, [k('빙글코드', 'BG_CD')]: { s: 'unreg' } });
    const same = stdMarkOf(tm, ctx());
    for (const c of cols) expect(r[k(c.logical, c.phys)]!.s).toBe(same(c.logical, c.phys));
  });

  it('[BH-import-021] 결재 중 신규 단어로만 나뉘면 unreg(아직 사용 단어 아님)', () => {
    expect(importStdOf([{ logical: '빙글코드', phys: 'BG_CD' }], new Map(), ctx(['빙글']))).toEqual({ [k('빙글코드', 'BG_CD')]: { s: 'unreg' } });
  });

  it('[D-182] 물리명 비교 경계 — 대소문자 무시 ok · 용어에 물리명 없음 ok · 이름만 같고 물리명 다름 comb(단어 분해가 안 돼도 — 목업 ph.length) · 컬럼 물리명 없음 ok', () => {
    const tm = terms({ 고객명: [ref('T1', 'CUST_NM')], 미상명: [ref('T2', 'MS_NM')], 비고: [ref('T3', '')] });
    const pick = stdPickOf(tm, ctx());
    expect(pick('고객명', 'cust_nm')).toEqual({ s: 'ok', term: 'T1' });
    expect(pick('고객명', ' Cust_Nm ')).toEqual({ s: 'ok', term: 'T1' });
    expect(pick('고객명', 'CUST_NAME')).toEqual({ s: 'comb' });
    expect(pick('미상명', 'MISANG_NM')).toEqual({ s: 'comb' }); // ‘미상’은 모르는 단어지만 같은 이름 용어가 있어 comb(사전에 있음)
    expect(pick('비고', 'RMK')).toEqual({ s: 'ok', term: 'T3' });
    expect(pick('고객명', '')).toEqual({ s: 'ok', term: 'T1' });
    expect(pick('고객명')).toEqual({ s: 'ok', term: 'T1' });
    // DDL 리버스 점검 판정(stdMarkOf)도 같다 — 이름만 같으면 표준 미매핑(comb)
    expect(stdMarkOf(tm, ctx())('고객명', 'CUST_NAME')).toBe('comb');
  });

  it('[D-181] 같은 이름 용어가 여럿이면 물리명 일치 > 물리명 없음, 같은 순위면 대상 시스템 전용 > 기관 공통 > id 순', () => {
    expect(pickStdTerm([ref('C1', 'CUST_NM'), ref('S1', 'CUST_NM', true)], 'CUST_NM')?.id).toBe('S1');
    expect(pickStdTerm([ref('S0', '', true), ref('C1', 'CUST_NM')], 'CUST_NM')?.id).toBe('C1');
    expect(pickStdTerm([ref('C2', 'CUST_NM'), ref('C1', 'cust_nm')], 'CUST_NM')?.id).toBe('C1');
    expect(pickStdTerm([ref('C1', 'CUST_NAME'), ref('S1', 'CUST_NO', true)], 'CUST_NM')).toBeUndefined();
    expect(pickStdTerm([ref('C1', 'CUST_NAME'), ref('S1', 'CUST_NO', true)], null)?.id).toBe('S1');
    expect(pickStdTerm([], 'X')).toBeUndefined();
  });

  it('이름만 아는 입력(Set — 계획 미리 보기와 같은 입력)은 물리명 · 용어 id 없이 이름만 본다', () => {
    expect(stdPickOf(new Set(['고객명']), ctx())('고객명', 'ANY')).toEqual({ s: 'ok' });
  });
});
