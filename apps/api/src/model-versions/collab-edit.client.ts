import {
  COLLAB_EDIT_RPC_PATHS, COLLAB_EDIT_RPC_TIMEOUT_MS, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_URL_DEFAULT, COLLAB_RPC_URL_ENV,
  parseCollabPurgeReply, parseCollabReflectReply, type CollabEditRpcOp, type CollabPurgeReply, type CollabPurgeRequest, type CollabReflectReply, type CollabReflectRequest,
} from '@neodb/domain';
import { CollabRpcError, postCollabRpc } from './collab-rpc.client.js';

/**
 * 작업본을 고치는 collab 내부 RPC(T-P3-014a — 계약 @neodb/domain collab-edit.ts, 받는 쪽 013): 지운 항목 완전히 지우기 · 물리에 반영.
 * 전송(주소 · 비밀 · X-Request-Id · 실패 종류)은 고정 RPC(collab-rpc.client)와 같다. 거부 응답은 결과로 돌려주고, 전송 실패만 CollabRpcError.
 */
export const COLLAB_EDIT_RPC = Symbol('COLLAB_EDIT_RPC');

export interface CollabEditRpc {
  purgeTrash(req: CollabPurgeRequest, requestId: string): Promise<CollabPurgeReply>;
  reflectPhys(req: CollabReflectRequest, requestId: string): Promise<CollabReflectReply>;
}

export interface HttpCollabEditOptions { url?: string; secretFile?: string; timeoutMs?: Partial<Record<CollabEditRpcOp, number>> }

export class HttpCollabEditRpc implements CollabEditRpc {
  private readonly url: string;
  private readonly secretFile: string;
  private readonly timeout: Record<CollabEditRpcOp, number>;

  constructor(o: HttpCollabEditOptions = {}) {
    this.url = (o.url ?? process.env[COLLAB_RPC_URL_ENV] ?? COLLAB_RPC_URL_DEFAULT).replace(/\/+$/, '');
    this.secretFile = o.secretFile ?? process.env[COLLAB_RPC_SECRET_FILE_ENV] ?? COLLAB_RPC_SECRET_FILE_DEFAULT;
    this.timeout = { ...COLLAB_EDIT_RPC_TIMEOUT_MS, ...(o.timeoutMs ?? {}) };
  }

  purgeTrash(req: CollabPurgeRequest, requestId: string): Promise<CollabPurgeReply> {
    return this.call('purgeTrash', req, requestId, parseCollabPurgeReply);
  }

  reflectPhys(req: CollabReflectRequest, requestId: string): Promise<CollabReflectReply> {
    return this.call('reflectPhys', req, requestId, parseCollabReflectReply);
  }

  private async call<T>(op: CollabEditRpcOp, req: unknown, requestId: string, parse: (v: unknown) => T | null): Promise<T> {
    const v = parse(await postCollabRpc({ url: this.url, secretFile: this.secretFile, path: COLLAB_EDIT_RPC_PATHS[op], timeoutMs: this.timeout[op] }, req, requestId));
    if (!v) throw new CollabRpcError({ kind: 'malformed' });
    return v;
  }
}
