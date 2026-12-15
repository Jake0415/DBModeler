import { describe, expect, it } from 'vitest';
import { addEntity, createDoc, deleteEntity, entitiesMap } from '@neodb/model-doc';
import { AppError } from '../../src/common/errors.js';
import type { CollabBatchOutcome, ModelApplyPort } from '../../src/model-imports/apply.js';
import { parseEntityId } from '../../src/entity-library/entity-library.service.js';
import { CollabLibFlagPort, LIB_FLAG_KIND, libFlagBatch, libFlagError, libFlagPortFromEnv, type LibFlagRequest } from '../../src/entity-library/lib-flag.port.js';
import { libraryStateOf, libraryStateText, w2EntitiesOfBody, w2EntitiesOfDoc } from '../../src/entity-library/library-read.js';

// T-P5-404 공통 엔터티 라이브러리 — 순수 부분(읽기 · 상태 · collab lib_flag 요청 · 실패 대응)
const errOf = (e: unknown): string => {
  if (!(e instanceof AppError)) return String(e);
  const r = e.getResponse() as { code: string; field?: string; detail?: { reason?: string } };
  return [e.getStatus(), r.code, r.field, r.detail?.reason].filter((x) => x !== undefined).join(' ');
};
const AREA = '0b9d6a52-1f6e-4a3e-8f1a-2f5f5d9b7c10';
const REQ: LibFlagRequest = {
  areaId: AREA, ver: 2, baseSeq: 7, entityId: 'e1', lib: true, actor: { id: 'tmod', name: '모델러', sessRev: 3 }, origin: { ip: '127.0.0.1', ua: 'ua', requestId: 'r1' },
  audit: { act: '공통 엔터티 등록', kind: 'work', target: '고객 › 고객(TB_CUST)', why: '공통 엔터티로 등록 — 확정 대기', sysCode: 'ERP', before: { lib: false }, after: { lib: true } },
};
const fakeApply = (o: CollabBatchOutcome) => {
  const sent: Array<{ areaId: string; ver: number; req: unknown }> = [];
  const port: ModelApplyPort = { send: async (areaId, ver, req) => { sent.push({ areaId, ver, req }); return o; } };
  return { sent, port };
};

describe('[RP-R03] 라이브러리 읽기 — 확정본 사본 · 작업본 문서', () => {
  it('[BH-model-550] 확정본 사본 — 지운 엔터티 · 지운 속성 빼고 lib · ref(판) 그대로', () => {
    const es = w2EntitiesOfBody({ entities: [
      { id: 'a', name: '고객', phys: 'TB_CUST', lib: true, attrs: [{ id: 'x', name: '번호', phys: 'NO', type: 'V', pk: true, nn: true }, { id: 'y', del: { at: 1 } }] },
      { id: 'b', name: '참조', phys: 'TB_R', ref: { area: 'S', id: 'a', ver: 3 }, attrs: [] },
      { id: 'c', name: '지움', phys: 'TB_D', del: { at: 1 }, attrs: [] },
      { id: 'd', name: '옛참조', phys: 'TB_O', ref: { area: 'S', id: 'q' } },
    ] });
    expect(es.map((e) => e.id)).toEqual(['a', 'b', 'd']);
    expect(es[0]).toEqual({ id: 'a', name: '고객', phys: 'TB_CUST', ref: null, lib: true, attrs: [{ id: 'x', name: '번호', phys: 'NO', type: 'V', pk: true, nn: true }] });
    expect(es[1]).toMatchObject({ lib: false, ref: { area: 'S', id: 'a', ver: 3 } });
    expect(es[2]!.ref).toEqual({ area: 'S', id: 'q' });
    expect(w2EntitiesOfBody(null)).toEqual([]);
    expect(w2EntitiesOfBody({ entities: 'x' })).toEqual([]);
  });

  it('[BH-model-548] 작업본 문서 — 엔터티 Y.Map lib 칸 · 참조 판 · 지운 엔터티 빠짐', () => {
    const doc = createDoc({ systemCode: 'ERP', area: AREA, ver: 2 });
    const a = addEntity(doc, { name: '고객', phys: 'TB_CUST', attrs: [{ name: '번호', phys: 'NO', type: 'V', len: 10, pk: true, nn: true }] });
    const b = addEntity(doc, { name: '참조', phys: 'TB_R', ref: { area: 'S', id: 'x', ver: 2 } });
    const c = addEntity(doc, { name: '지움', phys: 'TB_D' });
    entitiesMap(doc).get(a)!.set('lib', true);
    expect(deleteEntity(doc, c, { by: 'tmod' }).ok).toBe(true);
    const es = w2EntitiesOfDoc(doc);
    expect(es.map((e) => [e.id, e.lib, e.ref])).toEqual(expect.arrayContaining([[a, true, null], [b, false, { area: 'S', id: 'x', ver: 2 }]]));
    expect(es.map((e) => e.id)).not.toContain(c);
    expect(es.find((e) => e.id === a)!.attrs[0]).toMatchObject({ phys: 'NO', pk: true });
  });

  it('[BH-model-549] 상태 — 작업본 lib × 확정본 등록', () => {
    expect([libraryStateOf(true, true), libraryStateOf(true, false), libraryStateOf(false, true), libraryStateOf(false, false)]).toEqual(['registered', 'pending', 'unreg_pending', 'unregistered']);
    expect(['registered', 'pending', 'unreg_pending', 'unregistered'].map((s) => libraryStateText(s as never))).toEqual(['등록', '확정 대기', '해제 대기', '등록 해제됨']);
  });

  it('경로 엔터티 id — 1 ~ 128자', () => {
    expect(parseEntityId('e1')).toBe('e1');
    for (const bad of ['', 'x'.repeat(129), undefined]) { try { parseEntityId(bad); expect.unreachable(); } catch (e) { expect(errOf(e)).toBe('400 VALIDATION_MALFORMED entityId'); } }
  });
});

