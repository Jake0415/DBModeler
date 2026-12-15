import { randomUUID } from 'node:crypto';
import type { BatchAudit, BatchKind, BatchRequest } from '@neodb/model-doc';
import { fail, type AppError } from '../common/errors.js';
import { collabApplyPortFromEnv } from '../model-imports/collab-apply.client.js';
import type { CollabBatchOutcome, ModelApplyPort } from '../model-imports/apply.js';

/**
 * 작업본 엔터티 lib 칸 쓰기 포트(T-P5-404 · D-169 §7) — collab 묶음 RPC 종류 'lib_flag'(payload { entityId, lib }).
 * 받는 쪽(model-doc BATCH_KINDS 'lib_flag' · collab 처리기 · 엔터티 lib 칸)은 T-P5-403이 더한다 — 그 전에는 collab이 400 bad_request로 거부하고 API는 503 SERVER_UNAVAILABLE.
 * 감사는 collab이 묶음과 같은 트랜잭션에서 쓴다(audit — 실패하면 묶음 전체를 되돌리고 500 audit_failed → SERVER_AUDIT_FAILED).
 */
export const LIB_FLAG_PORT = Symbol('LIB_FLAG_PORT');
export const LIB_FLAG_KIND = 'lib_flag' as const;

export interface LibFlagRequest {
  areaId: string; ver: number; baseSeq: number; entityId: string; lib: boolean;
  actor: { id: string; name: string; sessRev: number };
  origin: { ip: string | null; ua: string | null; requestId: string | null };
  audit: BatchAudit;
}
export interface LibFlagPort {
  /** 성공이면 그대로 끝, 실패는 계약 오류(AppError)로 던진다 */
  setLib(req: LibFlagRequest): Promise<void>;
}

/** collab 묶음 요청(종류 lib_flag) — 요청 키는 호출마다 새로(같은 값을 다시 쓰면 collab이 바뀐 것 없이 끝낸다 — 멱등은 값 판정이 맡는다) */
export function libFlagBatch(r: LibFlagRequest, requestKey: string = randomUUID()): BatchRequest<{ entityId: string; lib: boolean }> {
  return {
    kind: LIB_FLAG_KIND as unknown as BatchKind, requestKey: `lib_flag:${r.areaId}:${r.ver}:${requestKey}`, baseSeq: r.baseSeq,
    expect: { importBatchId: null, importBatchRev: null }, actor: r.actor, origin: r.origin, audit: r.audit,
    payload: { entityId: r.entityId, lib: r.lib },
  };
}

/**
 * collab 결과 → 계약 오류(조각 x-errors 안으로만): 연결 실패 · 시간 초과 · 결과 불명 · 400(아직 모르는 종류) → 503 SERVER_UNAVAILABLE,
 * 감사 실패 → 500 SERVER_AUDIT_FAILED, 결재 중 · 확정 → 409 LOCK_HELD, 권한 재검사 거부 → 403 FORBIDDEN_STALE_PERMISSION, 세션 회수 → 401 SESSION_REVOKED,
 * 영역 · 판 · 엔터티 없음 → 404, 그 밖(쓰기 검증 거부 · 비밀 틀림 등) → 503(다시 시도 — 값 판정이 멱등).
 */
export function libFlagError(o: Exclude<CollabBatchOutcome, { kind: 'ok' }>, verb: string): AppError {
  if (o.kind === 'unknown') return fail('SERVER_UNAVAILABLE');
  switch (o.failure?.code) {
    case 'audit_failed': return fail('SERVER_AUDIT_FAILED', { verb });
    case 'locked': return fail('LOCK_HELD', undefined, { detail: { reason: 'review' } });
    case 'confirmed': return fail('LOCK_HELD', undefined, { detail: { reason: 'confirmed' } });
    case 'forbidden': return fail('FORBIDDEN_STALE_PERMISSION');
    case 'revoked': return fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    case 'not_found': return fail('NOT_FOUND');
    default: return fail('SERVER_UNAVAILABLE');
  }
}

export class CollabLibFlagPort implements LibFlagPort {
  constructor(private readonly apply: ModelApplyPort, private readonly verb = '등록하') {}
  async setLib(r: LibFlagRequest): Promise<void> {
    const o = await this.apply.send(r.areaId, r.ver, libFlagBatch(r) as BatchRequest);
    if (o.kind !== 'ok') throw libFlagError(o, r.lib ? this.verb : '해제하');
  }
}

/** 환경 변수로 포트를 만든다 — collab 주소가 없으면 null(서비스가 503 SERVER_UNAVAILABLE) */
export function libFlagPortFromEnv(env: NodeJS.ProcessEnv = process.env): LibFlagPort | null {
  const apply = collabApplyPortFromEnv(env);
  return apply ? new CollabLibFlagPort(apply) : null;
}
