/**
 * 업무 영역 옮기기 · 복제가 작업본(collab Yjs 문서)을 고치는 포트(T-P6-202 · D-185 · T-P6-303 · D-186).
 * 실제 구현 = collab 묶음 경로(@neodb/model-doc area-doc.ts — area_retype · area_clone · area_revert) + 문서 전체 막기 경로(area-docs/holds).
 * 연결 자리는 한 곳(area-life.module.ts의 AREA_DOC_PORT provider — areaDocPortFromEnv). COLLAB_RPC_URL이 없으면 null → 변경이 필요한 옮기기 · 복제 · 모두 처리는
 * 트랜잭션 전에 503 SERVER_UNAVAILABLE(detail.reason = area_doc_pending)로 막는다(D-185 되돌리기 경로 — DB · 감사 바꾸지 않음).
 *
 * 호출 규칙(D-186 — collab은 별도 DB 연결이라 api가 영역 · 버전 행을 잠근 트랜잭션 안에서는 부를 수 없다):
 *  ① 영역을 잠근 트랜잭션(tx1) 안에서 hold(on) — 그 문서 편집을 막고(실패면 tx1 되돌림 = 아무것도 안 바뀜), DB 쓰기 · 감사(작업본 대기 표시 doc.state pending) 커밋.
 *  ② 커밋 뒤 retype · cloneDoc(같은 requestKey 재요청 = 첫 결과). 그 묶음 커밋이 막기를 푼다.
 *  ③ 성공이면 tx2(반영 감사 doc.state done · 복제 멱등 끝남 기록). 포트 실패면 hold(off) + 보상 tx(자기가 바꾼 칸만 · rev 다시 읽어) → 409 area_doc_failed.
 *     tx2가 실패하면(Y-02) revert(작업본 되돌림) + 보상 tx.
 *  ④ api가 커밋 뒤 · 포트 전에 멈추면 대기 표시가 남는다 — 서비스의 recoverAreaDocs가 같은 requestKey로 다시 보내거나 보상한다.
 *  (수정 1) 실패는 종류(AreaDocPortError.kind)로 가른다 — 확정 거절 · 실행자 재검사 실패는 보상, 결과 불명은 커밋 확인 뒤 완료 또는 같은 키 되돌림(TP6303-02 · 07).
 *  되돌림은 그 묶음 뒤에 저장된 편집이 있으면 collab이 409 stale(changed_after)로 거절한다(TP6303-01).
 */
import { readFileSync } from 'node:fs';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_SECRET_HEADER, COLLAB_RPC_URL_ENV } from '@neodb/domain';
import {
  BATCH_CLIENT_TIMEOUT_MS_DEFAULT, areaHoldPath, areaRevertKey, batchPath, parseBatchFailure, parseBatchReply,
  type AreaClonePayload, type AreaRetypePayload, type AreaRevertPayload, type BatchReply, type BatchRequest,
} from '@neodb/model-doc';

export const AREA_DOC_PORT = Symbol('AREA_DOC_PORT');
/** 영역 상태 바뀜 알림 기한(ms) — 알림은 API 응답 뒤가 아니라 응답 전에 기다리므로 짧게(T-P6-407) */
export const AREA_STATE_NOTIFY_TIMEOUT_MS = 2_000;
/** 영역 상태 바뀜 알림 경로(collab area-state.ts AREA_STATE_PATH와 같음 — 시험이 본다) · 본문 { areaId } · 응답 200 { docs } */
export const AREA_STATE_PATH = `${COLLAB_RPC_PREFIX}/area-docs/state`;
const stateReplyOk = (v: unknown): boolean => !!v && typeof v === 'object' && Number.isInteger((v as { docs?: unknown }).docs) && ((v as { docs: number }).docs >= 0);

