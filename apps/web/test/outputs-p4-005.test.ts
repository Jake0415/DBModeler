// T-P4-005 산출물 남은 화면 — 순수 함수: 미리보기 자료(용어 사용 현황 · 모델 검토 · 변경 이력 — BH-outputs-014 · F-1302),
// 양식 · 표지(BH-outputs-019 · F-1266), 회수된 제출 사본 · 고를 버전 없음의 미리보기 머리 · 안내(F-1268 · F-1270).
// 기준 = 목업 outputs.html compute()(167 ~ 178줄) · o-go 토스트(209줄) · ddl.html mode 'old'(132 · 149줄).
import { describe, expect, it } from 'vitest';
import type { AttrSnap, EntitySnap, RelationSnap } from '@neodb/model-doc';
import { changeLogOf, modelReviewOf, termUsageOf } from '../src/pages/outputs/previewRows';
import { exportBodyOf, exportStyleOf, noteOf, verLabelOf } from '../src/pages/outputs/outputsRules';

const at = (o: Partial<AttrSnap> & { id: string; name: string }): AttrSnap => ({ phys: '', type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const en = (o: Partial<EntitySnap> & { id: string; name: string }): EntitySnap => ({ phys: '', desc: '', ref: null, imp: null, attrs: [], ...o });
const rel = (o: Partial<RelationSnap> & { id: string; from: string; to: string }): RelationSnap => ({ kind: 'nonid', name: '', card: '', opt: '', onDelete: 'none', imp: null, fk: [], ...o });

const EMP = en({
  id: 'e1', name: '사원', phys: 'EMP',
  attrs: [
    at({ id: 'a1', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 10, pk: true, nn: true, dom: '번호N10', s: 'ok' }),
    at({ id: 'a2', name: '등록일시', phys: 'REG_DT', type: 'T', dom: '일시T', s: 'ok' }),
    at({ id: 'a3', name: '사원명', phys: 'EMP_NM', type: 'V', len: 50, s: 'ex' }),
  ],
});
const DEPT = en({
  id: 'e2', name: '부서', phys: 'DEPT',
  attrs: [
    at({ id: 'b1', name: '부서번호', phys: 'DEPT_NO', type: 'N', len: 4, pk: true, s: 'ok' }),
    at({ id: 'b2', name: '등록일시', phys: 'REG_DT', type: 'T', dom: '일시T', s: 'ok' }),
  ],
});
const LOG = en({ id: 'e3', name: '이력', phys: 'HIST', attrs: [at({ id: 'c1', name: '비고', phys: '', type: null })] });
const REF = en({ id: 'e9', name: '공통코드', phys: 'CMM_CD', ref: { area: 'x', id: 'y' }, attrs: [at({ id: 'z1', name: '등록일시', phys: 'REG_DT', type: 'T', s: 'ok' })] });

describe('[BH-outputs-014] 미리보기 자료 — 용어 사용 현황', () => {
  it('[BH-outputs-014] 표준 속성 용어별 ‘물리명 · 도메인 · 사용 위치 수’ — 많이 쓴 순, 참조 엔터티 · 표준 아닌 속성은 빼고, 머리 ‘표준 용어 N’', () => {
    const r = termUsageOf({ entities: [EMP, DEPT, REF], relations: [] }, null);
    expect(r.head).toEqual(['용어', '물리명', '도메인', '사용 위치 수']);
    expect(r.caption).toBe('표준 용어 3');
    expect(r.rows).toEqual([
      ['등록일시', 'REG_DT', '일시T', '2'],
      ['부서번호', 'DEPT_NO', '—', '1'],
      ['사원번호', 'EMP_NO', '번호N10', '1'],
    ]);
  });
  it('[BH-outputs-014] 선택한 테이블만(범위 pick)', () => {
    expect(termUsageOf({ entities: [EMP, DEPT], relations: [] }, ['e2']).rows).toEqual([
      ['등록일시', 'REG_DT', '일시T', '1'],
      ['부서번호', 'DEPT_NO', '—', '1'],
    ]);
  });
});

describe('[BH-outputs-014] 미리보기 자료 — 모델 검토 결과', () => {
  it('[BH-outputs-014] M:N 미해소 관계 · 식별자 없음 · 타입/물리명 미정 — 머리 ‘확인 필요 N’', () => {
    const r = modelReviewOf({ entities: [EMP, DEPT, LOG], relations: [rel({ id: 'r1', from: 'e1', to: 'e2', kind: 'mn' }), rel({ id: 'r2', from: 'e2', to: 'e1' })] }, null);
    expect(r.head).toEqual(['구분', '위치', '내용']);
    expect(r.rows).toEqual([
      ['관계', '사원 ↔ 부서', 'M:N 미해소'],
      ['식별자', '이력', '식별자 없음'],
      ['물리 정보', '이력.비고', '타입 미정'],
    ]);
    expect(r.caption).toBe('확인 필요 3');
    // 타입은 있고 물리명만 비면 ‘물리명 미정’
    const noPhys = en({ id: 'e4', name: '메모', phys: 'MEMO', attrs: [at({ id: 'd1', name: '번호', phys: 'NO', type: 'N', pk: true }), at({ id: 'd2', name: '내용', phys: '', type: 'V', len: 10 })] });
    expect(modelReviewOf({ entities: [noPhys], relations: [] }, null).rows).toEqual([['물리 정보', '메모.내용', '물리명 미정']]);
  });
  it('[BH-outputs-014] 없으면 ‘확인할 항목 없음’ · 선택한 테이블 밖 항목은 빠진다', () => {
    const r = modelReviewOf({ entities: [EMP, DEPT], relations: [] }, null);
    expect(r.rows).toEqual([]);
    expect(r.caption).toBe('확인할 항목 없음');
    expect(modelReviewOf({ entities: [EMP, DEPT, LOG], relations: [] }, ['e1']).caption).toBe('확인할 항목 없음');
  });
});

describe('[BH-outputs-014] 미리보기 자료 — 변경 이력', () => {
  it('[BH-outputs-014] 직전 확정본 대비 ‘구분 · 대상 · 이전 → 이후’ — 추가 · 변경 · 삭제, 머리 ‘직전 확정본 대비 N건’', () => {
    const prev = { entities: [en({ ...EMP, attrs: [EMP.attrs[0]!, at({ ...EMP.attrs[2]!, len: 30 }), at({ id: 'a4', name: '비고', phys: 'RMK', type: 'V', len: 100 })] }), LOG], relations: [] };
    const cur = { entities: [EMP, DEPT], relations: [rel({ id: 'r1', from: 'e2', to: 'e1' })] };
    const r = changeLogOf(prev, cur);
    expect(r.head).toEqual(['구분', '대상', '변경']);
    expect(r.rows).toEqual([
      ['추가', '사원.등록일시', '속성 추가'],
      ['변경', '사원.사원명', '타입 V(30) → V(50)'],
      ['삭제', '사원.비고', '속성 삭제'],
      ['추가', '부서', '엔터티 추가'],
      ['삭제', '이력', '엔터티 삭제'],
      ['추가', '부서 → 사원', '관계 추가'],
    ]);
    expect(r.caption).toBe('직전 확정본 대비 6건');
  });
  it('[BH-outputs-014] 이전 확정본이 없으면 ‘비교할 이전 확정본 없음’ · 같으면 0건', () => {
    const none = changeLogOf(null, { entities: [EMP], relations: [] });
    expect(none.caption).toBe('비교할 이전 확정본 없음');
    expect(none.rows).toEqual([]);
    expect(changeLogOf({ entities: [EMP], relations: [] }, { entities: [EMP], relations: [] }).caption).toBe('직전 확정본 대비 0건');
  });
  it('[BH-outputs-014] 논리명 · 물리명 · 필수 · 기본값 바뀜은 칸마다 한 줄(값 없음은 —)', () => {
    const p = en({ id: 'e1', name: '사원', phys: 'EMP', attrs: [at({ id: 'a1', name: '번호', phys: 'NO', type: 'N', nn: false })] });
    const c = en({ id: 'e1', name: '직원', phys: 'EMP', attrs: [at({ id: 'a1', name: '번호', phys: 'EMP_NO', type: 'N', nn: true, defaultValue: '0' })] });
    expect(changeLogOf({ entities: [p], relations: [] }, { entities: [c], relations: [] }).rows).toEqual([
      ['변경', '직원', '논리명 사원 → 직원'],
      ['변경', '직원.번호', '물리명 NO → EMP_NO'],
      ['변경', '직원.번호', '필수 N → Y'],
      ['변경', '직원.번호', '기본값 — → 0'],
    ]);
  });
});

describe('[BH-outputs-019] 양식 · 표지 — 만들기 본문 · 결과 문구', () => {
  const basis = { basis: 'confirmed' as const, ver: 3 };
  it('[BH-outputs-019] 기본(기관 양식 · 표지 켬)은 칸을 보내지 않고, 고른 값이 기본과 다르면 template · cover를 싣는다', () => {
    expect(exportBodyOf({ card: 'tbl', format: 'xlsx', basis, pick: null, template: 'org', cover: true })).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3 });
    expect(exportBodyOf({ card: 'tbl', format: 'xlsx', basis, pick: null, template: 'basic', cover: false })).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3, template: 'basic', cover: false });
    expect(exportBodyOf({ card: 'tbl', format: 'xlsx', basis, pick: null, template: 'org', cover: false })).toEqual({ kind: 'table_def', basis: 'confirmed', ver: 3, cover: false });
  });
  it('[BH-outputs-019] 결과 토스트 꼬리 — 만든 행의 options(서버 값)가 먼저, 없으면 보낸 값 · 기본값: ‘ · 기관 양식 · 표지 포함’', () => {
    expect(exportStyleOf({ template: 'basic', cover: false }, { template: 'org', cover: true })).toBe(' · 기본 양식');
    expect(exportStyleOf({ template: 'org', cover: true }, { template: 'basic', cover: false })).toBe(' · 기관 양식 · 표지 포함');
    expect(exportStyleOf({}, { template: 'basic', cover: true })).toBe(' · 기본 양식 · 표지 포함');
    expect(exportStyleOf(undefined, { template: 'org', cover: false })).toBe(' · 기관 양식');
  });
});

