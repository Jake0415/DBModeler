import { describe, expect, it } from 'vitest';
import { filterItemRows, snapshotItemRows } from '../../src/model-versions/snapshot-items.js';
import { encodeItemsCursor, parseItemsQuery, parseSnapshotQuery, parseSubmit, parseVer } from '../../src/model-versions/model-versions-input.js';
import { AppError } from '../../src/common/errors.js';

/* T-P2-602 — 결재함 [제출 사본 항목] 줄(02-flows 561 · 계약 approvalsListSnapshotItems) · 입력 검사 */
const at = (id: string, name: string, phys: string, extra: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '', ...extra });
const ent = (id: string, name: string, attrs: unknown[], extra: Record<string, unknown> = {}) => ({ id, name, phys: name.toUpperCase(), desc: '', attrs, ...extra });

describe('[ARCH-13.2] 제출 사본 항목 줄', () => {
  const base = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '이름', 'NM'), at('a3', '전화', 'TEL')]), ent('e9', '옛표', [at('a9', '값', 'V')])] };
  const cur = {
    entities: [
      ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '성명', 'NM'), at('a4', '이메일', 'EMAIL'), at('a5', '지움', 'X', { del: { at: 'x' } })]),
      ent('e2', '부서', [at('b1', '부서코드', 'DEPT_CD')]),
      ent('r1', '참조', [at('c1', '참조값', 'R')], { ref: { area: 'other', id: 'x' } }),
    ],
  };

  it('[ARCH-13.2] 비교 기준 대비 add · change · same · del(엔터티째 지운 것 포함) — 참조 엔터티 · 지운 속성 제외, 엔터티 이름 → 속성 순서', () => {
    const rows = snapshotItemRows(cur, base);
    expect(rows.map((r) => [r.entity, r.attr, r.change])).toEqual([
      ['부서', '부서코드', 'add'],
      ['사원', '사원번호', 'same'],
      ['사원', '성명', 'change'],
      ['사원', '이메일', 'add'],
      ['사원', '전화', 'del'],
      ['옛표', '값', 'del'],
    ]);
    expect(rows[0]).toMatchObject({ entityId: 'e2', table: '부서', column: 'DEPT_CD', type: 'V', len: 10, scale: null });
  });

  it('[ARCH-13.2] 기준이 없으면 모두 add · 타입 표기만 다른 것(V(10) ↔ V + 10)은 same · 변경분만 · 찾기', () => {
    expect(snapshotItemRows(cur, null).every((r) => r.change === 'add')).toBe(true);
    const b2 = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO', { type: 'V(10)', len: null })])] };
    const c2 = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO')])] };
    expect(snapshotItemRows(c2, b2)[0]!.change).toBe('same');
    const rows = snapshotItemRows(cur, base);
    expect(filterItemRows(rows, { changed: true }).map((r) => r.change)).not.toContain('same');
    expect(filterItemRows(rows, { q: 'emp' }).map((r) => r.attr)).toEqual(['사원번호']);
    expect(filterItemRows(rows, { q: '부서' }).length).toBe(1);
  });

  it('[ARCH-13.2] 엔터티 이름이 바뀌면 그 속성 줄은 change · 본문이 비면 줄 없음', () => {
    const c3 = { entities: [ent('e1', '직원', [at('a1', '사원번호', 'EMP_NO')])] };
    expect(snapshotItemRows(c3, { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO')])] })[0]!.change).toBe('change');
    expect(snapshotItemRows({}, null)).toEqual([]);
  });
});

const codeOf = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as AppError).getResponse() as { code: string; field?: string }; } return null; };

