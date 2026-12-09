import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { judgeCounts, stdJudge, type ModelCheckModel, type StdAlignTerm } from '@neodb/rules';
import { judgeCountsNow } from '../../src/std-align/std-align-calc.js';
// 같은 판정을 worker 투영(목록 · 머리 건수)과 견준다 — 두 앱이 다른 답을 내면 이 시험이 실패한다(TPG6F11-05)
import { countsWithEntities, projectRows } from '../../../worker/src/judge/rows.js';

/*
 * T-P2-G6F11 수정 1(TPG6F11-05) — 표준 맞추기 API가 돌려주는 건수(미리보기 left · 적용 counts)가 목록 · 머리 건수(worker 투영)와 같은 엔터티 판정을 쓴다.
 */
const ent = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, desc: '', ref: null, attrs: [], ...o });
const MODEL = {
  entities: [
    ent('x1', '고객기본', 'KOGAEK_M'), ent('x2', '고객기본', 'CUST_D'), ent('x3', '고객기본', 'cust_m'), ent('x5', '뷁쀍', 'G16N_X_M'), ent('x6', '이름없는표', ''),
    ent('gone', '지운표', 'TB_GONE', { del: { at: 'x' } }), ent('refd', '참조표', 'TB_REF', { ref: { area: 'a', id: 'b' } }),
    ent('x7', '연결표', 'ORD_M'), ent('x8', '옛용어표', 'OLD_M'),
  ],
  relations: [],
  extra: { entities: { x7: { term: 'ET7' } } },
} as unknown as ModelCheckModel;
const ET = (id: string, name: string, abbr: string, status: 'active' | 'retired' = 'active'): CheckDictEntry => ({ id, kind: 'entity-term', name, abbr, ver: 1, status });
const ENTRIES: CheckDictEntry[] = [ET('ET9', '고객기본', 'CUST_M'), ET('ET7', '주문기본', 'ORD_D'), ET('ET8', '옛용어표', 'OLD_M', 'retired')];
const TERMS: StdAlignTerm[] = ENTRIES.map((e) => ({ id: e.id, kind: 'entity-term', name: e.name, abbr: e.abbr ?? '', domainId: null, ver: e.ver, status: e.status as StdAlignTerm['status'] }));

describe('[TPG6F11-05][MD-54] 표준 맞추기 건수 — 테이블명이 있는 엔터티의 판정도 센다', () => {
  const rows = stdJudge(MODEL, { entries: ENTRIES }, { policy: defaultCheckPolicy() });
  const base = judgeCounts(rows);
  const now = judgeCountsNow(rows, MODEL, ENTRIES);

  it('[TPG6F11-05] 엔터티 용어 미지정(comb) · 테이블명≠용어 물리명 · 접미 불일치(rule)를 얹고, 같은 물리명 · 지운 · 참조 엔터티 · 이미 판정 행이 있는 엔터티는 더 세지 않는다', () => {
    // 더해지는 것: x1(rule) · x2(rule) · x5(comb) · x7(연결한 엔터티 용어 ET7의 물리명 ORD_D ≠ ORD_M 접미 → rule) · x8(사용 중지 용어뿐 → 미지정 comb). x3(대소문자만 다름)은 없음
    expect(now.total - base.total).toBe(5);
    expect([now.rule - base.rule, now.comb - base.comb]).toEqual([3, 2]);
    expect([now.todo - base.todo, now.left - base.left]).toEqual([5, 5]);
    expect(judgeCountsNow(rows, { entities: [], relations: [] } as unknown as ModelCheckModel, ENTRIES)).toEqual(base);
  });

  it('[TPG6F11-05] worker 투영(목록 · 머리 건수)과 같은 수 — 목록 행 수 = 건수', () => {
    const p = projectRows(rows, MODEL, TERMS, 'ERP');
    expect(now).toEqual(countsWithEntities(base, rows, p.entities));
    expect(now.total).toBe(p.attrs.length + p.entities.filter((e) => e.st !== null).length);
  });
});
