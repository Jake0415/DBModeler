import { describe, expect, it } from 'vitest';
import { UNMAPPED_HEADERS } from '@neodb/domain';
import { complianceJudgeByEnt, complianceOf, domainSecurityLookup, type DdlModel } from '@neodb/rules';
import { appendixOptions, appendixSheets, complianceSheets, pickModel, type GenModel } from '../../src/outputs/generators.js';

/*
 * T-P5-301 — 산출물 부록(OUT-R05 · BH-outputs-035): ‘부록 A · 표준 준수율 요약’ · ‘부록 B · 미매핑 목록’. 준수율은 표준 준수검사 결과 본문과 같은 계산(BH-outputs-013 — rules complianceOf),
 * 미매핑은 rules complianceUnmapped(같은 판정) — 미매핑 수 = 준수율의 미준수 수. 하나만 고르면 그것이 부록 A. 행의 options.appendix(API가 정한 실제 부록)대로만 붙인다.
 */
const attr = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const MODEL: GenModel = {
  entities: [
    { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [attr('a1', '사원번호', 'EMP_NO', { pk: true, nn: true, type: 'N' }), attr('a2', '주민번호', 'RRN'), attr('a3', '등록일시', 'REG_DT')] },
    { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, attrs: [attr('b1', '부서명', 'DEPT_NM', { type: null }), attr('b2', '등록일시', 'REG_DT')] },
    { id: 'e3', name: '참조', phys: 'REF_T', desc: '', ref: { area: 'x', id: 'y' }, attrs: [attr('c1', '참조칸', 'REF_C')] },
  ],
  relations: [],
  extra: { attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'ex', exReason: '기관 예외' }, a3: { s: 'ok', term: 't2' }, b1: { s: 'unreg', cand: true }, b2: { s: 'ok', term: 't2' } } },
};
const ctx = { dbms: 'Oracle' as const, domainName: () => null, privacy: domainSecurityLookup([]) };

describe('[OUT-R05] 산출물 부록 시트(appendixSheets)', () => {
  it('[OUT-R05] 둘 다 고르면 부록 A 준수율 요약(본문 요약과 같은 줄) · 부록 B 미매핑 목록(대상 · 물리명 · 사유 · 비고) — 미매핑 수 = 미준수 수', () => {
    const s = appendixSheets(MODEL, ctx, { rate: true, unmap: true });
    expect(s.map((x) => x.name)).toEqual(['부록 A · 표준 준수율 요약', '부록 B · 미매핑 목록']);
    const body = complianceSheets(MODEL, ctx)[0]!;
    expect(s[0]!.rows[0]).toEqual(body.rows[0]);
    expect(s[0]!.rows[1]![0]).toContain('모델 화면과 같은 계산');
    expect(s[1]!.headers).toEqual([...UNMAPPED_HEADERS]);
    expect(s[1]!.rows).toEqual([
      ['사원 (엔터티)', 'EMP', '미준수', ''],
      ['부서 (엔터티)', 'DEPT', '미준수', ''],
      ['부서.부서명', 'DEPT_NM', '미등록', '후보 있음'],
    ]);
    expect(s[1]!.caption).toBe('3건');
    expect(body.rows[0]![0]).toContain('미준수 3,');
  });

  it('[OUT-R05] 하나만 고르면 그것이 부록 A, 고르지 않으면 시트 없음(참조 사본 · 준수 항목은 빠진다)', () => {
    expect(appendixSheets(MODEL, ctx, { rate: false, unmap: true }).map((x) => x.name)).toEqual(['부록 A · 미매핑 목록']);
    expect(appendixSheets(MODEL, ctx, { rate: true, unmap: false }).map((x) => x.name)).toEqual(['부록 A · 표준 준수율 요약']);
    expect(appendixSheets(MODEL, ctx, { rate: false, unmap: false })).toEqual([]);
    expect(appendixSheets(MODEL, ctx, null)).toEqual([]);
    expect(appendixSheets(MODEL, ctx, { rate: false, unmap: true })[0]!.rows.map((r) => r[0])).not.toContain('참조.참조칸');
  });

  it('[OUT-R05] 같은 속성 id가 두 엔터티에 있으면(복사본) 둘 다 표시 없음 — 부록 준수율 · 미매핑이 준수율 API(rules complianceJudgeByEnt · byEnt, F-599)와 같다', () => {
    const dup: GenModel = {
      entities: [
        { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [attr('x1', '사원번호', 'EMP_NO')] },
        { id: 'e2', name: '사원사본', phys: 'EMP_C', desc: '', ref: null, attrs: [attr('x1', '사원번호', 'EMP_NO')] },
      ],
      relations: [],
      extra: { attrs: { x1: { s: 'ok', term: 't1' } }, entities: { e1: { ex: true }, e2: { ex: true } } },
    };
    const ddl = { entities: dup.entities, relations: [], extra: dup.extra } as unknown as DdlModel;
    const api = complianceOf(ddl, {}, undefined, undefined, { byEnt: complianceJudgeByEnt(ddl) });
    expect(api.bad).toBe(2);
    const s = appendixSheets(dup, ctx, { rate: true, unmap: true });
    expect(s[0]!.rows[0]![0]).toContain(`준수율 ${api.rate}% (미준수 ${api.bad},`);
    expect(s[1]!.rows.map((r) => r[0])).toEqual(['사원.사원번호', '사원사본.사원번호']);
    expect(complianceSheets(dup, ctx)[0]!.rows[0]).toEqual(s[0]!.rows[0]);
    // TP5301-03 — 테이블 하나만 골라도 판정(byEnt)은 전체 사본에서 — 선택 밖 엔터티와 겹친 속성 id는 표시 없음(API와 같다)
    const picked = pickModel(dup, ['e1']);
    const one = complianceOf({ ...ddl, entities: picked.entities } as DdlModel, {}, undefined, undefined, { byEnt: complianceJudgeByEnt(ddl) });
    expect(one.bad).toBe(1);
    const s1 = appendixSheets(picked, ctx, { rate: true, unmap: true }, dup);
    expect(s1[0]!.rows[0]![0]).toContain(`준수율 ${one.rate}% (미준수 ${one.bad},`);
    expect(s1[1]!.rows.map((r) => r[0])).toEqual(['사원.사원번호']);
    const body = complianceSheets(picked, ctx, dup);
    expect(body[0]!.rows[0]).toEqual(s1[0]!.rows[0]);
    expect(body[2]!.rows).toHaveLength(1);
    expect(body[2]!.rows[0]![3]).not.toBe('표준');
  });

  it('[OUT-R05][OUT-R03] 행 options에서 실제 부록만 읽는다 — 뺀 부록(dropped)은 붙이지 않고, 모양이 다르면 부록 없음', () => {
    expect(appendixOptions({ appendix: { rate: true, unmap: false, dropped: { unmap: 'dupUnmap' } } })).toEqual({ rate: true, unmap: false });
    expect(appendixOptions({ appendix: { rate: false, unmap: false, dropped: { rate: 'dupRate', unmap: 'dupUnmap' } } })).toEqual({ rate: false, unmap: false });
    expect(appendixOptions({ scope: 'area' })).toBeNull();
    expect(appendixOptions({ appendix: 'x' })).toBeNull();
    expect(appendixOptions(null)).toBeNull();
  });
});
