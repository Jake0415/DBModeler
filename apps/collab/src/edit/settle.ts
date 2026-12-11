// 끝난 엔터티 용어 신청 정리(T-P3-046 · F-943 — BH-model-016 서버 몫, 목업 app.js entReqSettle 1825줄): 편집할 수 있는 사람이 작업본을 열 때
// 연결한 엔터티 용어 신청이 반려 · 회수됐으면 신청 연결(reqDoc)을 지우고, 물리명이 그 신청의 물리명 그대로면 비운다.
//  · 연 사람이 볼 수 있는 결재 문서만(canUserSeeDoc — api approvals.sql.ts toApprovalDoc과 같은 판정). 볼 수 없으면 아무것도 하지 않는다 — 결과를 드러내지 않는다.
//  · 사람이 그 뒤 고친 물리명(신청 물리명과 다름)은 그대로 — 연결만 지운다. 속성 · 승인된 신청은 건드리지 않는다(속성은 판정 T-ENDED가 ‘조합 가능’으로 보인다).
//  · 끝났는지는 판정(rules stdJudge linkState — D-057 §2)과 같다: 문서의 같은 이름 · entity-term 추가 항목이 모두 반려거나 문서가 반려 · 회수.
//  · 쓰기는 edit/run.ts 흐름(쓰기 차례 · 실행자 · model.edit · 버전 상태 재검사) + 세션 행 확인. 서버가 한 일이라 갱신의 사용자는 null이고, 감사에는
//    자동 처리(auto)와 정리를 시작한 접속 계정을 함께 남긴다.
import { sql } from 'drizzle-orm';
import type * as Y from 'yjs';
import { insertAudit, type DbTx } from '@neodb/db';
import { isApprPartAct, type ApprovalDoc } from '@neodb/domain';
import { entitiesMap, isLive, setEntityStd } from '@neodb/model-doc';
import { apprLiveHist, canUserSeeDoc } from '@neodb/rules';
import { todayStr } from '../auth/session.js';
import { rowsOf } from '../batch/kinds/shared.js';
import type { Conn, DocCtl } from '../doc-ctl.js';
import { histEntry, loadRulesWorld, type HistRow } from '../freeze/review-access.js';
import { EditError, runEdit, type EditDeps } from './run.js';

export const SETTLE_AUDIT_ACT = '용어 신청 반려 정리';

/** 연결 신청 문서 한 건 — items = 엔터티 용어 추가 항목 */
export interface SettleDoc { id: string; step: string; items: ReadonlyArray<{ name: string; abbr: string; rejected: boolean }> }
/** 정리할 엔터티 — clear = 물리명도 비움 */
export interface SettleRow { id: string; name: string; phys: string; reqDoc: string; clear: boolean }

/** 살아 있는 엔터티가 연결한 신청 문서 id */
export function linkedDocs(doc: Y.Doc): string[] {
  const out = new Set<string>();
  entitiesMap(doc).forEach((e) => {
    const d = e.get('reqDoc');
    if (isLive(e) && !e.get('ref') && typeof d === 'string' && d) out.add(d);
  });
  return [...out];
}

