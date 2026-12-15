// 공통 엔터티 라이브러리 등록 · 해제 묶음 'lib_flag'(T-P5-403 · D-169 §7 — api 404 modelRegisterLibraryEntity · modelUnregisterLibraryEntity가 원본 영역 작업본에 보낸다).
// payload { entityId, lib } — 작업본 엔터티 lib 칸 설정(true만 저장) · 해제(칸 삭제). 권한 · 세션 · 판 고정 재검사는 공통 흐름(다른 묶음 종류와 같음).
// 거부: 없거나 지운 엔터티 → 400 bad_request issues [{ code: 'deleted' }] · 참조 엔터티 → [{ code: 'ref' }] (계약 400 VALIDATION_FORMAT reason과 같은 낱말).
// 갱신 하나 = 실행 취소 한 번(사본 쓰기 한 번). 멱등 재응답 근거 = change_batches.request_key(checkpoint_restore와 같음).
import { sql } from 'drizzle-orm';
import { applyLibFlag, type LibFlagPayload } from '@neodb/model-doc';
import { BatchError, type BatchKindHandler } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: { payload: unknown }): LibFlagPayload => req.payload as LibFlagPayload;

export const libFlagKind: BatchKindHandler = {
  kind: 'lib_flag',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,

  async replay(q, req) {
    const [cb] = rowsOf<{ id: string }>(await q.execute(sql`select id from model.change_batches where request_key = ${req.requestKey}`));
    return cb ? replyOf(q, cb.id) : null;
  },

  build(doc, req) {
    const p = payloadOf(req);
    const r = applyLibFlag(doc, p.entityId, p.lib);
    if (!r.ok) {
      throw new BatchError('bad_request', { issues: [{ code: r.reason, path: `entities.${p.entityId}` }] },
        r.reason === 'ref' ? '참조 엔터티는 공통 엔터티 라이브러리에 등록 · 해제할 수 없습니다' : '없거나 지운 엔터티입니다');
    }
    return {
      createdIds: [], linkedRelIds: [], review: [], watch: new Map([[p.entityId, 'entity']]), fileHash: null,
      checkpointLabel: p.lib ? '공통 엔터티 등록 전' : '공통 엔터티 등록 해제 전',
      applied: r.changed ? 1 : 0,
      auditAfter: { entityId: p.entityId, lib: p.lib, changed: r.changed },
    };
  },

  async check() { /* 업무 행 없음 — 엔터티 상태는 build가 최신 문서에서 본다 */ },
  async businessTx() { /* 업무 상태 없음 — lib 칸은 문서에만(확정되면 확정본 스냅샷이 판별 근거, D-169 ②) */ },
};
