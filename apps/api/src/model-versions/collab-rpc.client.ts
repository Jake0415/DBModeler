import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import {
  COLLAB_RPC_PATHS, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_SECRET_HEADER, COLLAB_RPC_TIMEOUT_MS,
  COLLAB_RPC_URL_DEFAULT, COLLAB_RPC_URL_ENV, parseModelFreezeReply, parseModelUnfreezeReply,
  type CollabRpcOutcome, type ModelFreezeRequest, type ModelFreezeResult, type ModelUnfreezeReply, type ModelUnfreezeRequest,
} from '@neodb/domain';

/**
 * collab 내부 RPC 호출(T-P2-602 — 전송 계약 @neodb/domain collab-rpc.ts, 602a). 공개 API가 아니다.
 * 확정 신청(model-versions.service)이 트랜잭션 밖에서 부른다(F-422 — 버전 행 잠금을 쥔 채 collab을 기다리지 않는다).
 * 결과: freeze 성공이면 { seq, at, hash }, 그 밖은 CollabRpcError(outcome — 시간 초과 · 연결 실패 · HTTP 상태 · 모양 틀림 · 거부 사유).
 * 비밀은 요청마다 파일에서 다시 읽는다(교체 — infra 360줄, 두 줄이면 첫 줄 = 새 값). 비밀 값은 로그 · 오류에 싣지 않는다.
 */
export const COLLAB_RPC = Symbol('COLLAB_RPC');

export class CollabRpcError extends Error {
  /** code = collab이 답한 오류 코드(200 아님 — 예: 500 audit_failed). 본문이 없거나 모양이 다르면 null */
  constructor(readonly outcome: CollabRpcOutcome, readonly code: string | null = null) {
    super(`collab RPC 실패 — ${outcome.kind === 'refused' ? outcome.reason : outcome.kind === 'http' ? `HTTP ${outcome.status}` : outcome.kind}`);
  }
}

export interface CollabRpc {
  freeze(req: ModelFreezeRequest, requestId: string): Promise<ModelFreezeResult>;
  /** 고정 해제 — 거부 응답(not_frozen · key_mismatch · not_found)도 결과로 돌려준다. 전송 실패는 CollabRpcError */
  unfreeze(req: ModelUnfreezeRequest, requestId: string): Promise<ModelUnfreezeReply>;
}

/** 비밀 파일 첫 줄(앞뒤 공백 제거) — 없거나 비면 null(호출하면 503 — 설정 누락을 숨기지 않는다) */
export function readRpcSecret(file: string): string | null {
  try {
    const first = readFileSync(file, 'utf8').split(/\r?\n/).map((s) => s.trim()).find((s) => s.length > 0);
    return first ?? null;
  } catch {
    return null;
  }
}

export interface HttpCollabRpcOptions { url?: string; secretFile?: string; timeoutMs?: Partial<typeof COLLAB_RPC_TIMEOUT_MS> }

@Injectable()
export class HttpCollabRpc implements CollabRpc {
  private readonly url: string;
  private readonly secretFile: string;
  private readonly timeout: { freeze: number; unfreeze: number };

  constructor(o: HttpCollabRpcOptions = {}) {
    this.url = (o.url ?? process.env[COLLAB_RPC_URL_ENV] ?? COLLAB_RPC_URL_DEFAULT).replace(/\/+$/, '');
    this.secretFile = o.secretFile ?? process.env[COLLAB_RPC_SECRET_FILE_ENV] ?? COLLAB_RPC_SECRET_FILE_DEFAULT;
    this.timeout = { ...COLLAB_RPC_TIMEOUT_MS, ...(o.timeoutMs ?? {}) };
  }

  async freeze(req: ModelFreezeRequest, requestId: string): Promise<ModelFreezeResult> {
    const v = parseModelFreezeReply(await this.post('freeze', req, requestId));
    if (!v) throw new CollabRpcError({ kind: 'malformed' });
    if (!v.ok) throw new CollabRpcError({ kind: 'refused', reason: v.reason });
    return { seq: v.seq, at: v.at, hash: v.hash };
  }

  async unfreeze(req: ModelUnfreezeRequest, requestId: string): Promise<ModelUnfreezeReply> {
    const v = parseModelUnfreezeReply(await this.post('unfreeze', req, requestId));
    if (!v) throw new CollabRpcError({ kind: 'malformed' });
    return v;
  }

  private post(op: 'freeze' | 'unfreeze', body: unknown, requestId: string): Promise<unknown> {
    return postCollabRpc({ url: this.url, secretFile: this.secretFile, path: COLLAB_RPC_PATHS[op], timeoutMs: this.timeout[op] }, body, requestId);
  }
}

/** RPC 한 번 — 200 본문(JSON)을 돌려준다. 그 밖(비밀 없음 · 연결 실패 · 시간 초과 · 200 아님 · JSON 아님)은 CollabRpcError. 고정 · 편집(collab-edit.client) RPC가 함께 쓴다 */
export async function postCollabRpc(o: { url: string; secretFile: string; path: string; timeoutMs: number }, body: unknown, requestId: string): Promise<unknown> {
  const secret = readRpcSecret(o.secretFile);
  if (!secret) throw new CollabRpcError({ kind: 'network' });
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), o.timeoutMs);
  try {
    const res = await fetch(`${o.url}${o.path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: secret, [COLLAB_RPC_REQUEST_ID_HEADER]: requestId },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    if (res.status !== 200) {
      const b = (await res.json().catch(() => null)) as { code?: unknown } | null;
      throw new CollabRpcError({ kind: 'http', status: res.status }, typeof b?.code === 'string' ? b.code : null);
    }
    try {
      return await res.json();
    } catch {
      if (ac.signal.aborted) throw new CollabRpcError({ kind: 'timeout' });
      throw new CollabRpcError({ kind: 'malformed' });
    }
  } catch (e) {
    if (e instanceof CollabRpcError) throw e;
    throw new CollabRpcError({ kind: ac.signal.aborted ? 'timeout' : 'network' });
  } finally {
    clearTimeout(t);
  }
}
