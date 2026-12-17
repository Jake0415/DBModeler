import { describe, expect, it } from 'vitest';
import { stdJudge, type CheckCtxInput } from '@neodb/rules';
import { defaultCheckPolicy } from '@neodb/domain';
import { importStdOf, stdEstColumns, stdEstOf } from '../../src/model-imports/std-est.js';
import { stdMarkOf } from '../../src/model-imports/ddl-upload.service.js';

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
  it('[BH-import-021] 사용 용어 = ok · 단어로 모두 나뉨 = comb · 그 밖 unreg — DDL 리버스 점검 stdMarkOf와 같은 규칙', () => {
    const names = ['고객명', '부서코드', '빙글코드', '고객명'];
    const r = importStdOf(names, new Set(['고객명']), ctx());
    expect(r).toEqual({ 고객명: 'ok', 부서코드: 'comb', 빙글코드: 'unreg' });
    const same = stdMarkOf(new Set(['고객명']), ctx());
    for (const n of names) expect(r[n]).toBe(same(n));
  });

  it('[BH-import-021] 결재 중 신규 단어로만 나뉘면 unreg(아직 사용 단어 아님)', () => {
    expect(importStdOf(['빙글코드'], new Set(), ctx(['빙글']))).toEqual({ 빙글코드: 'unreg' });
  });
});
