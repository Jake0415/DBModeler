import { sql } from 'drizzle-orm';
import { affectedItems, markJudgeHead, type DbTx } from '@neodb/db';
import { judgeNameKey, type ApprItemKind } from '@neodb/domain';
import { JUDGE_WAKE_CHANNEL } from '../std-align/std-align-calc.js';

/**
 * 사전 문서가 끝날 때(회수 · 반려 · 항목 반려 · 최종 승인) 그 항목 이름을 참조하는 영역의 판정 투영 머리를 **같은 트랜잭션에서** stale로(T-P2-G6F16 · F-704).
 *
 * 왜 여기서: 사전 신청 전이는 판정(T-WAIT · W-PEND · T-ENDED — 열린 신청 · 연결 신청 문서)을 바꾸지만 세대 트리거는 appr 표를 보지 않는다. 지금까지는 worker가
 * outbox appr.notify를 받은 뒤에야 머리를 stale로 바꿨다(apps/worker judge/notify.ts markApprAffected) — 전이 커밋부터 그 전달까지 머리가 fresh로 남아
 * 화면(표준 맞추기 · 확정 신청)은 옛 판정을 ‘최신’으로 읽고, 원본에서 다시 계산하는 확정 신청은 422로 막았다. 전이와 함께 stale로 바꾸면 그 틈이 없다
 * (목록은 ‘판정 갱신 중’). 다시 짓기는 그대로 worker 몫 — 커밋 때 전달되는 NOTIFY로 훑기를 깨우고, outbox 처리기도 그대로 남는다(멱등 — 이미 stale이면 그대로).
 *
 * worker markApprAffected와 같은 규칙 · 같은 잠금 순서: 배타 권고 잠금('judge.dict' — 진행 중인 짓기 쓰기가 모두 커밋된 뒤 커밋된 역참조로 머리를 고른다,
 * apps/worker judge/lock.ts) → 버전 FOR SHARE → 머리 FOR UPDATE. 이 잠금을 놓은 뒤(= 전이 커밋 뒤) 쓰기를 시작하는 짓기는 워터마크 재조회로 전이를 보고 스스로 stale로 남긴다.
 * 표시는 머리 기준 그대로(markJudgeHead stale — 기준을 올리지 않아 같은 기준 full 재구축이 건너뛰어지지 않는다).
 */
const REF_KIND: Partial<Record<ApprItemKind, string>> = { word: 'word', term: 'term', 'entity-term': 'entity_term' };
/** apps/worker judge/lock.ts JUDGE_DICT_LOCK과 같은 문자열(두 앱이 같은 권고 잠금을 잡는다 — 시험으로 고정) */
export const JUDGE_DICT_LOCK = 'judge.dict';

export interface StaleItem { kind: ApprItemKind; name: string; after: Record<string, unknown> | null }
export interface StaleResult { refs: number; heads: number; marked: number; pending: number }

/** 문서 항목 → 역참조 키(단어 · 용어 · 엔터티 용어의 항목 이름 + 신청 값 after.name) */
export function staleRefs(items: readonly StaleItem[]): Array<{ refKind: string; refKey: string }> {
  const refs = new Map<string, { refKind: string; refKey: string }>();
  for (const it of items) {
    const refKind = REF_KIND[it.kind];
    if (!refKind) continue;
    for (const n of [it.name, it.after?.name]) {
      if (typeof n !== 'string' || !n.trim()) continue;
      const r = { refKind, refKey: judgeNameKey(n) };
      refs.set(`${r.refKind}\u0000${r.refKey}`, r);
    }
  }
  return [...refs.values()];
}

export async function markDictDocHeadsStale(tx: DbTx, items: readonly StaleItem[]): Promise<StaleResult> {
  const refs = staleRefs(items);
  if (!refs.length) return { refs: 0, heads: 0, marked: 0, pending: 0 };
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JUDGE_DICT_LOCK}, 0))`);
  const heads = new Map<string, { areaId: string; ver: number }>();
  for (const x of await affectedItems(tx, refs)) heads.set(`${x.areaId}:${x.ver}`, { areaId: x.areaId, ver: x.ver });
  const order = [...heads.values()].sort((x, y) => (x.areaId < y.areaId ? -1 : x.areaId > y.areaId ? 1 : x.ver - y.ver));
  let marked = 0, pending = 0;
  for (const { areaId, ver } of order) {
    const v = await tx.execute(sql`select 1 as ok from model.model_versions where area_id = ${areaId} and ver = ${ver} for share`);
    if (!(v as unknown as { rows: unknown[] }).rows.length) continue;
    const r = await tx.execute(sql`select src_kind, src_seq, snap_hash, dict_gen, type_gen, policy_gen, rules_ver, state from model.judge_heads where area_id = ${areaId} and ver = ${ver} for update`);
    const h = (r as unknown as { rows: Array<{ src_kind: 'work' | 'snap'; src_seq: string | null; snap_hash: string | null; dict_gen: string; type_gen: string; policy_gen: string; rules_ver: number; state: string }> }).rows[0];
    if (!h) continue;
    if (h.state !== 'fresh') {
      pending += 1;
      continue;
    }
    const basis = {
      srcKind: h.src_kind, srcSeq: h.src_seq === null ? null : Number(h.src_seq), snapHash: h.snap_hash,
      gens: { dict: Number(h.dict_gen), type: Number(h.type_gen), policy: Number(h.policy_gen) }, rulesVer: Number(h.rules_ver),
    };
    if (await markJudgeHead(tx, areaId, ver, { basis, state: 'stale' })) marked += 1;
  }
  // 다시 지을 머리가 있으면 훑기를 깨운다(커밋 때 전달 — 롤백되면 전달되지 않는다)
  if (marked || pending) await tx.execute(sql`select pg_notify(${JUDGE_WAKE_CHANNEL}, ${'*'})`);
  return { refs: refs.length, heads: heads.size, marked, pending };
}
