import { sql } from 'drizzle-orm';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_SECRET_HEADER, COLLAB_RPC_URL_ENV } from '@neodb/domain';
import { BATCH_CLIENT_TIMEOUT_MS_DEFAULT, movePath, parseBatchFailure, parseBatchReply } from '@neodb/model-doc';
import type { Db } from '../common/db.provider.js';
import { readRpcSecret } from '../model-versions/collab-rpc.client.js';
import type { AreaRefDto } from './move-impact.js';
import type { EntityMoveOutcome, EntityMoveRequestToCollab, ModelMovePort } from './move-port.js';

/** D-161. 복구 후에도 처음 결과를 반환하도록 실제 반영 수는 빼기 묶음과 함께 커밋한 감사 행에서 읽는다. */
export function collabMovePortFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): ModelMovePort | null {
  const url = env[COLLAB_RPC_URL_ENV]?.trim();
  if (!url) return null;
  const secretFile = env[COLLAB_RPC_SECRET_FILE_ENV]?.trim() || COLLAB_RPC_SECRET_FILE_DEFAULT;
  const timeout = Number(env.COLLAB_BATCH_CLIENT_TIMEOUT_MS?.trim() || BATCH_CLIENT_TIMEOUT_MS_DEFAULT);
  if (!Number.isSafeInteger(timeout) || timeout < 1) throw new Error('COLLAB_BATCH_CLIENT_TIMEOUT_MS는 양의 정수여야 합니다');
  const endpoint = url.replace(/\/+$/, '') + movePath(COLLAB_RPC_PREFIX);

  async function move(req: EntityMoveRequestToCollab): Promise<EntityMoveOutcome> {
    const secret = readRpcSecret(secretFile);
    if (!secret) return { kind: 'failed', status: 401, failure: null };
    const signal = AbortSignal.timeout(timeout);
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST', signal, body: JSON.stringify(req),
        headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: secret,
          ...(req.origin.requestId ? { [COLLAB_RPC_REQUEST_ID_HEADER]: req.origin.requestId } : {}) },
      });
    } catch {
      return { kind: 'unknown', why: signal.aborted ? 'timeout' : 'network' };
    }
    const body = await res.json().catch(() => null);
    if (signal.aborted) return { kind: 'unknown', why: 'timeout' };
    if (res.status !== 200) {
      const failure = parseBatchFailure(body);
      // F-1754 — collab 503 + reverted true(대상 넣기 실패 뒤 원본을 되돌렸다 — apps/collab batch/move-run.ts)는 결과 불명이 아니라 ‘아무것도 남지 않음’:
      // 같은 요청 키에는 실패 기록이 남아 같은 키 재시도가 같은 실패를 받는다 — 서비스가 계약 X-01대로 500 SERVER_INTERNAL로 답한다(결과 불명 409 아님 — TP6205-02)
      if (res.status === 503 && (body as { reverted?: unknown } | null)?.reverted === true) return { kind: 'unknown', why: 'reverted' };
      if (res.status === 503 || (res.status >= 500 && failure?.code !== 'audit_failed')) return { kind: 'unknown', why: 'unavailable' };
      return { kind: 'failed', status: res.status, failure };
    }
    if (!body || typeof body !== 'object' || !('out' in body) || !('in' in body) || !('entityId' in body)) return { kind: 'unknown', why: 'malformed' };
    const out = parseBatchReply(body.out), inn = parseBatchReply(body.in);
    if (!out || !inn || typeof body.entityId !== 'string' || !body.entityId || body.entityId !== inn.createdIds[0]) {
      return { kind: 'unknown', why: 'malformed' };
    }
    const impact = await db.execute<{ cut: number; fk: number; followed: AreaRefDto[]; later: AreaRefDto[] }>(sql`
      select jsonb_array_length(o.after->'cut') as cut, jsonb_array_length(o.after->'fkToPlain') as fk,
             coalesce(f.after->'refsFollowed', '[]'::jsonb) as followed,
             coalesce(f.after->'refsLater', o.after->'refsLater', '[]'::jsonb) as later from audit.events o
        left join audit.events f on f.target = ${out.changeBatchId} and f.after->>'move' = 'refs' and f.actor_id = o.actor_id
       where o.actor_id = ${req.actor.id} and o.result = 'ok' and o.after->>'changeBatchId' = ${out.changeBatchId}
         and o.after->>'move' = 'out' limit 1`);
    const row = impact.rows[0];
    if (!row || row.cut == null || row.fk == null) return { kind: 'unknown', why: 'unavailable' };
    return { kind: 'ok', reply: { newEntityId: body.entityId, cut: row.cut, fkToPlain: row.fk, refsFollowed: row.followed, refsLater: row.later,
      batches: { source: out.changeBatchId, target: inn.changeBatchId } } };
  }
  return { move };
}
