// 종류 area_retype · area_clone · area_revert — 업무 영역 옮기기 · 복제의 작업본 변경(T-P6-303 · D-185 · D-186, 본문 · 순수 함수는 @neodb/model-doc area-doc.ts).
// api 포트(AREA_DOC_PORT)가 DB 커밋 뒤 보낸다(D-186): 옮기기 = area_retype(같은 문서 — 타입 바꾸기 + 참조 다시 잇기 한 갱신),
// 복제 = area_clone(새 영역 v1 문서 경로 · 원본 문서는 extraDocs로 읽음 · 대상이 비어 있지 않으면 422 rejected not_empty),
// 보상 = area_revert(앞선 묶음의 변경 전 값 복원 — 근거는 그 묶음 감사 after.undo, 복제면 대상 비우기. 앞선 묶음이 없으면 바꾸지 않고 성공).
// 실행자 재검사는 공통 흐름(tx.ts)이 area.manage(조직)로 한다 — 영역 관리는 Admin 일이고 모델 편집 권한(model.edit)과 다르다. area_revert는 시스템 복구(실행자 · 판 고정 안 봄).
// 멱등 = change_batches.request_key(재응답 = 첫 결과 + 감사 after.areaDoc). 같은 키 · 다른 본문(지문 fp) · 다른 문서 · 다른 실행자는 409 stale(request_key_reused).
// 편집 막기(D-186 ①): api가 DB 커밋 전에 area-hold 경로로 문서 전체 막기를 걸고(키 area:<요청 키>), 이 묶음 커밋이 그 막기를 푼다.
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  AREA_CLONE_KEY_PREFIX, applyAreaClone, areaRevertKey, applyAreaRetype, applyAreaUndo, clearAreaDoc, docName,
  type AreaClonePayload, type AreaDocCounts, type AreaDocUndo, type AreaRetypePayload, type AreaRevertPayload, type BatchReply, type BatchRequest,
} from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';
import { USER_COLUMNS, todayStr, userFromRow } from '../../auth/session.js';
import { judgeBatchActor } from '../tx.js';
import { BatchError, type BatchKindHandler, type BatchWhere, type BuildResult } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

/** 문서 전체 막기 키(area-hold 경로 · 묶음 커밋 해제가 같은 값) */
export const areaHoldKey = (requestKey: string): string => `area:${requestKey}`;

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
/** 요청 지문 — 종류 + 본문(키 순서와 무관) */
export const areaDocFingerprint = (req: Pick<BatchRequest, 'kind' | 'payload'>): string => createHash('sha256').update(stable([req.kind, req.payload])).digest('hex');

export type AreaActorJudge = (q: DbTx, actor: BatchRequest['actor']) => Promise<'revoked' | 'forbidden' | null>;
export const judgeAreaActorDb: AreaActorJudge = async (q, actor) => {
  const [u] = rowsOf<Record<string, unknown>>(await q.execute(sql`select ${sql.raw(USER_COLUMNS)} from iam.users u where u.id = ${actor.id}`));
  return judgeBatchActor(u ? userFromRow(u) : null, actor.sessRev, '', todayStr(), 'area.manage');
};

/**
 * 재응답 — 같은 키 되돌림 표시가 있으면(첫 묶음이 있든 없든 — RR1-02) 409 stale(reverted). 같은 요청 키의 첫 묶음이 있으면 ① (area_revert 밖) 실행자를 지금 다시 판정(거부면 403) ② 첫 묶음의 문서 · 실행자(area_revert는 보지 않음) · 지문이
 * 이 요청과 같을 때만 첫 결과(+ 감사 after.areaDoc). 다르면 409 stale.
 */
