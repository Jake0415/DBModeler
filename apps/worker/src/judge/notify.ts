// 사전 신청 전이 → 영향 머리 stale(T-P2-502 수정 1 — TP2502-01, 마이그레이션 없이).
// 사전 신청의 등록 · 승인 · 반려 · 항목 반려 · 회수는 판정(T-WAIT · W-PEND · T-ENDED 등 — 열린 신청 · 연결 신청 문서)을 바꾸지만 0013 세대 트리거는
// appr.documents · doc_items를 보지 않아 세대가 오르지 않는다. 그래서 apps/api가 같은 트랜잭션에 쓰는 outbox appr.notify(payload docId · act)를 받아:
//  ① 문서가 사전(dict) 문서인지 본다(모델 문서 전이는 버전 상태 · 스냅샷이 바뀌어 훑기의 원본 비교가 잡는다).
//  ② 그 문서 항목 이름(단어 · 용어 · 엔터티 용어 — 항목 칸 이름 + 신청 값 after.name)을 이름 키(judgeNameKey)로 바꿔 역참조(judge-store affectedItems —
//     judge_refs 키 + 단어는 이름 부분 일치)로 영향 항목 · 머리를 찾는다.
//  ③ fresh인 머리를 markJudgeHead(stale)로 표시한다 — 기준은 그 머리를 읽은 때의 머리 기준 그대로(신선도 규칙: 머리가 그사이 바뀌었으면 고치지 않음).
//  ④ judge.scan을 깨운다 — stale 머리는 decideTarget이 full로 다시 짓는다(같은 기준 다시 짓기 = T-P2-502a).
// 멱등(F-338): 같은 행이 다시 와도 결과는 ‘영향 머리 stale + 훑기 한 번’ — 이미 stale이면 그대로.
import { judgeNameKey } from '@neodb/domain';
import { affectedItems, markJudgeHead, type Db } from '@neodb/db';
import { sql } from 'drizzle-orm';
import type { JobSender } from '../jobs/registry.js';
import type { OutboxHandler } from '../jobs/outbox.js';
import type { Logger } from '../log.js';
import { readHead } from './build.js';
import { sendJudgeScan } from './wake.js';

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const REF_KIND = { word: 'word', term: 'term', 'entity-term': 'entity_term' } as const;

/** marked = 이번에 stale로 표시한 머리 · pending = 이미 stale · failed · building인 영향 머리(다시 지어질 차례 — 훑기만 깨운다, TP2502-R1-03) */
export interface ApprMarkResult { type: string | null; refs: number; heads: number; marked: number; pending: number }

/** 사전 문서 하나의 전이 → 영향 머리 stale 표시. 문서가 없거나 사전 문서가 아니면 아무것도 하지 않는다 */
export async function markApprAffected(db: Db, docId: string): Promise<ApprMarkResult> {
  const [d] = rowsOf<{ type: string }>(await db.execute(sql`select type from appr.documents where id = ${docId}`));
  if (!d || d.type !== 'dict') return { type: d?.type ?? null, refs: 0, heads: 0, marked: 0, pending: 0 };
  const items = rowsOf<{ kind: keyof typeof REF_KIND; name: string; after_name: string | null }>(await db.execute(sql`
    select kind, name, after->>'name' as after_name from appr.doc_items where doc_id = ${docId} and kind in ('word', 'term', 'entity-term')`));
  const refs = new Map<string, { refKind: string; refKey: string }>();
  for (const it of items) {
    for (const n of [it.name, it.after_name]) {
      if (typeof n !== 'string' || !n.trim()) continue;
      const r = { refKind: REF_KIND[it.kind], refKey: judgeNameKey(n) };
      refs.set(`${r.refKind}\u0000${r.refKey}`, r);
    }
  }
  if (!refs.size) return { type: 'dict', refs: 0, heads: 0, marked: 0, pending: 0 };
  const heads = new Map<string, { areaId: string; ver: number }>();
  for (const x of await affectedItems(db, [...refs.values()])) heads.set(`${x.areaId}:${x.ver}`, { areaId: x.areaId, ver: x.ver });
  let marked = 0, pending = 0;
  for (const { areaId, ver } of heads.values()) {
    // 머리 행을 FOR UPDATE로 잡고 본다 — 진행 중인 짓기가 쓰기 트랜잭션에서 머리를 쥐고 있으면 그 커밋을 기다린 뒤 결과(fresh면 stale로)를 판단한다.
    // 짓기는 워터마크를 머리를 잡은 뒤 다시 읽으므로, 그보다 먼저 커밋된 전이는 짓기가 · 뒤에 커밋된 전이는 여기서 잡는다(TP2502-R1-01).
    const r = await db.transaction(async (tx) => {
      const [locked] = rowsOf<{ state: string }>(await tx.execute(sql`select state from model.judge_heads where area_id = ${areaId} and ver = ${ver} for update`));
      if (!locked) return 'none' as const;
      const h = await readHead(tx, areaId, ver);
      if (!h || h.state !== 'fresh') return 'pending' as const;
      const basis = { srcKind: h.srcKind, srcSeq: h.srcSeq, snapHash: h.snapHash, gens: { dict: h.dictGen, type: h.typeGen, policy: h.policyGen }, rulesVer: h.rulesVer };
      return (await markJudgeHead(tx, areaId, ver, { basis, state: 'stale' })) ? ('marked' as const) : ('none' as const);
    });
    if (r === 'marked') marked += 1;
    else if (r === 'pending') pending += 1;
  }
  return { type: 'dict', refs: refs.size, heads: heads.size, marked, pending };
}

/** outbox appr.notify 처리기 — 사전 문서 전이면 영향 머리 stale 뒤 훑기를 깨운다(영향 머리가 없으면 깨우지 않음) */
export function createJudgeApprHandler(o: { getDb: () => Db; getSender: () => JobSender; log?: Logger }): OutboxHandler {
  return async (e) => {
    const docId = typeof e.payload.docId === 'string' ? e.payload.docId : null;
    if (!docId) return;
    const r = await markApprAffected(o.getDb(), docId);
    // 이미 stale · failed · building인 영향 머리도 훑기를 다시 깨운다 — 앞선 깨우기가 실패했어도 outbox 재시도가 깨운다(TP2502-R1-03)
    if (r.marked || r.pending) {
      o.log?.info('판정 투영 — 사전 신청 전이로 머리 stale', { docId, act: e.payload.act, heads: r.heads, marked: r.marked, pending: r.pending });
      await sendJudgeScan(o.getSender());
    }
  };
}