describe('[F-1268][F-1270] 미리보기 머리 · 안내 — 회수된 제출 사본 · 고를 버전 없음', () => {
  it('[F-1268] 회수 · 반려된 제출 사본은 작업본이 아니라 ‘vN 제출 사본 · 문서 (회수됨)’ · 안내 ‘공식 산출물이 아닙니다 — 미리보기만’', () => {
    expect(verLabelOf({ kind: 'ended', ver: 4, workVer: 5, docId: 'REQ-1', step: 'withdrawn', noVer: false })).toBe('v4 제출 사본 · REQ-1 (회수됨)');
    expect(verLabelOf({ kind: 'ended', ver: 4, workVer: 5, docId: 'REQ-1', step: 'rejected', noVer: false })).toBe('v4 제출 사본 · REQ-1 (반려됨)');
    expect(noteOf('ended', 3, 'REQ-1', 'withdrawn')).toEqual({ tone: 'warning', head: '회수됨 제출 사본(REQ-1) — 공식 산출물이 아닙니다.', text: '미리보기만 할 수 있습니다.' });
    expect(noteOf('ended', 3, 'REQ-1', null).head).toBe('반려 · 회수됨 제출 사본(REQ-1) — 공식 산출물이 아닙니다.');
  });
  it('[F-1270] 고를 버전이 없으면 작업본이라 하지 않고 ‘vN 결재 중 · 열람 제한’', () => {
    expect(verLabelOf({ kind: 'work', ver: 4, workVer: 4, docId: null, step: null, noVer: true })).toBe('v4 결재 중 · 열람 제한');
    expect(verLabelOf({ kind: 'work', ver: 4, workVer: 4, docId: null, step: null, noVer: false })).toBe('v4 작업본');
    expect(verLabelOf({ kind: 'confirmed', ver: 3, workVer: 4, docId: null, step: null, noVer: false })).toBe('v3 확정본');
    expect(verLabelOf({ kind: 'review', ver: 4, workVer: 4, docId: 'REQ-2', step: null, noVer: false })).toBe('v4 제출 사본 — 검토용');
  });
});