export async function replayAreaDoc(q: DbTx, req: BatchRequest, at: BatchWhere, judge: AreaActorJudge = judgeAreaActorDb): Promise<BatchReply | null> {
  // tomb = 같은 키 되돌림 묶음(area_revert:<키>)이 커밋됐나 — 첫 묶음과 함께 읽는다(area_revert 자신은 보지 않음)
  const [cb] = rowsOf<{ id: string; area_id: string; ver: number | string; by: string; tomb?: boolean }>(
    await q.execute(sql`select id, area_id, ver, by, exists(select 1 from model.change_batches t where t.request_key = ${areaRevertKey(req.requestKey)}) as tomb
      from model.change_batches where request_key = ${req.requestKey}`));
  // (수정 2 TP6303-RR1-02) 원래 묶음 · 되돌림 둘 다 커밋됐으면 되돌림 표시가 원래 성공보다 먼저 — 원복된 문서를 성공으로 재응답하지 않는다(실행자 판정 전).
  // api는 이 거절을 받으면 같은 키 커밋 · 되돌림 여부를 DB로 보고 보상을 이어 간다
  if (cb?.tomb && req.kind !== 'area_revert') throw new BatchError('stale', {}, 'reverted — 이 요청 키는 이미 되돌렸습니다(새 요청으로 다시 하세요)');
  if (!cb) {
    // (수정 1 TP6303-02) 되돌림 표시 — api가 결과 불명 뒤 이 키를 되돌렸으면(area_revert:<키> 묶음 커밋) 늦게 온 원래 묶음은 적용하지 않는다.
    // 트랜잭션 안 재응답(tx.ts)은 버전 행 잠금 아래라 되돌림 커밋과 직렬화된다
    if (req.kind !== 'area_revert') {
      const [tomb] = rowsOf<unknown>(await q.execute(sql`select 1 as x from model.change_batches where request_key = ${areaRevertKey(req.requestKey)}`));
      if (tomb) throw new BatchError('stale', {}, 'reverted — 이 요청 키는 이미 되돌렸습니다(새 요청으로 다시 하세요)');
    }
    return null;
  }
  if (req.kind !== 'area_revert') {
    const verdict = await judge(q, req.actor);
    if (verdict) throw new BatchError(verdict);
  }
  const [a] = rowsOf<{ fp: string | null; area_doc: AreaDocCounts | null }>(await q.execute(sql`select after->>'fp' as fp, after->'areaDoc' as area_doc from audit.events
    where after->>'changeBatchId' = ${cb.id} order by id limit 1`));
  const same = cb.area_id === at.areaId && Number(cb.ver) === at.ver && (req.kind === 'area_revert' || cb.by === req.actor.id) && a?.fp === areaDocFingerprint(req);
  if (!same) throw new BatchError('stale', {}, 'request_key_reused — 같은 요청 키로 다른 영역 작업본 변경(문서 · 실행자 · 본문)을 보냈습니다');
  const r = await replyOf(q, cb.id);
  return r && (a?.area_doc ? { ...r, areaDoc: a.area_doc } : r);
}

const docsOf = (prepared: unknown): Map<string, Y.Doc> => (prepared as { docs?: Map<string, Y.Doc> } | undefined)?.docs ?? new Map();
const noop = async (): Promise<void> => undefined;
const counts = (converted: number, relinked: number, dropped: number): AreaDocCounts => ({ converted, relinked, dropped });
function result(req: BatchRequest, label: string, c: AreaDocCounts, extra: Partial<BuildResult> & { after?: Record<string, unknown>; release: string }): BuildResult {
  const { after, release, ...rest } = extra;
  return {
    createdIds: [], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: label,
    applied: c.converted + c.relinked + c.dropped, areaDoc: c,
    auditAfter: { areaDoc: c, fp: areaDocFingerprint(req), ...(after ?? {}) },
    moveHold: { key: areaHoldKey(release), release: true },
    ...rest,
  };
}

export const areaRetypeKind: BatchKindHandler = {
  keepsTypes: true, // TP6G7B-03 — 옮기기 · 복제만(중지 타입 판정 없음)
  kind: 'area_retype',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,
  actorPerm: 'area.manage',
  replay: (q, req, at) => replayAreaDoc(q, req, at),
  build(doc, req) {
    const p = req.payload as AreaRetypePayload;
    const r = applyAreaRetype(doc, p);
    return result(req, '업무 영역 옮기기 전', counts(r.converted, r.relinked, 0), { validate: r.validate, after: { undo: r.undo }, release: req.requestKey });
  },
  check: noop,
  businessTx: noop,
};

