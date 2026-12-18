/**
 * collab 묶음 적용 어댑터(T-P2-403b 할 일 7 · D-038 ③-㉡ · F-422) — ModelApplyPort 구현.
 * 전송: @neodb/domain collab-rpc(T-P2-602a) — COLLAB_RPC_URL · 접두사 · 공유 비밀(파일 첫 줄 = 새 값) · X-Request-Id. 경로 · 요청 · 응답은 @neodb/model-doc batch-protocol.
 * 시간 제한 COLLAB_BATCH_CLIENT_TIMEOUT_MS(기본 20초 — collab 묶음 기한 15초보다 길게 해 collab이 먼저 끊고 답한다).
 * 이 어댑터는 DB 트랜잭션 · 풀 연결을 잡지 않는다 — 부르는 쪽(서비스)이 트랜잭션 A를 커밋한 뒤에 부른다.
 */
import { readFileSync } from 'node:fs';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_SECRET_HEADER, COLLAB_RPC_URL_ENV } from '@neodb/domain';
import { BATCH_CLIENT_TIMEOUT_MS_DEFAULT, batchPath, parseBatchFailure, parseBatchReply, type BatchFailure, type BatchRequest } from '@neodb/model-doc';
import { fail, type AppError } from '../common/errors.js';
import type { CollabBatchOutcome, ModelApplyPort } from './apply.js';

export interface CollabApplyOptions {
  url: string;
  secretFile: string;
  timeoutMs: number;
  fetch?: typeof fetch;
  log?: (m: string) => void;
}

export class CollabApplyClient implements ModelApplyPort {
  constructor(private readonly o: CollabApplyOptions) {}


