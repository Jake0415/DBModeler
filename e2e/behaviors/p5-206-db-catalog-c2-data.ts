// DB 카탈로그 C2(T-P5-206) E2E 자료 — 모델(업무 영역 · 확정본 · 작업본)과 판(CSV)을 화면 · API로만 만든다(DB 직접 insert 없음).
// - 영역 A: v1 확정본(EMP_M · DEPT_M) → v2 작업본(EMP_M.EMAIL_ADDR 추가). 영역 B: 확정본 없음(작업본에 PRJ_M) — ‘확정본이 없어 뺀 업무 영역’.
// - 판: EMP_M(EMP_NM 길이 다름 · REG_DT 시스템 컬럼) · DEPT_M(일치) · CD_M(영역 미배정 DB에만) · EMP_M_BAK(테이블 패턴 제외) · V_EMP(뷰 제외) · PRJ_M.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { addEntity, addView, transactAtomic, viewsMap, type AttrInput } from '../../packages/model-doc/src/index';
import { confirmArea, mkArea } from '../fixtures/area-admin-data';
import { expect, ok } from '../fixtures/p3cov-data';
import { CollabClient, waitUntil } from '../scenarios/collab-server';

export const SCH = 'ERP';
const T = (n: string, ty: string, cm: string, rows: string) => `${SCH},${n},${ty},${cm},${rows}`;
const C = (t: string, id: number, c: string, dt: string, len: string, used: string, p: string, s: string, nl: string, cm: string) => `${SCH},${t},${id},${c},${dt},${len},${used},${p},${s},${nl},${cm}`;
export const C2_FILES = (): { name: string; text: string }[] => [
  {
    name: 'tables.csv',
    text: ['SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS', T('EMP_M', 'TABLE', '사원', '10'), T('DEPT_M', 'TABLE', '부서', '5'), T('CD_M', 'TABLE', '코드', '3'), T('EMP_M_BAK', 'TABLE', '사원 백업', '1'), T('V_EMP', 'VIEW', '사원 뷰', ''), T('PRJ_M', 'TABLE', '프로젝트', '2'), ''].join('\n'),
  },
  {
    name: 'columns.csv',
    text: [
      'SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,CHAR_USED,DATA_PRECISION,DATA_SCALE,NULLABLE,COMMENTS',
      C('EMP_M', 1, 'EMP_NO', 'VARCHAR2', '20', 'B', '', '', 'N', '사원번호'),
      C('EMP_M', 2, 'EMP_NM', 'VARCHAR2', '200', 'B', '', '', 'Y', '사원명'),
      C('EMP_M', 3, 'DEPT_CD', 'VARCHAR2', '10', 'B', '', '', 'Y', '부서코드'),
      C('EMP_M', 4, 'REG_DT', 'DATE', '7', '', '', '', 'Y', '등록일시'),
      C('DEPT_M', 1, 'DEPT_CD', 'VARCHAR2', '10', 'B', '', '', 'N', '부서코드'),
      C('DEPT_M', 2, 'DEPT_NM', 'VARCHAR2', '100', 'B', '', '', 'Y', '부서명'),
      C('CD_M', 1, 'CD', 'VARCHAR2', '20', 'B', '', '', 'N', '코드'),
      C('EMP_M_BAK', 1, 'EMP_NO', 'VARCHAR2', '20', 'B', '', '', 'N', ''),
      C('V_EMP', 1, 'EMP_NO', 'VARCHAR2', '20', 'B', '', '', 'Y', ''),
      C('PRJ_M', 1, 'PRJ_ID', 'NUMBER', '22', '', '15', '0', 'N', '프로젝트ID'),
      '',
    ].join('\n'),
  },
  {
    name: 'constraints.csv',
    text: [
      'SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_TABLE_NAME,R_COLUMN_NAME,DELETE_RULE',
      `${SCH},EMP_M,PK_EMP_M,P,EMP_NO,1,,,`,
      `${SCH},DEPT_M,PK_DEPT_M,P,DEPT_CD,1,,,`,
      `${SCH},CD_M,PK_CD_M,P,CD,1,,,`,
      `${SCH},PRJ_M,PK_PRJ_M,P,PRJ_ID,1,,,`,
      '',
    ].join('\n'),
  },
];

