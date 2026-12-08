// T-P2-403b 몫의 model-doc — F-417 칸 왕복 · 되살리기 · 공용 가져오기 빌더(buildImport) · 묶음 적용 RPC 계약(batch-protocol) · batch 알림.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  BATCH_HTTP, addEntity, addRelation, batchPath, batchRequestKey, buildImport, checkStructure, createDoc, deleteEntity, entitiesMap,
  importLowName, liveItems, parseBatchFailure, parseBatchPath, parseBatchReply, parseBatchRequest, parseNotice, reviveEntity, toSnapshot, validateUpdate,
  type ImportInput,
} from '../src/index.js';
import { clone } from './fixtures.js';

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const META = { systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 };

/** 정해진 id를 차례로 내는 발급기 — 결과 비교용 */
const seqIds = (pre = 'id') => { let n = 0; return () => `${pre}-${String(++n).padStart(3, '0')}`; };

const col = (phys: string, logical: string, o: Partial<{ pk: boolean; required: boolean; t: string; len: string | null; defaultValue: string | null; fkCand: { table: string; column: string | null } | null; desc: string | null }> = {}) => ({
  phys, logical, t: o.t ?? 'VARCHAR2', len: o.len ?? '10', scale: null, pk: o.pk ?? false, required: o.required ?? false,
  defaultValue: o.defaultValue ?? null, desc: o.desc ?? null, fkCand: o.fkCand ?? null,
});

describe('F-417 — 속성 기본값 · FK 후보 · 엔터티 xDiff', () => {
  it('[F-417][RV-R02] 기본값 · FK 후보 · xDiff를 쓰면 liveItems · toSnapshot으로 그대로 읽힌다(없으면 칸이 생기지 않는다)', () => {
    const doc = createDoc(META);
    addEntity(doc, {
      id: 'e1', name: '사원', phys: 'EMP_M', xDiff: { n: ['직원'], d: ['사원 정보'] },
      attrs: [
        { id: 'a1', name: '사원번호', phys: 'EMP_NO', defaultValue: "'X'", fkCand: { table: 'DEPT_M', column: 'DEPT_CD' } },
        { id: 'a2', name: '이름', phys: 'EMP_NM' },
      ],
    });
    const e = liveItems(doc).entities[0]!;
    expect(e.xDiff).toEqual({ n: ['직원'], d: ['사원 정보'] });
    expect(e.attrs[0]).toMatchObject({ id: 'a1', defaultValue: "'X'", fkCand: { table: 'DEPT_M', column: 'DEPT_CD' } });
    expect('defaultValue' in e.attrs[1]!).toBe(false);
    expect('fkCand' in e.attrs[1]!).toBe(false);
    expect(toSnapshot(doc).entities[0]!.xDiff).toEqual({ n: ['직원'], d: ['사원 정보'] });
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[F-417] 형식이 틀린 기본값 · FK 후보 · xDiff는 쓰기 검증이 format으로 거부한다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'e1', name: '사원', attrs: [{ id: 'a1', name: '번호' }] });
    const peer = clone(doc);
    const sv = Y.encodeStateVector(peer);
    peer.transact(() => {
      const e = entitiesMap(peer).get('e1')!;
      e.set('xDiff', { n: 'x' });
      (e.get('attrs') as Y.Map<Y.Map<unknown>>).get('a1')!.set('defaultValue', 3);
      (e.get('attrs') as Y.Map<Y.Map<unknown>>).get('a1')!.set('fkCand', { table: 1 });
    });
    const r = validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv));
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.path).sort()).toEqual(['entities.e1.attrs.a1.defaultValue', 'entities.e1.attrs.a1.fkCand', 'entities.e1.xDiff']);
  });
});