  async send(areaId: string, ver: number, req: BatchRequest): Promise<CollabBatchOutcome> {
    const log = this.o.log ?? ((m: string) => console.error(m));
    let secret: string;
    try {
      secret = readFileSync(this.o.secretFile, 'utf8').split(/\r?\n/)[0]!.trim();
    } catch {
      secret = '';
    }
    if (!secret) {
      log(`[api] collab 내부 RPC 비밀 파일을 읽을 수 없습니다(${this.o.secretFile}) — 설정 오류`);
      return { kind: 'failed', status: 401, failure: null };
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), this.o.timeoutMs);
    let res: Response;
    try {
      res = await (this.o.fetch ?? fetch)(`${this.o.url.replace(/\/+$/, '')}${batchPath(COLLAB_RPC_PREFIX, areaId, ver)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: secret, ...(req.origin.requestId ? { [COLLAB_RPC_REQUEST_ID_HEADER]: req.origin.requestId } : {}) },
        body: JSON.stringify(req),
        signal: ac.signal,
      });
    } catch {
      clearTimeout(timer);
      return { kind: 'unknown', why: ac.signal.aborted ? 'timeout' : 'network' };
    }
    // 기한은 본문을 다 읽을 때까지(TP2406kb-02) — 헤더 뒤 본문이 늦어도 기한이 지나면 결과 불명으로 끊고 부르는 쪽이 DB로 확인한다
    // 기한 전 본문 읽기 실패(연결 끊김)는 받은 상태 코드로 전과 같이 분류한다(R1-02 — 423 등은 failed(status), 200 · 503은 결과 불명)
    let body: unknown = null;
    try {
      const text = await res.text();
      body = text ? JSON.parse(text) : null;
    } catch {
      if (ac.signal.aborted) return { kind: 'unknown', why: 'timeout' };
      return res.status === 200 ? { kind: 'unknown', why: 'malformed' } : res.status === 503 ? { kind: 'unknown', why: 'unavailable' } : { kind: 'failed', status: res.status, failure: null };
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 200) {
      const reply = parseBatchReply(body);
      return reply ? { kind: 'ok', reply } : { kind: 'unknown', why: 'malformed' };
    }
    const failure = parseBatchFailure(body);
    // 503 · 그 밖 5xx(감사 실패 아님) = 결과 불명 — 서비스가 DB로 확인한다
    if (res.status === 503 || (res.status >= 500 && failure?.code !== 'audit_failed')) return { kind: 'unknown', why: 'unavailable' };
    if (res.status === 401) log('[api] collab 내부 RPC 401 — 공유 비밀이 맞지 않습니다(설정 오류)');
    return { kind: 'failed', status: res.status, failure };
  }
}

/** 환경 변수로 포트를 만든다 — collab 주소(COLLAB_RPC_URL)가 있을 때만(없으면 undefined → 기존 영역 적용은 409 collab_apply_pending 유지) */
export function collabApplyPortFromEnv(env: NodeJS.ProcessEnv = process.env): ModelApplyPort | undefined {
  const url = env[COLLAB_RPC_URL_ENV]?.trim();
  if (!url) return undefined;
  const raw = env.COLLAB_BATCH_CLIENT_TIMEOUT_MS?.trim();
  const t = raw ? Number(raw) : BATCH_CLIENT_TIMEOUT_MS_DEFAULT;
  if (!Number.isInteger(t) || t < 1) throw new Error(`COLLAB_BATCH_CLIENT_TIMEOUT_MS 값이 올바르지 않습니다(1 이상의 정수): ${raw}`);
  return new CollabApplyClient({ url, secretFile: env[COLLAB_RPC_SECRET_FILE_ENV]?.trim() || COLLAB_RPC_SECRET_FILE_DEFAULT, timeoutMs: t });
}

/**
 * collab 실패 → api 오류(T-P2-403b 할 일 1 상태 대응표). plan_changed · 결과 불명은 서비스가 따로 처리한다(재계획 · DB 확인).
 * 400 · 413 형식 오류 → SERVER_INTERNAL(api 버그) · 401 비밀 틀림 → SERVER_INTERNAL(+ 오류 로그) · 403 revoked → SESSION_REVOKED · forbidden → FORBIDDEN_STALE_PERMISSION ·
 * 404 → NOT_FOUND · 409 stale → CONFLICT_STALE_REVISION · confirmed → CONFLICT_STATE(confirmed) · 422 → CONFLICT_STATE(collab_rejected, issues) · 423 → LOCK_HELD ·
 * 500 audit_failed → SERVER_AUDIT_FAILED. 그 밖 → SERVER_INTERNAL.
 */
export function collabFailureError(status: number, f: BatchFailure | null, action: string): AppError {
  switch (f?.code) {
    case 'revoked': return fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    case 'forbidden': return fail('FORBIDDEN_STALE_PERMISSION');
    case 'not_found': return fail('NOT_FOUND');
    case 'stale': return fail('CONFLICT_STALE_REVISION');
    case 'confirmed': return fail('CONFLICT_STATE', { action }, { detail: { reason: 'confirmed' } });
    // 수정 1 TP6G7B-03: 묶음이 사용 중지한 타입을 다시 씀(collab issues type_retired) — 타입 중지 거절과 같은 사유 retired(화면 문구 TYPE_CONFLICT_MSG.retired)
    case 'rejected': return fail('CONFLICT_STATE', { action }, { detail: { reason: (f.issues ?? []).some((i) => i.code === 'type_retired') ? 'retired' : 'collab_rejected', issues: f.issues ?? [] } });
    case 'locked': return fail('LOCK_HELD', undefined, { detail: { reason: 'review' } });
    case 'audit_failed': return fail('SERVER_AUDIT_FAILED', { verb: action });
    case 'plan_changed': return fail('IMPORT_PLAN_CHANGED', undefined, { detail: { basis: [], changes: [] } });
    case 'unavailable': return fail('CONFLICT_STATE', { action }, { detail: { reason: 'collab_unavailable' } });
    default: return fail('SERVER_INTERNAL', undefined, { detail: { collabStatus: status } });
  }
}