describe('[ARCH-13.1] 입력 검사', () => {
  it('[ARCH-13.1] 신청 본문 — 모르는 칸 400 MALFORMED · 빠진 칸 REQUIRED · 꼴 틀림 FORMAT · 참조자 중복 제거', () => {
    const ok = { expectedRev: 1, expectedSeq: 0, title: ' 확정 ', why: '사유', cc: ['a', 'a'] };
    expect(parseSubmit(ok)).toEqual({ expectedRev: 1, expectedSeq: 0, title: '확정', why: '사유', cc: ['a'] });
    expect(codeOf(() => parseSubmit({ ...ok, x: 1 }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'x' });
    expect(codeOf(() => parseSubmit({ ...ok, why: '  ' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(codeOf(() => parseSubmit({ ...ok, expectedRev: 0 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'expectedRev' });
    expect(codeOf(() => parseSubmit({ ...ok, title: 'x'.repeat(201) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'title' });
    expect(codeOf(() => parseSubmit({ ...ok, cc: Array.from({ length: 21 }, (_, i) => `u${i}`) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cc' });
    expect(codeOf(() => parseSubmit(null))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });

  it('[ARCH-13.1] 경로 ver · 사본 쿼리 · 항목 쿼리', () => {
    expect(parseVer('3')).toBe(3);
    expect(codeOf(() => parseVer('0'))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(codeOf(() => parseVer('x'))).toMatchObject({ code: 'VALIDATION_FORMAT' });
    expect(parseSnapshotQuery({ hash: `sha256:${'a'.repeat(64)}`, snapshotId: '5D4C3B2A-1F0E-4D9C-8B7A-6F5E4D3C2B1A' })).toEqual({ hash: 'a'.repeat(64), snapshotId: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a' });
    expect(codeOf(() => parseSnapshotQuery({ hash: 'a'.repeat(64) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'hash' });
    expect(codeOf(() => parseSnapshotQuery({ snapshotId: 'x' }))).toMatchObject({ field: 'snapshotId' });
    expect(parseItemsQuery({ changed: 'true', limit: '5', cursor: encodeItemsCursor(10), q: 'a' })).toEqual({ changed: true, limit: 5, offset: 10, q: 'a' });
    expect(codeOf(() => parseItemsQuery({ limit: '501' }))).toMatchObject({ field: 'limit' });
    expect(codeOf(() => parseItemsQuery({ cursor: 'zz' }))).toMatchObject({ field: 'cursor' });
    expect(codeOf(() => parseItemsQuery({ changed: 'yes' }))).toMatchObject({ field: 'changed' });
    expect(codeOf(() => parseItemsQuery({ q: 'x'.repeat(101) }))).toMatchObject({ field: 'q' });
  });
});

describe('[T-P2-G6F23] 사본 변경 행 전 값 was(F-748 · BH-model-468)', () => {
  it('[F-748][BH-model-468] change 행에만 was — 바뀐 칸만 직전 확정본 짝 값, 이름 · 물리명을 함께 바꿔도 한 행(add · del · same 행은 칸 없음)', () => {
    const base = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '이름', 'NM', { desc: '옛 설명' }), at('a3', '전화', 'TEL'), at('a6', '그대로', 'KEEP')])] };
    const cur = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO', { type: 'N', len: 12, scale: 2 }), at('a2', '성명', 'FULL_NM', { desc: '새 설명' }), at('a6', '그대로', 'KEEP'), at('a7', '새것', 'NEW')])] };
    const rows = snapshotItemRows(cur, base);
    const by = (attrId: string) => rows.filter((r) => r.attrId === attrId);
    expect(by('a2')).toHaveLength(1);
    expect(by('a2')[0]).toMatchObject({ change: 'change', attr: '성명', column: 'FULL_NM', was: { attr: '이름', column: 'NM', desc: '옛 설명' } });
    expect(Object.keys(by('a2')[0]!.was!).sort()).toEqual(['attr', 'column', 'desc']);
    expect(by('a1')[0]).toMatchObject({ change: 'change', was: { type: 'V', len: 10, scale: null } });
    expect(Object.keys(by('a1')[0]!.was!).sort()).toEqual(['len', 'scale', 'type']);
    for (const id of ['a6', 'a7', 'a3']) expect(by(id)[0]!, id).not.toHaveProperty('was');
  });

  it('[F-754][T-P3-004] 엔터티 머리 — entityDesc(정의) · entityChange(add · change · same · del) · entityWas(change일 때만 전 값 전체)', () => {
    const base = { entities: [
      ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO')], { desc: '옛 정의' }),
      ent('e2', '부서', [at('b1', '부서코드', 'DEPT_CD')], { desc: '부서' }),
      ent('e9', '옛표', [at('a9', '값', 'V')], { desc: '지운 엔터티' }),
    ] };
    const cur = { entities: [
      ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO')], { desc: '새 정의' }),
      ent('e2', '부서', [at('b1', '부서코드', 'DEPT_CD')], { desc: '부서' }),
      ent('e3', '직급', [at('c1', '직급코드', 'GRD_CD')], { desc: '새 엔터티' }),
    ] };
    const rows = snapshotItemRows(cur, base);
    const of = (id: string) => rows.find((r) => r.entityId === id)!;
    // 정의만 바뀜 — 속성 행은 same 그대로, 엔터티 머리는 change + 전 값 전체(엔터티명 · 테이블명 · 정의)
    expect(of('e1')).toMatchObject({ change: 'same', entityDesc: '새 정의', entityChange: 'change', entityWas: { entity: '사원', table: '사원', desc: '옛 정의' } });
    expect(of('e2')).toMatchObject({ entityDesc: '부서', entityChange: 'same' });
    expect(of('e3')).toMatchObject({ entityDesc: '새 엔터티', entityChange: 'add' });
    expect(of('e9')).toMatchObject({ change: 'del', entityDesc: '지운 엔터티', entityChange: 'del' });
    for (const id of ['e2', 'e3', 'e9']) expect(of(id), id).not.toHaveProperty('entityWas');
    // 기준이 없으면 모두 add
    expect(snapshotItemRows(cur, null).every((r) => r.entityChange === 'add')).toBe(true);
  });

  it('[BH-approvals-166][T-P3-004] 재추가 — 같은 엔터티에서 지운 컬럼과 같은 물리명(대소문자 무시)을 새로 추가하면 readd · 지운 엔터티와 같은 테이블명의 새 엔터티는 모든 행 tableReadd', () => {
    const base = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '옛이름', 'NM')]), ent('e9', '옛표', [at('x1', '값', 'V'), at('x2', '값2', 'V2')], { phys: 'TB_OLD' })] };
    const cur = { entities: [
      ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a3', '이름', 'nm'), at('a4', '새것', 'NEW')]),
      ent('e8', '새표', [at('y1', '값', 'V'), at('y2', '다른', 'W')], { phys: 'tb_old' }),
    ] };
    const rows = snapshotItemRows(cur, base);
    const by = (attrId: string) => rows.find((r) => r.attrId === attrId)!;
    expect(by('a3')).toMatchObject({ change: 'add', readd: true });
    for (const id of ['a1', 'a4', 'a2']) expect(by(id), id).not.toHaveProperty('readd');
    for (const id of ['y1', 'y2']) expect(by(id), id).toMatchObject({ change: 'add', tableReadd: true });
    for (const id of ['a1', 'a3', 'x1']) expect(by(id), id).not.toHaveProperty('tableReadd');
  });

  it('[F-748] 엔터티 이름 · 테이블명이 바뀌면 그 엔터티의 속성 행마다 was.entity · was.table, 바뀐 칸이 보이는 칸 밖(pk 등)뿐이면 was 없음(빈 was 금지)', () => {
    const base = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '키', 'K')])] };
    const cur = { entities: [ent('e1', '직원', [at('a1', '사원번호', 'EMP_NO'), at('a2', '키', 'K', { pk: true })], { phys: 'STAFF' })] };
    const rows = snapshotItemRows(cur, base);
    expect(rows.map((r) => [r.attrId, r.change, r.was])).toEqual([
      ['a1', 'change', { entity: '사원', table: '사원' }],
      ['a2', 'change', { entity: '사원', table: '사원' }],
    ]);
    const base2 = { entities: [ent('e1', '사원', [at('a2', '키', 'K')])] };
    const cur2 = { entities: [ent('e1', '사원', [at('a2', '키', 'K', { pk: true })])] };
    const [r] = snapshotItemRows(cur2, base2);
    expect(r!.change).toBe('change');
    expect(r).not.toHaveProperty('was');
    // 타입 표기만 다른 것(V(10) ↔ V + 10)은 타입 전 값으로 싣지 않는다
    const b3 = { entities: [ent('e1', '사원', [at('a1', '사원번호', 'EMP_NO', { type: 'V(10)', len: null })])] };
    const c3 = { entities: [ent('e1', '사원', [at('a1', '번호', 'EMP_NO')])] };
    expect(snapshotItemRows(c3, b3)[0]!.was).toEqual({ attr: '사원번호' });
  });
});
