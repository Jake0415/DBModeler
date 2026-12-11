// 끝난 엔터티 용어 신청 정리(T-P3-046 · F-943 — BH-model-016 서버 몫, 목업 app.js entReqSettle 1825줄): 편집할 수 있는 사람이 작업본을 열 때
// 연결한 엔터티 용어 신청이 반려 · 회수됐으면 신청 연결(reqDoc)을 지우고, 물리명이 그 신청의 물리명 그대로면 비운다.
//  · 사람이 그 뒤 고친 물리명(신청 물리명과 다름)은 그대로 — 연결만 지운다. 속성 · 승인된 신청은 건드리지 않는다(속성은 판정 T-ENDED가 ‘조합 가능’으로 보인다).
//  · 끝났는지는 판정(rules stdJudge linkState — D-057 §2)과 같다: 문서의 같은 이름 · entity-term 추가 항목이 모두 반려거나 문서가 반려 · 회수.
//  · 서버가 한 일이라 갱신의 사용자는 null(작성 상태를 바꾸지 않는다) · 감사 1행. 검토 중 · 확정 · 보관 · 고정 중이면 하지 않는다.
// 쓰기 흐름은 edit/run.ts와 같다: 쓰기 문을 닫고(batchBegin) 버전 행 → 문서 행을 잠근 한 트랜잭션에서 다시 판정 · 저장, 커밋 뒤에만 문서에 반영.
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { appendYdocUpdates, insertAudit, schema, seqConflict, type DbTx } from '@neodb/db';
import { entitiesMap, isLive, itemKeysOfTransaction, newIssuesSince, setEntityStd, structureBaseline } from '@neodb/model-doc';
import { rowsOf } from '../batch/kinds/shared.js';
import { hasPending, incomplete } from '../complete.js';
import type { Ctx, DocCtl } from '../doc-ctl.js';
import { lockVersion } from '../work.js';
import type { EditDeps } from './run.js';

export const SETTLE_AUDIT_ACT = '용어 신청 반려 정리';
const DEADLINE_MS = 13_000;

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

/** lock = 문서 행 FOR SHARE(승인 · 반려 · 실행 취소가 끼어들지 못하게) */
async function readDocs(q: Pick<DbTx, 'execute'>, ids: readonly string[], lock: boolean): Promise<SettleDoc[]> {
  const want = sql`${sql.param([...ids])}::text[]`;
  const ds = rowsOf<{ id: string; step: string }>(await q.execute(sql`select id, step from appr.documents where id = any(${want}) and type = 'dict' order by id ${lock ? sql`for share` : sql``}`));
  if (!ds.length) return [];
  const is = rowsOf<{ doc_id: string; name: string; abbr: string; status: string }>(await q.execute(sql`
    select doc_id, name, abbr, status from appr.doc_items where doc_id = any(${want}) and kind = 'entity-term' and op = 'add'`));
  return ds.map((d) => ({ ...d, items: is.filter((i) => i.doc_id === d.id).map((i) => ({ name: i.name, abbr: i.abbr, rejected: i.status === 'rejected' })) }));
}

const running = new WeakSet<DocCtl>();

/** 열린 작업본을 정리한다 — 바꾼 엔터티 수(0 = 할 것 없음 · 할 수 없는 상태). 실패는 로그만 — 다음에 열 때 다시 */
export async function settleEntityTerms(deps: EditDeps, ctl: DocCtl): Promise<number> {
  const ids = linkedDocs(ctl.document);
  if (!ids.length || ctl.state !== 'edit' || ctl.isFrozen || running.has(ctl)) return 0;
  running.add(ctl);
  try {
    if (!planSettle(ctl.document, await readDocs(deps.store.db, ids, false)).length) return 0;
    const conn = await deps.openDoc(ctl.name, { areaId: ctl.areaId, ver: ctl.ver, systemCode: ctl.systemCode, state: 'edit' } as Ctx);
    try {
      if (ctl.dead || deps.ctls.get(ctl.name) !== ctl) return 0;
      const now = deps.now ?? Date.now;
      const deadline = now() + Math.min(deps.cfg.batchTimeoutMs, DEADLINE_MS);
      const end = await ctl.batchBegin(deadline, deps.signal);
      try {
        return await write(deps, ctl, Math.max(1, Math.floor(deadline - now())));
      } finally {
        end();
      }
    } finally {
      void conn.disconnect().catch(() => undefined);
    }
  } catch (e) {
    deps.log(`[collab] 용어 신청 정리 실패 ${ctl.name} — ${(e as Error).message}`);
    return 0;
  } finally {
    running.delete(ctl);
  }
}