/** 속성 하나의 타입 바꾸기 — 대상 DBMS 매핑으로 바꾼 값(len · scale null = 칸 지움) */
export interface AreaRetype { entityId: string; attrId: string; type: string; len: number | null; scale: number | null }
/** 참조 다시 잇기 — 이 문서의 참조 엔터티 중 ref.area = from인 것을 to(이름 toName · 참조 버전 0 · 대기 — Y-03)로 */
export interface AreaRelink { from: string; to: string; toName: string }
export interface AreaDocRef { areaId: string; ver: number }
/** 실행자 — collab이 area.manage · 세션 rev로 다시 본다 */
export interface AreaDocActor { id: string; name: string; sessRev: number }
/** 묶음 감사 칸(collab이 결과 칸을 더해 같은 트랜잭션에 쓴다) — sysCode = 감사 열람 범위 */
export interface AreaDocAudit { sysCode: string; ip: string | null }

/** 옮기기: 같은 문서(영역 id 그대로)에 타입 바꾸기 + 참조 다시 잇기를 한 묶음으로 */
export interface AreaRetypeRequest { requestKey: string; doc: AreaDocRef; retype: AreaRetype[]; relink: AreaRelink[]; actor: AreaDocActor; audit: AreaDocAudit }
export interface AreaRetypeReply { converted: number; relinked: number }

/**
 * 복제: from 문서의 지금 내용을 to(새 영역 v1 · edit, 비어 있음)에 복사 — 복사본에 retype · relink를 적용하고,
 * dropRefsTo의 영역을 가리키는 참조 엔터티(와 그 엔터티에 닿는 관계 · 보기 자리)는 빼고 넣는다
 */
export interface AreaCloneRequest {
  requestKey: string; from: AreaDocRef; to: AreaDocRef; retype: AreaRetype[]; relink: AreaRelink[]; dropRefsTo: string[]; actor: AreaDocActor; audit: AreaDocAudit;
}
export interface AreaCloneReply { converted: number; relinked: number; dropped: number }
/** 되돌림(D-186 보상) — of = 되돌릴 묶음의 requestKey, doc = 그 묶음의 문서. 앞선 묶음이 없으면 바꾸지 않고 restored 0 */
export interface AreaRevertRequest { of: string; doc: AreaDocRef; actor: AreaDocActor; audit: AreaDocAudit }

export interface AreaDocPort {
  /** 문서 전체 편집 막기(on) · 풀기(off). key = 묶음 requestKey */
  hold(key: string, docs: AreaDocRef[], on: boolean, requestId: string): Promise<void>;
  retype(req: AreaRetypeRequest, requestId: string): Promise<AreaRetypeReply>;
  cloneDoc(req: AreaCloneRequest, requestId: string): Promise<AreaCloneReply>;
  revert(req: AreaRevertRequest, requestId: string): Promise<{ restored: number }>;
  /**
   * 영역 상태 바뀜 알림(T-P6-407 · D-194 ② — 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제 커밋 뒤). collab이 그 영역 열린 문서를 DB로 다시 판정한다.
   * 실패는 부르는 쪽이 로그만 남긴다(API 응답을 막지 않음 — collab은 쓰기를 받을 때 영역 상태를 다시 본다). 없으면(시험 가짜 포트) 알리지 않는다
   */
  areaChanged?(areaId: string, requestId: string): Promise<void>;
}

/**
 * 포트 실패 종류(수정 1 TP6303-02 · 07):
 *  rejected = collab이 확정으로 거절(4xx · 500 audit_failed — 바꾸지 않았다) → 보상 tx 뒤 409 area_doc_failed
 *  unknown  = 결과 불명(전송 실패 · 시간 초과 · 503 · 그 밖 5xx · 형식 틀린 200) — collab이 커밋했을 수 있다 → 서비스가 같은 requestKey의 커밋을 확인해 완료하거나 되돌린다
 *  revoked · forbidden = 실행자 재검사 실패(collab 403) → 보상 뒤에도 401 SESSION_REVOKED · 403 FORBIDDEN_STALE_PERMISSION(모두 처리 actorGone — TP6202-04)
 */
export type AreaDocFailKind = 'rejected' | 'unknown' | 'revoked' | 'forbidden';

/** 포트 실패 — kind로 확정 거절과 결과 불명을 가른다. code = collab 실패 코드(있으면 — 예: stale) · message에 collab 설명(changed_after · reverted 등) */
export class AreaDocPortError extends Error {
  constructor(message: string, readonly reason: string = 'area_doc_failed', readonly status: number | null = null, readonly kind: AreaDocFailKind = 'rejected', readonly code: string | null = null) { super(message); }
}