describe('되살리기(reviveEntity)', () => {
  it('[RV-R02] 지운 엔터티와 같이 지운(같은 grp) 속성의 지움 표시를 걷는다 — 따로 지운 속성 · 관계는 그대로', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'p', name: '부모', attrs: [{ id: 'pk', name: '키' }] });
    addEntity(doc, { id: 'e', name: '사원', attrs: [{ id: 'a1', name: '번호' }, { id: 'a2', name: '옛 속성', del: { at: 't', by: 'u', grp: 'old' } }] });
    addRelation(doc, { id: 'r', from: 'p', to: 'e', kind: 'nonid' });
    const d = deleteEntity(doc, 'e', { by: 'u', grp: 'g1' });
    expect(d.ok).toBe(true);
    (entitiesMap(doc).get('e')!.get('attrs') as Y.Map<Y.Map<unknown>>).get('a1')!.set('del', { at: 't', by: 'u', grp: 'g1' });
    const r = reviveEntity(doc, 'e');
    expect(r).toEqual({ ok: true, attrs: ['a1'] });
    const e = liveItems(doc).entities.find((x) => x.id === 'e')!;
    expect(e.attrs.map((a) => a.id)).toEqual(['a1']);
    expect(liveItems(doc).relations).toEqual([]);
    expect(reviveEntity(doc, 'e')).toEqual({ ok: false, reason: 'not-deleted' });
    expect(reviveEntity(doc, 'none')).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('공용 가져오기 빌더(buildImport)', () => {
  const draft = {
    tables: [
      { phys: 'DEPT_M', logical: '부서', desc: null, logicalAlts: [], descAlts: [], columns: [col('DEPT_CD', '부서코드', { pk: true, required: true }), col('DEPT_NM', '부서명', { len: '100', defaultValue: "'미정'" })] },
      { phys: 'EMP_M', logical: '사원', desc: '사원 기본', logicalAlts: [{ value: '직원' }], descAlts: [{ value: '사원 정보' }], columns: [col('EMP_NO', '사원번호', { pk: true }), col('DEPT_CD', '부서코드', { required: true, fkCand: { table: 'DEPT_M', column: 'DEPT_CD' } }), col('GRD_CD', '직급코드'), col('UP_EMP', '상위사원번호')] },
      { phys: 'SKIP_M', logical: '건너뜀', desc: null, logicalAlts: [], descAlts: [], columns: [col('K', '키', { pk: true })] },
    ],
  };
  const rel = (child: string, parentKind: 'file' | 'target' | 'other', parentPhys: string, cols: [string, string][], o: { area?: string; id?: string; take?: boolean } = {}) => ({
    child, parentKind, parentPhys, parentAreaId: o.area ?? null, parentEntityId: o.id ?? null, columns: cols.map(([c, p]) => ({ col: c, parentCol: p })), status: 'new' as const, take: o.take ?? true,
  });
  const otherArea = '22222222-2222-4222-8222-222222222222';

  function existing() {
    const doc = createDoc(META);
    addEntity(doc, { id: 'e-grd', name: '직급', phys: 'GRD_M', attrs: [{ id: 'a-grd-cd', name: '직급코드', phys: 'GRD_CD', pk: true, nn: true }] });
    return doc;
  }
  const plan = (rels: ReturnType<typeof rel>[]) => ({
    tables: [
      { phys: 'DEPT_M', action: 'add' as const, revive: null }, { phys: 'EMP_M', action: 'add' as const, revive: null }, { phys: 'SKIP_M', action: 'skip' as const, revive: null },
    ],
    relations: rels,
  });

  it('[RV-R02][F-417] 기존 영역 — add 테이블 · 같은 파일 관계 · 대상 영역 부모 연결(linkedRelIds) · 다른 영역 참조 엔터티를 한 Y 트랜잭션으로 쓴다', () => {
    const doc = existing();
    const peer = clone(doc);
    const before = Y.encodeStateVector(doc);
    let txs = 0;
    doc.on('afterTransaction', () => { txs++; });
    const input: ImportInput = {
      batchId: 'b1', draft,
      plan: plan([
        rel('EMP_M', 'file', 'DEPT_M', [['DEPT_CD', 'DEPT_CD']]),
        rel('EMP_M', 'target', 'GRD_M', [['GRD_CD', 'GRD_CD']], { area: META.area, id: 'e-grd' }),
        rel('EMP_M', 'other', 'EMP_X', [['UP_EMP', 'X_NO']], { area: otherArea, id: 'e-x' }),
      ]),
      otherEntities: { [`${otherArea}/e-x`]: { id: 'e-x', phys: 'EMP_X', name: '외부사원', desc: '', attrs: [{ id: 'x1', phys: 'X_NO', name: '번호', type: 'V', len: 10, scale: null, pk: true, nn: true, desc: '' }] } },
      reviveEntities: {},
      newId: seqIds(),
    };
    const r = buildImport(doc, input);
    expect(txs).toBe(1);
    expect(r.review).toEqual([]);
    expect(r.counts).toEqual({ tables: 2, columns: 6, relations: 3, revived: 0 });
    const live = liveItems(doc);
    const emp = live.entities.find((e) => e.phys === 'EMP_M')!;
    expect(emp).toMatchObject({ name: '사원', desc: '사원 기본', imp: 'b1', xDiff: { n: ['직원'], d: ['사원 정보'] } });
    expect(emp.attrs.find((a) => a.phys === 'DEPT_CD')).toMatchObject({ fkCand: { table: 'DEPT_M', column: 'DEPT_CD' }, nn: true });
    expect(live.entities.find((e) => e.phys === 'DEPT_M')!.attrs[1]).toMatchObject({ defaultValue: "'미정'" });
    const ref = live.entities.find((e) => e.ref !== null)!;
    expect(ref).toMatchObject({ phys: 'EMP_X', ref: { area: otherArea, id: 'e-x' } });
    const linked = live.relations.filter((x) => x.from === 'e-grd');
    expect(linked).toHaveLength(1);
    expect(r.linkedRelIds).toEqual([linked[0]!.id]);
    expect(linked[0]!.fk).toEqual([{ child: emp.attrs.find((a) => a.phys === 'GRD_CD')!.id, parent: 'a-grd-cd' }]);
    // 만든 id = 새 엔터티 · 속성 · 관계(대상 부모 연결 관계도 이 묶음이 만든 것) — 기존 엔터티는 들지 않는다
    expect(r.createdIds).not.toContain('e-grd');
    expect(r.createdIds).toContain(linked[0]!.id);
    expect(new Set(r.createdIds).size).toBe(r.createdIds.length);
    expect(checkStructure(doc)).toEqual([]);
    // 갱신 하나로 다른 복제본에 같은 결과
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc, before));
    expect(liveItems(peer)).toEqual(live);
  });

  it('[RV-R02] 재검토 — 대상 부모가 사라짐 · 같은 물리명의 살아 있는 엔터티가 생김 · 되살릴 엔터티가 지운 상태가 아님이면 review에 담는다', () => {
    const doc = existing();
    addEntity(doc, { id: 'e-dept-new', name: '부서', phys: 'dept_m ' }); // 그사이 같은 물리명(대소문자 · 공백 무시)
    deleteEntity(doc, 'e-grd', { by: 'u' });
    addEntity(doc, { id: 'e-old', name: '옛', phys: 'OLD_M' });
    const r = buildImport(doc, {
      batchId: 'b1',
      draft: { tables: [...draft.tables, { phys: 'OLD_M', logical: '옛', desc: null, logicalAlts: [], descAlts: [], columns: [col('K', '키', { pk: true })] }] },
      plan: { tables: [...plan([]).tables, { phys: 'OLD_M', action: 'revive', revive: { source: 'deleted', entityId: 'e-old' } }], relations: [rel('EMP_M', 'target', 'GRD_M', [['GRD_CD', 'GRD_CD']], { area: META.area, id: 'e-grd' })] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds(),
    });
    expect(r.review).toEqual([
      { id: 'e-dept-new', kind: 'entity', why: 'same-name' },
      { id: 'e-grd', kind: 'entity', why: 'gone' },
      { id: 'e-old', kind: 'entity', why: 'changed' },
    ]);
  });

  it('[RV-R02] 되살리기 — deleted는 같은 id를 되살려 파일 컬럼으로 맞추고(같은 물리명 속성 id 유지 · 파일에 없는 속성은 지움), confirmed는 확정본 id로 넣는다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'e-old', name: '옛 사원', phys: 'EMP_M', attrs: [{ id: 'a-no', name: '번호', phys: 'emp_no' }, { id: 'a-gone', name: '없어질', phys: 'GONE' }] });
    deleteEntity(doc, 'e-old', { by: 'u', grp: 'g' });
    for (const id of ['a-no', 'a-gone']) (entitiesMap(doc).get('e-old')!.get('attrs') as Y.Map<Y.Map<unknown>>).get(id)!.set('del', { at: 't', by: 'u', grp: 'g' });
    const r = buildImport(doc, {
      batchId: 'b2',
      draft: { tables: [draft.tables[1]!, draft.tables[0]!] },
      plan: {
        tables: [{ phys: 'EMP_M', action: 'revive', revive: { source: 'deleted', entityId: 'e-old' } }, { phys: 'DEPT_M', action: 'revive', revive: { source: 'confirmed', entityId: 'e-dept' } }],
        relations: [rel('EMP_M', 'file', 'DEPT_M', [['DEPT_CD', 'DEPT_CD']])],
      },
      otherEntities: {},
      reviveEntities: { 'e-dept': { id: 'e-dept', phys: 'DEPT_M', name: '부서(확정)', desc: '', attrs: [{ id: 'a-dept-cd', phys: 'DEPT_CD', name: '부서코드', type: 'V', len: 5, scale: null, pk: true, nn: true, desc: '' }] } },
      newId: seqIds(),
    });
    expect(r.review).toEqual([]);
    expect(r.counts).toMatchObject({ tables: 2, revived: 2, relations: 1 });
    const live = liveItems(doc);
    const emp = live.entities.find((e) => e.id === 'e-old')!;
    expect(emp).toMatchObject({ name: '사원', phys: 'EMP_M', imp: 'b2' });
    expect(emp.attrs.map((a) => a.phys)).toEqual(['EMP_NO', 'DEPT_CD', 'GRD_CD', 'UP_EMP']);
    expect(emp.attrs[0]!.id).toBe('a-no');
    expect(live.entities.flatMap((e) => e.attrs.map((a) => a.id))).not.toContain('a-gone');
    const dept = live.entities.find((e) => e.id === 'e-dept')!;
    expect(dept.attrs.find((a) => a.phys === 'DEPT_CD')!.id).toBe('a-dept-cd');
    expect(r.createdIds).toEqual(expect.arrayContaining(['e-old', 'a-no', 'e-dept', 'a-dept-cd']));
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[RV-R02] importLowName = NFC · 앞뒤 공백 · 소문자(rules lowName과 같은 정의)', () => {
    expect(importLowName('  EMP_M ')).toBe('emp_m');
    expect(importLowName('가')).toBe('가'.toLowerCase());
  });
});