export const areaCloneKind: BatchKindHandler = {
  keepsTypes: true,
  kind: 'area_clone',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,
  actorPerm: 'area.manage',
  extraDocs: (req) => [(req.payload as AreaClonePayload).from],
  replay: (q, req, at) => replayAreaDoc(q, req, at),
  build(doc, req, _ctx, prepared) {
    const p = req.payload as AreaClonePayload;
    const src = docsOf(prepared).get(docName(p.from.areaId, p.from.ver));
    if (!src) throw new BatchError('not_found', {}, '복제 원본 작업본이 없습니다');
    const r = applyAreaClone(doc, src, p);
    if (!r.ok) throw new BatchError('rejected', { issues: [{ code: 'not_empty', path: 'doc' }] }, '복제 대상 작업본이 비어 있지 않습니다');
    return result(req, '업무 영역 복제 전', counts(r.converted, r.relinked, r.dropped), { after: { from: p.from, copied: r.copied }, release: req.requestKey });
  },
  check: noop,
  businessTx: noop,
};

/** 되돌릴 근거 — undo = 옮기기 변경 전 값 · clear = 복제 대상 비우기 · none = 앞선 묶음 없음(바꾸지 않음) */
type RevertPlan = { undo: AreaDocUndo } | { clear: true } | { none: true };

export const areaRevertKind: BatchKindHandler = {
  keepsTypes: true,
  kind: 'area_revert',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,
  systemRecovery: true,
  replay: (q, req, at) => replayAreaDoc(q, req, at),
  // 쓰기 차례를 얻고 버전을 잠근 저장 트랜잭션 안에서 읽는다(prepareTx) — 같은 문서의 원래 묶음이 아직 진행 중이면 그 커밋 뒤에 본다
  async prepareTx(q, req, at): Promise<RevertPlan> {
    const of = (req.payload as AreaRevertPayload).of;
    const [cb] = rowsOf<{ id: string; area_id: string; ver: number | string; seq_to: number | string | null }>(
      await q.execute(sql`select id, area_id, ver, seq_to from model.change_batches where request_key = ${of}`));
    if (!cb) return { none: true };
    if (cb.area_id !== at.areaId || Number(cb.ver) !== at.ver) throw new BatchError('stale', {}, '되돌릴 묶음이 다른 문서에 있습니다');
    // (수정 1 TP6303-01) 그 묶음 뒤에 저장된 편집(사용자 · 다른 묶음 — 막기가 풀린 뒤)이 있으면 되돌리지 않는다: 비우기 · 변경 전 값 복원이
    // 그 편집을 지운다. 409 stale(changed_after) → api는 DB 보상을 멈추고 실패를 감사에 남긴다(데이터를 지우지 않음)
    const [later] = rowsOf<{ later: boolean }>(await q.execute(sql`select exists(select 1 from model.ydoc_updates
      where area_id = ${at.areaId} and ver = ${at.ver} and seq > ${Number(cb.seq_to ?? 0)}) as later`));
    if (later?.later) throw new BatchError('stale', {}, 'changed_after — 되돌릴 묶음 뒤에 저장된 편집이 있어 되돌리지 않습니다');
    if (of.startsWith(AREA_CLONE_KEY_PREFIX)) return { clear: true };
    const [a] = rowsOf<{ undo: AreaDocUndo | null }>(await q.execute(sql`select after->'undo' as undo from audit.events where after->>'changeBatchId' = ${cb.id} order by id limit 1`));
    return { undo: a?.undo ?? { attrs: [], refs: [] } };
  },
  build(doc, req, _ctx, prepared) {
    const plan = (prepared as { base: RevertPlan }).base;
    const of = (req.payload as AreaRevertPayload).of;
    if ('none' in plan) return result(req, '영역 작업본 되돌림 전', counts(0, 0, 0), { after: { of, none: true }, release: of });
    if ('clear' in plan) return result(req, '영역 작업본 되돌림 전', counts(clearAreaDoc(doc), 0, 0), { after: { of }, release: of });
    const u = applyAreaUndo(doc, plan.undo);
    return result(req, '영역 작업본 되돌림 전', counts(u.restored, 0, 0), { validate: u.validate, after: { of }, release: of });
  },
  check: noop,
  businessTx: noop,
};

export const AREA_DOC_BATCH_KINDS: readonly BatchKindHandler[] = [areaRetypeKind, areaCloneKind, areaRevertKind];