/** fetch 한 번의 결과를 실패 종류로(200은 부르는 쪽이 본다) */
export function failKindOf(status: number, code: string | null): AreaDocFailKind {
  if (status === 0 || status === 503 || (status >= 500 && code !== 'audit_failed')) return 'unknown';
  if (status === 403 && (code === 'revoked' || code === 'forbidden')) return code;
  return 'rejected';
}

/** fetch 한 번의 결과 — status 0 = 전송 실패 · 시간 초과 */
type Sent = { status: number; body: unknown };

export interface CollabAreaDocOptions { url: string; secretFile: string; timeoutMs: number; fetch?: typeof fetch; log?: (m: string) => void; tries?: number }

/**
 * collab 실제 포트. 결과 불명(전송 실패 · 시간 초과 · 503)이면 같은 requestKey로 tries번까지 다시 보낸다(collab 재응답 = 첫 결과) —
 * 그래도 불명이면 AreaDocPortError(서비스가 보상 + revert로 되돌림).
 */
export class CollabAreaDocPort implements AreaDocPort {
  constructor(private readonly o: CollabAreaDocOptions) {}

  private secret(): string {
    try {
      return readFileSync(this.o.secretFile, 'utf8').split(/\r?\n/)[0]!.trim();
    } catch {
      return '';
    }
  }