describe('묶음 적용 RPC 계약(batch-protocol)', () => {
  it('[F-422][ARCH-13.1] 경로 = 접두사/areas/{영역}/versions/{버전}/batches — 만들기 · 읽기가 왕복하고 형식 밖은 null', () => {
    const p = batchPath('/internal/v1', META.area, 3);
    expect(p).toBe(`/internal/v1/areas/${META.area}/versions/3/batches`);
    expect(parseBatchPath('/internal/v1', p)).toEqual({ areaId: META.area, ver: 3 });
    expect(parseBatchPath('/internal/v1', p.toUpperCase())).toBeNull();
    expect(parseBatchPath('/internal/v1', `/internal/v1/areas/${META.area}/versions/0/batches`)).toBeNull();
    expect(parseBatchPath('/internal/v1', `/internal/v1/areas/x/versions/1/batches`)).toBeNull();
  });

  it('[F-422] 재시도 계약 — requestKey = 가져오기 묶음 id + rev(취소는 + undo), 계약과 다른 키는 형식 오류', () => {
    expect(batchRequestKey('import_excel', 'b', 3)).toBe('import_excel:b:3');
    expect(batchRequestKey('restore', 'b', 4)).toBe('restore:b:undo:4');
    const req = fixture('batch-import-request.json') as Record<string, unknown>;
    expect(parseBatchRequest(req)).not.toBeNull();
    expect(parseBatchRequest({ ...req, requestKey: 'other' })).toBeNull();
  });

  it('[F-422][RV-R02] 고정 예시(api 어댑터 · collab 경로 시험이 함께 읽는다) — 요청 · 응답 · 실패 모양이 계약을 지난다', () => {
    const imp = parseBatchRequest(fixture('batch-import-request.json'))!;
    expect(imp).toMatchObject({ kind: 'import_excel', baseSeq: 7, expect: { importBatchRev: 2, planSeq: 7 } });
    const res = parseBatchRequest(fixture('batch-restore-request.json'))!;
    expect(res).toMatchObject({ kind: 'restore', payload: { removeIds: ['e-1', 'a-1'] } });
    expect(parseBatchReply(fixture('batch-reply.json'))).toMatchObject({ seqFrom: 8, seqTo: 8, replayed: false });
    const f = fixture('batch-failures.json') as Array<{ status: number; body: unknown }>;
    for (const x of f) {
      const b = parseBatchFailure(x.body);
      expect(b, JSON.stringify(x)).not.toBeNull();
      expect(BATCH_HTTP[b!.code]).toBe(x.status);
    }
    expect(parseBatchFailure(f.find((x) => x.status === 409 && (x.body as { code: string }).code === 'plan_changed')!.body)!.review).toEqual([{ id: 'e-grd', kind: 'entity', why: 'changed' }]);
  });

  it('[F-422] 형식 검사 — 종류 · 순번 · 실행자 · 감사 · 종류별 payload가 틀리면 null', () => {
    const req = fixture('batch-import-request.json') as Record<string, unknown>;
    expect(parseBatchRequest(null)).toBeNull();
    expect(parseBatchRequest({ ...req, kind: 'import_ddl' })).toBeNull();
    expect(parseBatchRequest({ ...req, baseSeq: -1 })).toBeNull();
    expect(parseBatchRequest({ ...req, actor: { id: 'u' } })).toBeNull();
    expect(parseBatchRequest({ ...req, audit: { act: '' } })).toBeNull();
    expect(parseBatchRequest({ ...req, payload: { ...(req.payload as object), draft: null } })).toBeNull();
    const res = fixture('batch-restore-request.json') as Record<string, unknown>;
    expect(parseBatchRequest({ ...res, payload: { changeBatchId: 'x', alsoRemove: [], removeIds: [] } })).toBeNull();
    expect(parseBatchRequest({ ...res, payload: { ...(res.payload as object), removeIds: [1] } })).toBeNull();
    expect(parseBatchReply({ seqFrom: 1 })).toBeNull();
    expect(parseBatchFailure({ code: 'nope' })).toBeNull();
    // bulk(T-P2-503c) — 접두사 'bulk:' · payload 형(BulkAlignPayload)을 본다(자세한 표는 std-align-503c.test.ts)
    expect(parseBatchRequest({ ...req, kind: 'bulk', requestKey: 'bulk:x', expect: { importBatchId: null, importBatchRev: null }, payload: {} })).toBeNull();
    expect(parseBatchRequest({ ...req, kind: 'bulk', requestKey: 'bulk:x', expect: { importBatchId: null, importBatchRev: null }, payload: { label: 'l', basis: { srcSeq: 1, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] } })).not.toBeNull();
  });

  it('[F-422] batch 알림 — 서버 묶음이 반영됐음을 연결에 알린다(parseNotice가 받는다)', () => {
    const n = parseNotice(JSON.stringify({ t: 'batch', kind: 'import_excel', changeBatchId: 'c', seqTo: 9 }));
    expect(n).toEqual({ t: 'batch', kind: 'import_excel', changeBatchId: 'c', seqTo: 9 });
  });
});
