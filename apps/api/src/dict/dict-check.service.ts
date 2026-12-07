import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { apiError, type Actor, type DictChangeRow } from '@neodb/domain';
import { listDictChanges } from '@neodb/db';
import { canUser, dictChangeFields, dictChangeSince, hasBlocking, type PermId } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { AppError } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { loadCheckEnv, runChecks } from './dict-check.ctx.js';
import { parseChangesQuery, parseCheckRequest } from './dict-check.input.js';

const forbidden = (code: 'FORBIDDEN' | 'FORBIDDEN_STALE_PERMISSION', perm: PermId, roles: string, action: string) => {
  const e = apiError(code, { roles, action });
  return new AppError(HttpStatus.FORBIDDEN, e.code, e.message, undefined, { perm });
};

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
    const results = runChecks(input.items, env);
    return { policyVer: env.ctx.policy!.ver, blocking: results.some((r) => hasBlocking(r.problems)), results };
  }

  /** GET /dictionary/changes — 반영된 사전 변경(원천 appr.doc_items · documents — @neodb/db listDictChanges), 칸별 전후는 dictChangeFields */
  async listChanges(actor: Actor, query: Record<string, unknown>) {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw forbidden('FORBIDDEN', 'dict.view', '로그인한 사용자', '표준 사전 변경 내역 조회');
    const q = parseChangesQuery(query);
    const since = dictChangeSince(q.per, new Date());
    const r = await listDictChanges(this.db, { words: q.words, act: q.act, since, offset: q.offset, limit: q.limit });
    const items: Array<DictChangeRow & { reqName: string | null; byName: string | null }> = r.items.map((x) => ({
      at: x.at, item: x.item, itemId: x.itemId, kind: x.kind, act: x.act, origin: x.origin, ver: x.ver, fields: dictChangeFields(x.before, x.after),
      docId: x.docId, req: x.req, reqName: x.reqName, by: x.by, byName: x.byName, pub: x.pub,
    }));
    return { items, total: r.total, base: r.base, since: since ? since.toISOString() : null };
  }
}