  private async post(path: string, body: unknown, requestId: string, timeoutMs = this.o.timeoutMs): Promise<Sent> {
    const secret = this.secret();
    if (!secret) {
      (this.o.log ?? ((m: string) => console.error(m)))(`[api] collab 내부 RPC 비밀 파일을 읽을 수 없습니다(${this.o.secretFile}) — 설정 오류`);
      return { status: 401, body: null };
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await (this.o.fetch ?? fetch)(`${this.o.url.replace(/\/+$/, '')}${path}`, {
        method: 'POST', signal: ac.signal, body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: secret, [COLLAB_RPC_REQUEST_ID_HEADER]: requestId },
      });
      const text = await res.text();
      let parsed: unknown = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
      return { status: res.status, body: parsed };
    } catch {
      return { status: 0, body: null };
    } finally {
      clearTimeout(timer);
    }
  }

  private async batch<P>(doc: AreaDocRef, req: BatchRequest<P>, requestId: string): Promise<BatchReply> {
    const tries = Math.max(1, this.o.tries ?? 2);
    let last: Sent = { status: 0, body: null };
    let kind: AreaDocFailKind = 'unknown';
    for (let i = 0; i < tries; i++) {
      last = await this.post(batchPath(COLLAB_RPC_PREFIX, doc.areaId, doc.ver), req, requestId);
      if (last.status === 200) {
        const r = parseBatchReply(last.body);
        if (r) return r;
        kind = 'unknown';
        continue; // 형식이 틀린 응답 = 결과 불명 — 같은 키로 다시
      }
      kind = failKindOf(last.status, parseBatchFailure(last.body)?.code ?? null);
      if (kind !== 'unknown') break; // 확정 실패(4xx · 500 audit_failed) · 실행자 재검사 실패
    }
    const f = parseBatchFailure(last.body);
    throw new AreaDocPortError(`작업본 묶음 ${req.kind} 실패(${last.status || '전송'}${f ? ` ${f.code}` : ''}${f?.message ? ` — ${f.message}` : ''})`, 'area_doc_failed', last.status || null, kind, f?.code ?? null);
  }

  private envelope<P>(kind: BatchRequest['kind'], requestKey: string, act: string, target: string, actor: AreaDocActor, audit: AreaDocAudit, requestId: string, payload: P): BatchRequest<P> {
    return {
      kind, requestKey, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null }, actor: { ...actor },
      origin: { ip: audit.ip, ua: null, requestId },
      audit: { act, kind: 'admin', target, why: '', sysCode: audit.sysCode },
      payload,
    };
  }

  async hold(key: string, docs: AreaDocRef[], on: boolean, requestId: string): Promise<void> {
    const r = await this.post(areaHoldPath(COLLAB_RPC_PREFIX), { key, on, docs }, requestId);
    if (r.status !== 200) {
      const code = parseBatchFailure(r.body)?.code ?? null;
      throw new AreaDocPortError(`작업본 편집 막기 ${on ? '걸기' : '풀기'} 실패(${r.status || '전송'})`, 'area_doc_failed', r.status || null, failKindOf(r.status, code), code);
    }
  }

  async areaChanged(areaId: string, requestId: string): Promise<void> {
    // 알림은 짧게 기다린다(API 응답 지연 상한) — 묶음 기한과 따로
    const r = await this.post(AREA_STATE_PATH, { areaId }, requestId, Math.min(this.o.timeoutMs, AREA_STATE_NOTIFY_TIMEOUT_MS));
    if (r.status !== 200 || !stateReplyOk(r.body)) throw new AreaDocPortError(`영역 상태 알림 실패(${r.status || '전송'})`, 'area_doc_failed', r.status || null, failKindOf(r.status, parseBatchFailure(r.body)?.code ?? null));
  }

  async retype(q: AreaRetypeRequest, requestId: string): Promise<AreaRetypeReply> {
    const payload: AreaRetypePayload = { retype: q.retype, relink: q.relink };
    const r = await this.batch(q.doc, this.envelope('area_retype', q.requestKey, '업무 영역 작업본 타입 · 참조 바꾸기', q.doc.areaId, q.actor, q.audit, requestId, payload), requestId);
    return { converted: r.areaDoc?.converted ?? 0, relinked: r.areaDoc?.relinked ?? 0 };
  }

  async cloneDoc(q: AreaCloneRequest, requestId: string): Promise<AreaCloneReply> {
    const payload: AreaClonePayload = { from: q.from, retype: q.retype, relink: q.relink, dropRefsTo: q.dropRefsTo };
    const r = await this.batch(q.to, this.envelope('area_clone', q.requestKey, '업무 영역 작업본 복제', `${q.from.areaId} → ${q.to.areaId}`, q.actor, q.audit, requestId, payload), requestId);
    return { converted: r.areaDoc?.converted ?? 0, relinked: r.areaDoc?.relinked ?? 0, dropped: r.areaDoc?.dropped ?? 0 };
  }

  async revert(q: AreaRevertRequest, requestId: string): Promise<{ restored: number }> {
    const payload: AreaRevertPayload = { of: q.of };
    const r = await this.batch(q.doc, this.envelope('area_revert', areaRevertKey(q.of), '업무 영역 작업본 되돌림', q.doc.areaId, q.actor, q.audit, requestId, payload), requestId);
    return { restored: r.areaDoc?.converted ?? 0 };
  }
}

/** 포트 연결 자리 — COLLAB_RPC_URL이 있으면 collab 실제 포트, 없으면 null(D-185 503 area_doc_pending 경로). 시험은 모듈의 AreaDocPortRef.port를 바꿔 끼운다 */
export function areaDocPortFromEnv(env: NodeJS.ProcessEnv = process.env): AreaDocPort | null {
  const url = env[COLLAB_RPC_URL_ENV]?.trim();
  if (!url) return null;
  const raw = env.COLLAB_BATCH_CLIENT_TIMEOUT_MS?.trim();
  const t = raw ? Number(raw) : BATCH_CLIENT_TIMEOUT_MS_DEFAULT;
  if (!Number.isInteger(t) || t < 1) throw new Error(`COLLAB_BATCH_CLIENT_TIMEOUT_MS 값이 올바르지 않습니다(1 이상의 정수): ${raw}`);
  return new CollabAreaDocPort({ url, secretFile: env[COLLAB_RPC_SECRET_FILE_ENV]?.trim() || COLLAB_RPC_SECRET_FILE_DEFAULT, timeoutMs: t });
}

/** 모듈 provider 값 — 서비스는 부를 때마다 ref.port를 본다(시험이 바꿔 끼울 수 있게) */
export class AreaDocPortRef {
  constructor(public port: AreaDocPort | null) {}
}
