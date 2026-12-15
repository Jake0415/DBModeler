// 공통 엔터티 라이브러리 등록 · 해제 묶음 'lib_flag'(T-P5-403 · D-169 §7 — api 404 modelRegisterLibraryEntity · modelUnregisterLibraryEntity가 원본 영역 작업본에 보낸다).
// payload { entityId, lib } — 작업본 엔터티 lib 칸 설정(true만 저장) · 해제(칸 삭제). 권한 · 세션 · 판 고정 재검사는 공통 흐름(다른 묶음 종류와 같음).
// 거부: 없거나 지운 엔터티 → 400 bad_request issues [{ code: 'deleted' }] · 참조 엔터티 → [{ code: 'ref' }] (계약 400 VALIDATION_FORMAT reason과 같은 낱말).
// 갱신 하나 = 실행 취소 한 번(사본 쓰기 한 번). 멱등 재응답 근거 = change_batches.request_key(checkpoint_restore와 같음).
// lib 칸은 이 묶음(과 승인된 되돌리기)만 바꾼다 — 쓰기 검증 libChange = [그 엔터티](TP5403-01: 일반 공동 편집의 lib 변경은 lib-modified로 거부).
import { sql } from 'drizzle-orm';
import { applyLibFlag, type BatchRequest, type LibFlagPayload } from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';
import { BatchError, type BatchKindHandler } from '../types.js';
import { judgeMoveActorDb, type MoveActorJudge } from './move.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: { payload: unknown }): LibFlagPayload => req.payload as LibFlagPayload;

/**
 * 재응답(수정 1 TP5403-02 — D-169 §1) — 같은 요청 키의 첫 묶음이 있으면 ① 실행자를 지금 다시 판정하고(거부면 403 revoked · forbidden — 권한이 회수된 뒤
 * 재요청이 200으로 보이지 않게) ② 첫 묶음의 영역 · 버전 · 실행자 · 본문(감사 after의 entityId · lib)이 이 요청과 같을 때만 그 결과를 돌려준다.
 * 다르면 409 stale(request_key_reused — 이동 묶음과 같은 멱등 충돌 코드, api CONFLICT_STATE).
 */
export async function replayLibFlag(
  q: DbTx, req: BatchRequest, at?: { areaId: string; ver: number }, judge: MoveActorJudge = judgeMoveActorDb,
): Promise<Awaited<ReturnType<typeof replyOf>>> {
  const [cb] = rowsOf<{ id: string; area_id: string; ver: number | string; by: string }>(
    await q.execute(sql`select id, area_id, ver, by from model.change_batches where request_key = ${req.requestKey}`));
  if (!cb) return null;
  const verdict = await judge(q, cb.area_id, req.actor);
  if (verdict) throw new BatchError(verdict);
  const [a] = rowsOf<{ entity_id: string | null; lib: string | null }>(await q.execute(sql`select after->>'entityId' as entity_id, after->>'lib' as lib from audit.events
    where after->>'changeBatchId' = ${cb.id} order by id limit 1`));
  const p = payloadOf(req);
  const same = cb.by === req.actor.id && (!at || (cb.area_id === at.areaId && Number(cb.ver) === at.ver))
    && a?.entity_id === p.entityId && a?.lib === String(p.lib);
  if (!same) throw new BatchError('stale', {}, 'request_key_reused — 같은 요청 키로 다른 등록 · 해제(영역 · 버전 · 실행자 · 본문)를 보냈습니다');
  return replyOf(q, cb.id);
}

export const libFlagKind: BatchKindHandler = {
  kind: 'lib_flag',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,

  replay(q, req, at) {
    return replayLibFlag(q, req, at);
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
      validate: { libChange: [p.entityId] },
    };
  },

  async check() { /* 업무 행 없음 — 엔터티 상태는 build가 최신 문서에서 본다 */ },
  async businessTx() { /* 업무 상태 없음 — lib 칸은 문서에만(확정되면 확정본 스냅샷이 판별 근거, D-169 ②) */ },
};