async function write(deps: EditDeps, ctl: DocCtl, ms: number): Promise<number> {
  const seq = ctl.lastSeq + 1;
  const copy = new Y.Doc();
  let built: { update: Uint8Array; n: number } | null = null;
  try {
    built = await deps.store.db.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local statement_timeout = ${ms}; set local lock_timeout = ${ms}`));
      const v = await lockVersion(tx, ctl.areaId, ctl.ver);
      if (!v || v.state !== 'edit' || v.frozen || v.area.archived || v.area.deleted || ctl.isFrozen) return null;
      Y.applyUpdate(copy, ctl.encodeState());
      const rows = planSettle(copy, await readDocs(tx, linkedDocs(copy), true));
      if (!rows.length) return null;
      const base = structureBaseline(copy), sv = Y.encodeStateVector(copy);
      const keys = new Set<string>();
      copy.on('afterTransaction', (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); });
      copy.transact(() => {
        for (const r of rows) {
          if (r.clear) entitiesMap(copy).get(r.id)!.set('phys', '');
          setEntityStd(copy, r.id, { reqDoc: null });
        }
      });
      const update = Y.encodeStateAsUpdate(copy, sv);
      if (incomplete(ctl.document, update) !== null || hasPending(copy)) throw new Error('갱신을 통째로 반영할 수 없음');
      const issues = newIssuesSince(base, copy);
      if (issues.length) throw new Error(`새 손상이 생김 — ${issues[0]!.code} ${issues[0]!.path}`);
      const { areaId, ver } = ctl;
      await appendYdocUpdates(tx, [{ areaId, ver, seq, userId: null, batchId: null, update: Buffer.from(update) }]);
      await tx.insert(schema.itemChanges).values([...keys].map((itemKey) => ({ areaId, ver, itemKey, seq, userId: null, batchId: null })));
      await insertAudit(tx, {
        act: SETTLE_AUDIT_ACT, kind: 'work', result: 'ok', actor: null, sysCode: v.area.systemCode, target: `${areaId}:${ver}`,
        why: '엔터티 용어 신청이 반려 · 회수되어 미승인 물리명 · 신청 연결을 지움(BH-model-016)',
        before: { entities: rows.map((r) => ({ id: r.id, name: r.name, phys: r.phys, reqDoc: r.reqDoc })) },
        after: { seq, entities: rows.map((r) => ({ id: r.id, name: r.name, phys: r.clear ? '' : r.phys, reqDoc: null })) },
      });
      return (built = { update, n: rows.length });
    });
  } catch (e) {
    if (seqConflict(e)) { ctl.ownerConflict(); throw e; }
    if (!built) throw e;
    // 본문이 끝난 뒤(COMMIT 중) 난 오류 — 저장 행으로 확인하고, 확인할 수 없으면 문서를 무효화한다
    const got = await deps.store.readUpdates(ctl.areaId, ctl.ver, seq, seq).catch(() => null);
    if (got?.length !== 1 || Buffer.compare(got[0]!.update, Buffer.from(built.update)) !== 0) {
      ctl.invalidate('용어 신청 정리 커밋 결과 불명');
      throw e;
    }
  } finally {
    copy.destroy();
  }
  if (!built) return 0;
  ctl.applyServer(built.update, seq);
  deps.log(`[collab] 용어 신청 정리 ${ctl.name} — 엔터티 ${built.n}개 · 순번 ${seq}`);
  return built.n;
}