describe('[D-169 §7] collab 묶음 lib_flag — 요청 · 실패 대응', () => {
  it('요청 — 종류 lib_flag · payload { entityId, lib } · 실행자 · 출처 · 감사 · baseSeq 그대로', () => {
    const b = libFlagBatch(REQ, 'k');
    expect(b).toEqual({
      kind: LIB_FLAG_KIND, requestKey: `lib_flag:${AREA}:2:k`, baseSeq: 7, expect: { importBatchId: null, importBatchRev: null },
      actor: REQ.actor, origin: REQ.origin, audit: REQ.audit, payload: { entityId: 'e1', lib: true },
    });
    expect(libFlagBatch(REQ).requestKey).not.toBe(libFlagBatch(REQ).requestKey);
  });

  it('성공이면 끝 — 원본 영역 · 작업 판으로 보낸다', async () => {
    const f = fakeApply({ kind: 'ok', reply: { seqFrom: 8, seqTo: 8, changeBatchId: 'cb', createdIds: [], linkedRelIds: [], replayed: false } });
    await new CollabLibFlagPort(f.port).setLib(REQ);
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]).toMatchObject({ areaId: AREA, ver: 2, req: { kind: 'lib_flag', payload: { entityId: 'e1', lib: true } } });
  });

  it('collab 400(아직 모르는 종류) · 연결 실패 · 시간 초과 · 결과 불명 → 503 SERVER_UNAVAILABLE', async () => {
    const outs: CollabBatchOutcome[] = [
      { kind: 'failed', status: 400, failure: { code: 'bad_request' } }, { kind: 'failed', status: 400, failure: null },
      { kind: 'unknown', why: 'network' }, { kind: 'unknown', why: 'timeout' }, { kind: 'unknown', why: 'unavailable' }, { kind: 'failed', status: 401, failure: null },
      { kind: 'failed', status: 422, failure: { code: 'rejected' } },
    ];
    for (const o of outs) {
      const e = await new CollabLibFlagPort(fakeApply(o).port).setLib(REQ).then(() => null, (x: unknown) => x);
      expect(errOf(e), JSON.stringify(o)).toBe('503 SERVER_UNAVAILABLE');
    }
  });

  it('감사 실패 500 SERVER_AUDIT_FAILED(collab이 전부 되돌림) · 결재 중 · 확정 409 LOCK_HELD · 재검사 403 · 회수 401 · 없음 404', () => {
    const f = (code: string, status: number) => errOf(libFlagError({ kind: 'failed', status, failure: { code: code as never } }, '등록하'));
    expect(f('audit_failed', 500)).toBe('500 SERVER_AUDIT_FAILED');
    expect(f('locked', 423)).toBe('409 LOCK_HELD review');
    expect(f('confirmed', 409)).toBe('409 LOCK_HELD confirmed');
    expect(f('forbidden', 403)).toBe('403 FORBIDDEN_STALE_PERMISSION');
    expect(f('revoked', 403)).toBe('401 SESSION_REVOKED stale');
    expect(f('not_found', 404)).toBe('404 NOT_FOUND');
  });

  it('collab 주소가 없으면 포트 없음(서비스가 503)', () => {
    expect(libFlagPortFromEnv({})).toBeNull();
    expect(libFlagPortFromEnv({ COLLAB_RPC_URL: 'http://127.0.0.1:1' })).toBeInstanceOf(CollabLibFlagPort);
  });
});
