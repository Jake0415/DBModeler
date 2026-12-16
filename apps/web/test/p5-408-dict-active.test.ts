// T-P5-408 F-1685 — 산출물 부록(준수율 · 미매핑)이 dict-links entityTerms[].active=false(사용 중지 · 미공표)를 연결 끊김(열쇠 없음)으로 센다.
// 서버(apps/api outputs linkedEntityTerms → rules stdJudge entityTerms)와 같은 판정: rules entityTermActive를 통과한 용어만 살아 있다.
import { describe, expect, it } from 'vitest';
import { entityTermActive } from '@neodb/rules';
import { compEntRowsOf, compPolicyOf, compSumOf, unmappedRowsOf } from '../src/pages/outputs/apxRows';
import type { PreviewModel } from '../src/pages/outputs/previewRows';

const A = (o: Record<string, unknown>) => ({ type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const WORK = {
  entities: [
    { id: 'e1', name: '사원', phys: 'EMP', ref: null, imp: null, term: 'et1', attrs: [A({ id: 'a11', name: '사원번호', phys: 'EMP_NO', s: 'ok', term: 't-a11' })] },
    { id: 'e2', name: '부서', phys: 'DEPT', ref: null, imp: null, term: 'et2', attrs: [A({ id: 'a21', name: '부서번호', phys: 'DEPT_NO', s: 'ok', term: 't-a21' })] },
  ],
  relations: [],
} as unknown as PreviewModel;
const pol = compPolicyOf(null, 'Oracle');

describe('[T-P5-408] dict-links active — 사용 중지 엔터티 용어는 연결 끊김(F-1685)', () => {
  it('[BH-model-537][F-1685] active=false 엔터티 용어 → 미매핑 ‘삭제된 용어’ · 요약 미준수 +1, active=true는 물리명 같으면 준수', () => {
    const live = { gone: [], entityTerms: [{ id: 'et1', phys: 'EMP', active: true }, { id: 'et2', phys: 'DEPT', active: true }] };
    const retired = { gone: [], entityTerms: [{ id: 'et1', phys: 'EMP', active: true }, { id: 'et2', phys: 'DEPT', active: false }] };
    expect(unmappedRowsOf({ ...WORK, dict: live }, pol)).toEqual([]);
    expect(unmappedRowsOf({ ...WORK, dict: retired }, pol)).toEqual([['부서 (엔터티)', 'DEPT', '삭제된 용어', '']]);
    const a = compSumOf({ ...WORK, dict: live }, pol);
    const b = compSumOf({ ...WORK, dict: retired }, pol);
    expect(b.bad).toBe(a.bad + 1);
    expect(compEntRowsOf({ ...WORK, dict: retired }, pol).map((r) => [r[0], r[2]])).toEqual([['부서', '1'], ['사원', '0']]);
  });

  it('[F-1685] 서버와 같은 입력 → 같은 판정 — 서버 용어(ver · status)를 rules entityTermActive로 dict-links active로 옮긴 결과와 같다', () => {
    const server = [
      { id: 'et1', phys: 'EMP', ver: 2, status: 'active' },
      { id: 'et2', phys: 'DEPT', ver: 3, status: 'retired' },
    ];
    const dict = { gone: [], entityTerms: server.map((t) => ({ id: t.id, phys: t.phys, active: entityTermActive(t) })) };
    expect(dict.entityTerms.map((t) => t.active)).toEqual([true, false]);
    // 서버 stdJudge는 사용 중지 용어를 entity_term_unset(열쇠 없음)으로 — 화면도 ‘삭제된 용어’ 한 건
    expect(unmappedRowsOf({ ...WORK, dict }, pol).map((r) => r[0])).toEqual(['부서 (엔터티)']);
    // 사용 중지 용어의 물리명이 테이블명과 달라도 ‘미준수(≠ 물리명)’가 아니라 열쇠 없음
    const diff = { gone: [], entityTerms: [{ id: 'et1', phys: 'EMP', active: true }, { id: 'et2', phys: 'DEPT_X', active: false }] };
    expect(unmappedRowsOf({ ...WORK, dict: diff }, pol)).toEqual([['부서 (엔터티)', 'DEPT', '삭제된 용어', '']]);
  });
});
