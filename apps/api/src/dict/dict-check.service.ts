import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { apiError, scopeDeniedDetail, type Actor, type ApprItemKind, type DictChangeRow } from '@neodb/domain';
import { listDictChanges } from '@neodb/db';
import { canUser, dictChangeFields, dictChangeSince, hasBlocking, type PermId } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { docsVisibleTo, loadRulesCtx } from '../approvals/approvals.sql.js';
import { checkDecomps, loadCheckContext, loadCheckEnv, runChecks, type CheckContext } from './dict-check.ctx.js';
import { parseChangesQuery, parseCheckRequest } from './dict-check.input.js';
import { inSnapshot } from './dict-usage.js';

/** 범위 거부 detail.systemCode(D-123 ⑤ · F-1297) — 질의에 넣은 시스템 코드 그대로(있는 · 없는 시스템 같은 모양) */
const scopeDetail = (system: string): { detail?: { systemCode: string } } => { const detail = scopeDeniedDetail(system); return detail ? { detail } : {}; };

const forbidden = (code: 'FORBIDDEN' | 'FORBIDDEN_STALE_PERMISSION', perm: PermId, roles: string, action: string) => {
  const e = apiError(code, { roles, action });
  return new AppError(HttpStatus.FORBIDDEN, e.code, e.message, undefined, { perm });
};

/** system 쿼리 형식(조각 dictionaryGetCheckContext — 시스템 코드) */
const SYSTEM_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** 약한 ETag — 응답 본문(JSON)의 SHA-256. 본문은 정해진 순서로 조립하므로(사전 id 순 · 문서 신청 순) 같은 문맥이면 같은 값 */
export function contextEtag(body: unknown): string {
  return `W/"${createHash('sha256').update(JSON.stringify(body)).digest('base64url')}"`;
}
/** If-None-Match가 지금 ETag와 같은지 — 쉼표 목록 · '*' · 약한 비교(W/ 접두는 무시) */
export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const bare = (v: string) => v.trim().replace(/^W\//, '');
  return header.split(',').some((v) => v.trim() === '*' || bare(v) === bare(etag));
}

/**
 * 사전 신청 미리 검사 · 변경 내역(T-P2-202b, D-036) — 계약 조각 dict-changes.openapi.json.
 * 둘 다 읽기만 — 감사 · 멱등 없음(같은 요청은 같은 답). 권한은 가드(@Can) + 여기 실행 직전 재검사.
 */
@Injectable()
export class DictCheckService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** POST /dictionary/check — 서버 사전 기준 막음 · 경고(@neodb/rules checkItem). 신청 권한은 지금 DB의 사용자로 다시 본다(가드 뒤 바뀌면 FORBIDDEN_STALE_PERMISSION) */
  async check(actor: Actor, body: unknown) {
    if (!canUser(baseCtx(), actor, 'dict.request')) throw forbidden('FORBIDDEN', 'dict.request', '모델러 · 업무 담당자 · DA', '사전 신청');
    const input = parseCheckRequest(body);
    const { ctx: rctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(rctx, me, 'dict.request')) throw forbidden('FORBIDDEN_STALE_PERMISSION', 'dict.request', '모델러 · 업무 담당자 · DA', '사전 신청');
    const env = await loadCheckEnv(this.db, me, rctx, input.items, input.docId);
    // 분해 결과(F-373)는 검사와 같은 최종 행 · 같은 묶음으로(TP3008-02 — dict-check.ctx finalItems)
    const decomps = checkDecomps(input.items, env);
    const results = runChecks(input.items, env).map((r, i) => ({ ...r, decomp: decomps[i] ?? null }));
    return { policyVer: env.ctx.policy!.ver, blocking: results.some((r) => hasBlocking(r.problems)), results };
  }

  /**
   * GET /dictionary/check-context — 화면이 입력 중 checkItem을 돌릴 검사 문맥(계약 조각 dict-check-context.openapi.json, T-P2-G6F14).
   * 권한 dict.request(가드 + 지금 DB의 사용자로 재검사). system = 형식 400 → 범위 밖 · 없는 시스템은 구별 없이 403 FORBIDDEN_SCOPE(존재를 드러내지 않는다 — 조회 범위 model.view).
   * 읽기만(문서 · 감사 없음). body null = If-None-Match가 같아 304.
   */
  async checkContext(actor: Actor, query: Record<string, unknown>, ifNoneMatch: string | undefined): Promise<{ etag: string; body: CheckContext | null }> {
    if (!canUser(baseCtx(), actor, 'dict.request')) throw forbidden('FORBIDDEN', 'dict.request', '모델러 · 업무 담당자 · DA', '사전 신청');
    const raw = query.system;
    let system: string | undefined;
    if (raw !== undefined && raw !== '') {
      if (typeof raw !== 'string' || !SYSTEM_RE.test(raw)) throw fail('VALIDATION_FORMAT', { label: '시스템 코드' }, { field: 'system' });
      system = raw;
    }
    const { ctx: rctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(rctx, me, 'dict.request')) throw forbidden('FORBIDDEN_STALE_PERMISSION', 'dict.request', '모델러 · 업무 담당자 · DA', '사전 신청');
    // 범위 판정이 먼저(범위 밖이면 있는지 보지 않는다) — 범위 안인데 없는 코드도 같은 403
    if (system && !canUser(rctx, me, 'model.view', { system })) throw fail('FORBIDDEN_SCOPE', { action: '사전 검사 문맥 조회' }, scopeDetail(system));
    const body = await loadCheckContext(this.db, me, rctx, system);
    if (system && body.sysName[system] === undefined) throw fail('FORBIDDEN_SCOPE', { action: '사전 검사 문맥 조회' }, scopeDetail(system));
    const etag = contextEtag(body);
    return { etag, body: etagMatches(ifNoneMatch, etag) ? null : body };
  }

  /** GET /dictionary/changes — 반영된 사전 변경(원천 appr.doc_items · documents — @neodb/db listDictChanges), 칸별 전후는 dictChangeFields */
  async listChanges(actor: Actor, query: Record<string, unknown>) {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw forbidden('FORBIDDEN', 'dict.view', '로그인한 사용자', '표준 사전 변경 내역 조회');
    const q = parseChangesQuery(query);
    const since = dictChangeSince(q.per, new Date());
    // 건수(total · base)와 쪽을 같은 스냅샷에서(F-361 · TP2201b-06) — 읽기 전용 REPEATABLE READ 하나. 사이에 반영된 변경이 건수에만 잡혀 쪽과 어긋나지 않게
    const r = await inSnapshot(this.db, (s) => listDictChanges(s, { words: q.words, act: q.act, since, offset: q.offset, limit: q.limit }));
    // docVisible(F-437 · T-P3-005) — 번호는 사전 변경 내역 공개 범위(번호만 허용), 링크는 그 결재 문서를 볼 수 있을 때만
    const seen = await docsVisibleTo(this.db, actor.id, r.items.map((x) => x.docId));
    const items: Array<Omit<DictChangeRow, 'kind'> & { kind: ApprItemKind; reqName: string | null; byName: string | null; docVisible: boolean }> = r.items.map((x) => ({
      at: x.at, item: x.item, itemId: x.itemId, kind: x.kind, act: x.act, origin: x.origin, ver: x.ver, fields: dictChangeFields(x.before, x.after),
      docId: x.docId, req: x.req, reqName: x.reqName, by: x.by, byName: x.byName, pub: x.pub, docVisible: !!x.docId && seen.get(x.docId) === true,
    }));
    return { items, total: r.total, base: r.base, since: since ? since.toISOString() : null };
  }
}