// 확정 신청 모델 검증을 지나게 — 정의를 채우고 표준 예외(사유)로 둔다(표준 판정은 이 시험의 대상이 아님 — model-g6b04와 같은 방식)
const at = (o: AttrInput): AttrInput => ({ scale: null, pk: false, nn: false, dom: null, desc: `${o.name} 시험 속성 설명`, s: 'ex', exReason: 'C2 비교 시험 예외', ...o });
export const ENT_A1 = [
  { phys: 'EMP_M', name: '사원', attrs: [at({ name: '사원번호', phys: 'EMP_NO', type: 'V', len: 20, pk: true, nn: true }), at({ name: '사원명', phys: 'EMP_NM', type: 'V', len: 100 }), at({ name: '부서코드', phys: 'DEPT_CD', type: 'V', len: 10 })] },
  { phys: 'DEPT_M', name: '부서', attrs: [at({ name: '부서코드', phys: 'DEPT_CD', type: 'V', len: 10, pk: true, nn: true }), at({ name: '부서명', phys: 'DEPT_NM', type: 'V', len: 100 })] },
];
// B의 DEPT_M은 A에도 있다 — 작업본 기준에서 ‘같은 물리 테이블이 두 업무 영역’(앞 영역 A로 비교, B 것은 뺌)
export const ENT_B1 = [
  { phys: 'PRJ_M', name: '프로젝트', attrs: [at({ name: '프로젝트ID', phys: 'PRJ_ID', type: 'N', len: 15, scale: 0, pk: true, nn: true })] },
  { phys: 'DEPT_M', name: '과제부서', attrs: [at({ name: '부서코드', phys: 'DEPT_CD', type: 'V', len: 10, pk: true, nn: true })] },
];

async function versions(c: APIRequestContext, area: string): Promise<Array<{ ver: number; state: string }>> {
  return (await ok<{ items: Array<{ ver: number; state: string }> }>(await c.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
}
const editVer = async (c: APIRequestContext, area: string) => (await versions(c, area)).find((x) => x.state === 'edit')!.ver;

/** 공동 편집으로 작업 버전에 엔터티를 넣는다(이미 있는 엔터티에는 속성을 더한다) */
export async function putEntities(collabUrl: string, sid: string, area: string, ver: number, ents: { phys: string; name: string; attrs: AttrInput[] }[]): Promise<void> {
  const ws = await CollabClient.open({ url: collabUrl, name: `model:${area}:${ver}`, sid });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, (d) => {
      const pos: { entity: string; x: number; y: number }[] = [];
      ents.forEach((e, i) => {
        const id = `e-${e.phys.toLowerCase()}-${randomUUID().slice(0, 6)}`;
        addEntity(d, { id, name: e.name, phys: e.phys, desc: `${e.name} 엔터티 — DB 카탈로그 비교 시험 자료`, attrs: e.attrs.map((a, j) => ({ ...a, id: `a-${id}-${j}` })) });
        pos.push({ entity: id, x: 80 + i * 300, y: 80 });
      });
      if (pos.length && !viewsMap(d).get('all')) addView(d, { id: 'all', name: '전체', pos });
    });
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
    expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    ws.destroy();
  }
}

export interface C2Model { a: string; aName: string; b: string; bName: string }
/** 영역 A(v1 확정 → v2 작업 중, 작업본에 EMP_M.EMAIL_ADDR 추가) · 영역 B(확정본 없음) */
export async function buildModel(baseURL: string, collabUrl: string, adm: APIRequestContext, mod: APIRequestContext, sid: string, code: string, run: string): Promise<C2Model> {
  const aName = `C2인사 ${run}`;
  const bName = `C2과제 ${run}`;
  const a = await mkArea(adm, code, { name: aName });
  await putEntities(collabUrl, sid, a, await editVer(mod, a), ENT_A1);
  await confirmArea(baseURL, mod, a, `C2 A v1 확정 ${run}`);
  const nx = await mod.post(`/api/v1/areas/${a}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
  expect([200, 201], `v1 다음 작업 버전 — ${await nx.text()}`).toContain(nx.status());
  // v2 작업본 — EMP_M을 다시 그려 넣지 않고 새 엔터티 EMP_ADDR_D를 더한다(작업본에만 있는 테이블)
  await putEntities(collabUrl, sid, a, await editVer(mod, a), [{ phys: 'EMP_ADDR_D', name: '사원주소', attrs: [at({ name: '사원번호', phys: 'EMP_NO', type: 'V', len: 20, pk: true, nn: true }), at({ name: '주소', phys: 'ADDR', type: 'V', len: 200 })] }]);
  const b = await mkArea(adm, code, { name: bName });
  await putEntities(collabUrl, sid, b, await editVer(mod, b), ENT_B1);
  return { a, aName, b, bName };
}