/** 정리할 엔터티(순수) — 끝나지 않은 · 없는 문서, 같은 이름 항목이 없는 문서(이름을 바꾼 엔터티)는 뺀다 */
export function planSettle(doc: Y.Doc, docs: readonly SettleDoc[]): SettleRow[] {
  const by = new Map(docs.map((d) => [d.id, d]));
  const out: SettleRow[] = [];
  entitiesMap(doc).forEach((e, id) => {
    if (!isLive(e) || e.get('ref')) return;
    const reqDoc = String(e.get('reqDoc') ?? ''), name = String(e.get('name') ?? ''), phys = String(e.get('phys') ?? '');
    const d = by.get(reqDoc);
    const hit = d?.items.filter((x) => x.name === name) ?? [];
    if (!d || !hit.length || !(hit.every((x) => x.rejected) || d.step === 'rejected' || d.step === 'withdrawn')) return;
    out.push({ id, name, phys, reqDoc, clear: phys !== '' && hit.some((x) => x.abbr === phys) });
  });
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

type Q = Pick<DbTx, 'execute'>;
type DocRow = { id: string; type: 'dict'; step: string; line: string[]; system_code: string | null; req: string; cc: string[]; area: string | null };

/** 이 사람이 볼 수 있는 문서 가운데 정리할 엔터티. lock = 문서 행 FOR SHARE(승인 · 반려 · 실행 취소가 커밋 전에 끼어들지 못하게) */
async function visibleRows(q: Q, doc: Y.Doc, userId: string, lock: boolean): Promise<SettleRow[]> {
  const ids = linkedDocs(doc);
  if (!ids.length) return [];
  const want = sql`${sql.param(ids)}::text[]`;
  const ds = rowsOf<DocRow>(await q.execute(sql`
    select id, type, step, line, system_code, req, cc, area from appr.documents where id = any(${want}) and type = 'dict' order by id ${lock ? sql`for share` : sql``}`));
  if (!ds.length) return [];
  const is = rowsOf<{ doc_id: string; name: string; abbr: string; status: string }>(await q.execute(sql`
    select doc_id, name, abbr, status from appr.doc_items where doc_id = any(${want}) and kind = 'entity-term' and op = 'add'`));
  const rows = planSettle(doc, ds.map((d) => ({ id: d.id, step: d.step, items: is.filter((i) => i.doc_id === d.id).map((i) => ({ name: i.name, abbr: i.abbr, rejected: i.status === 'rejected' })) })));
  if (!rows.length) return [];
  const hist = rowsOf<HistRow & { id: string; doc_id: string; op_id: string | null; items: string[] }>(await q.execute(sql`
    select id, doc_id, step, act, who, for_id, self, op_id, items from appr.doc_history where doc_id = any(${want}) order by at, id`));
  const { ctx, users } = await loadRulesWorld(async (text) => rowsOf<Record<string, unknown>>(await q.execute(sql.raw(text))), todayStr());
  const seen = new Set(ds.filter((d) => canUserSeeDoc(ctx, users.get(userId), {
    id: d.id, type: d.type, step: d.step, req: d.req, cc: [...d.cc], line: [...d.line], ...(d.area ? { area: d.area } : {}), ...(d.system_code ? { sysAt: { code: d.system_code } } : {}),
    hist: apprLiveHist(hist.filter((h) => h.doc_id === d.id).map((h) => ({ ...h, id: Number(h.id), whoId: h.who, opId: h.op_id }))).filter((h) => isApprPartAct(h.act)).map(histEntry),
  } as ApprovalDoc)).map((d) => d.id));
  return rows.filter((r) => seen.has(r.reqDoc));
}

const running = new WeakMap<DocCtl, Set<string>>();

/** 연 사람(c) 자격으로 열린 작업본을 정리한다 — 바꾼 엔터티 수(0 = 할 것 없음 · 할 수 없는 상태). 실패는 로그만 — 다음에 열 때 다시 */
export async function settleEntityTerms(deps: EditDeps, ctl: DocCtl, c: Conn): Promise<number> {
  const { userId, sessionId, rev, actor } = c.context;
  const busy = running.get(ctl) ?? new Set<string>();
  running.set(ctl, busy);
  if (busy.has(userId) || !linkedDocs(ctl.document).length) return 0;
  busy.add(userId);
  // 쓰는 길과 같은 메모리 판정 — 문서가 내려갔거나 · 조회 전용 · 고정 · 서버가 닫은 연결
  const live = () => !ctl.dead && ctl.closedReason(c) === null && ctl.blockReason(c.context, todayStr()) === null;
  // 세션 행 — 로그아웃(행 삭제)은 rev를 바꾸지 않으므로 FOR SHARE로 잡아 커밋까지 지워지지 않게. 만료는 트랜잭션 시작(now())이 아니라 실제 시각으로 본다(잠금을 기다린 동안의 만료)
  const sessionOk = async (tx: Q): Promise<boolean> =>
    rowsOf(await tx.execute(sql`select 1 from iam.sessions where id = ${sessionId} and user_id = ${userId} and rev = ${rev} and expires_at > clock_timestamp() for share`)).length > 0;
  try {
    if (!live() || !(await visibleRows(deps.store.db, ctl.document, userId, false)).length) return 0;
    const { areaId, ver } = ctl;
    const n = await runEdit<number>(deps, { areaId, ver, actor: { id: userId, name: actor.name, sessRev: rev }, origin: { ip: null, ua: null, requestId: null } }, {
      auto: true,
      refuse: () => 0,
      guard: async (tx) => ((await sessionOk(tx)) ? null : 'revoked'),
      async plan(tx, doc, lastSeq) {
        const rows = await visibleRows(tx, doc, userId, true);
        if (!rows.length) return { reply: 0 };
        doc.transact(() => {
          for (const r of rows) {
            if (r.clear) entitiesMap(doc).get(r.id)!.set('phys', '');
            setEntityStd(doc, r.id, { reqDoc: null });
          }
        });
        return { write: {
          batchId: null,
          keys: [],
          // 저장 직전 — 위에서 DB를 기다리는 사이 세션 만료 · 연결 · 권한 · 고정 · 쓰기 차례가 바뀌지 않았는지
          async before(t) {
            if (!(await sessionOk(t)) || !live() || ctl.writeGate === null || ctl.lastSeq !== lastSeq) throw new EditError(503, '저장 직전 자격 또는 쓰기 차례가 바뀜');
          },
          async after(t, systemCode) {
            await insertAudit(t, {
              act: SETTLE_AUDIT_ACT, kind: 'work', result: 'ok', actor: { id: userId, name: actor.name }, sysCode: systemCode, target: `${areaId}:${ver}`,
              why: '자동 처리 — 작업본을 열 때 반려 · 회수된 엔터티 용어 신청의 미승인 물리명 · 신청 연결을 지움(BH-model-016)',
              before: { entities: rows.map((r) => ({ id: r.id, name: r.name, phys: r.phys, reqDoc: r.reqDoc })) },
              after: { auto: true, startedBy: { id: userId, name: actor.name }, seq: lastSeq + 1, entities: rows.map((r) => ({ id: r.id, name: r.name, phys: r.clear ? '' : r.phys, reqDoc: null })) },
            });
          },
          reply: () => rows.length,
        } };
      },
    });
    if (n) deps.log(`[collab] 용어 신청 정리 ${ctl.name} — 엔터티 ${n}개`);
    return n;
  } catch (e) {
    deps.log(`[collab] 용어 신청 정리 실패 ${ctl.name} — ${(e as Error).message}`);
    return 0;
  } finally {
    busy.delete(userId);
  }
}
