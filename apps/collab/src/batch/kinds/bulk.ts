// 종류 bulk — 표준 맞추기 적용(T-P2-503c · 지시서 T-P2-503 ‘공통 설계’ · 설계 §13.1 293 · 316줄 · 목업 model.html 2753 ~ 2800줄).
// api(503b)가 권한 · 미리보기 계산(rules alignChanges) · Idempotency-Key · 감사 문구를 정해 보내고, collab은 쓰기 문이 닫힌 최신 문서(작업용 사본) 위에서
// 항목마다 rules alignItemNow(안정 id로만 — 이름으로 찾지 않음)로 지금 값을 다시 읽어 alignStale(그 행의 비교 필드만)로 최종 판정한다:
//   없음 · 지움 · 참조 엔터티 · 지운 엔터티 아래 = gone, 비교 필드가 바뀜 = changed → 적용하지 않고 응답 review로(묶음은 나머지로 계속).
//   그 밖은 set 필드를 한 Y 트랜잭션에 쓴다. 공통 흐름의 항목 단위 watch(전부 거부)는 쓰지 않는다(빈 맵 — 다른 필드 · 다른 항목 저장은 재검토 아님, WR-16).
// 시점 = before_bulk(label = payload.label) · change_batches kind = bulk · request_key = req.requestKey · 감사 after += { applied, review }(멱등 재응답 근거) · 업무 상태 없음.
// 세대 확인: 트랜잭션 안에서 model.judge_gens_share()(0016 — 세대 행 FOR SHARE)로 읽은 dict · type · policy · 규칙 판(JUDGE_RULES_VER)이 payload basis와 다르면 stale(api ALIGN_BASIS_CHANGED).
import { sql } from 'drizzle-orm';
import type * as Y from 'yjs';
import { JUDGE_RULES_VER, alignWrites } from '@neodb/domain';
import {
  attrsOf, entitiesMap, isLive, isTermSig, setAttrStd, setEntityStd, toDdlExtra, toSnapshot,
  type AttrStdMarks, type TermSig, type BatchReviewItem, type BulkAlignItem, type BulkAlignPayload, type BulkAlignValue, type DocStdStatus, type EntitySnap, type EntityStdMarks,
  type RelationSnap,
} from '@neodb/model-doc';
import { alignItemNow, alignStale, type ModelCheckModel } from '@neodb/rules';
import { BatchError, type BatchKindHandler } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: { payload: unknown }): BulkAlignPayload => req.payload as BulkAlignPayload;

/** 스냅샷(지운 항목 없음) → rules 판정 입력 모델. 표준 칸(term · s · doc · cand · why · domain)은 model-doc toDdlExtra로 extra에 싣는다(api modelOfSnapshot과 같은 모양) */
export function modelOfSnapshot(snap: { entities: readonly EntitySnap[]; relations: readonly RelationSnap[] }): ModelCheckModel {
  const extra = toDdlExtra(snap);
  return {
    entities: snap.entities.map((e) => ({
      id: e.id, name: e.name, phys: e.phys, desc: e.desc, ref: e.ref ? { area: e.ref.area, id: e.ref.id } : null,
      attrs: e.attrs.map((a) => ({ id: a.id, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, desc: a.desc })),
    })),
    relations: snap.relations.map((r) => ({ id: r.id, from: r.from, to: r.to, kind: r.kind, onDelete: r.onDelete, fk: r.fk.map((f) => ({ child: f.child, parent: f.parent })) })),
    ...(Object.keys(extra).length ? { extra } : {}),
  };
}

const byId = (x: BatchReviewItem, y: BatchReviewItem): number => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- 필드 → model-doc 칸 값(형식이 틀리면 던짐 → 공통 흐름 422 rejected) ---------- */

const bad = (it: BulkAlignItem, k: string, v: unknown): never => { throw new Error(`${it.kind} ${it.itemId}: ${k} 값이 칸 형식과 다릅니다(${JSON.stringify(v)})`); };
const strOf = (it: BulkAlignItem, k: string, v: BulkAlignValue): string => (typeof v === 'string' && v !== '' ? v : bad(it, k, v));
const strOrNull = (it: BulkAlignItem, k: string, v: BulkAlignValue): string | null => (v === null || typeof v === 'string' ? (v === '' ? null : v) : bad(it, k, v));
const sizeOrNull = (it: BulkAlignItem, k: string, v: BulkAlignValue): number | null =>
  (v === null ? null : typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : bad(it, k, v));
const flagOrNull = (it: BulkAlignItem, k: string, v: BulkAlignValue): boolean | null => (v === null || v === true ? v : bad(it, k, v));
/**
 * 쓸 용어 연결(term)에 붙일 참조 서명(T-P6-302c · D-188 4항 보정 — API가 계산해 it.sig로 실음). 연결 해제(term null) = null(sig 지움).
 * 형식이 틀렸거나(isTermSig) 다른 용어의 서명 · 칸 없음이면 쓰지 않는다 = null — 지난 연결의 서명이 새 연결에 남지 않게(저장 서명 없음 → worker 추정 판정, D-112)
 */
const sigFor = (it: BulkAlignItem, term: string | null): TermSig | null => (term !== null && isTermSig(it.sig) && it.sig.term === term ? it.sig : null);

/**
 * 속성 한 항목 쓰기 — 필드 ↔ 칸: name · phys · t(→ type) · len · scale · domain(→ dom) = 속성 맵 칸, term · s · doc(→ reqDoc) · cand · why = setAttrStd
 * (why는 쓴 뒤 표준 상태가 na면 naReason, 아니면 exReason — rules alignItemNow가 읽는 자리와 같다).
 * TP2503c-04: 사유를 가진 상태(ex · na)로 바뀌며 사유 칸이 달라지는데 why가 없으면(rules alignChanges는 전후 문자열이 같으면 why를 뺀다)
 * 지금 사유(nowWhy — 옛 칸 값)를 새 칸에 쓴다(목업 model.html 2784 · 2785 — 상태와 사유를 함께 저장). 옛 칸은 그대로 둔다(목업도 지우지 않음).
 */
/**
 * 수정 1(TP6302c-02): 같은 용어를 다시 적용하면 term이 set에 없다 — 용어를 쓰는 처리(apply_term · relink)이고 받은 sig가 지금 연결 용어의 것이면 새 서명을 쓴다.
 * 형식 틀림 · 다른 용어 서명 · 칸 없음이면 쓰지도 지우지도 않는다(연결이 그대로라 저장 서명도 그대로 — keep 원칙).
 * 수정 2(TP6302c-RR1-01): 지금 연결 용어는 쓰는 그 순간 대상 맵(target)의 term에서 읽는다 — 같은 대상이 묶음에 두 번 들어 앞 항목이 용어를 바꿨으면
 * 바뀐 용어로 비교한다(묶음 시작 시점 값으로 비교하면 term=T-B에 sig.term=T-A가 남는다).
 */
const keepTermSig = (it: BulkAlignItem, target: Y.Map<unknown>): TermSig | null => {
  if ((it.action !== 'apply_term' && it.action !== 'relink') || it.sig === undefined) return null;
  const term = target.get('term');
  return sigFor(it, typeof term === 'string' && term ? term : null);
};

function writeAttr(doc: Y.Doc, it: BulkAlignItem, a: Y.Map<unknown>, nowS: unknown, nowWhy: unknown): void {
  const s = it.set;
  const base: Array<[string, unknown]> = [];
  if (has(s, 'name')) base.push(['name', strOf(it, 'name', s.name!)]);
  if (has(s, 'phys')) base.push(['phys', strOrNull(it, 'phys', s.phys!) ?? '']);
  if (has(s, 't')) base.push(['type', strOrNull(it, 't', s.t!)]);
  if (has(s, 'len')) base.push(['len', sizeOrNull(it, 'len', s.len!)]);
  if (has(s, 'scale')) base.push(['scale', sizeOrNull(it, 'scale', s.scale!)]);
  if (has(s, 'domain')) base.push(['dom', strOrNull(it, 'domain', s.domain!)]);
  const marks: AttrStdMarks = {};
  if (has(s, 'term')) {
    marks.term = strOrNull(it, 'term', s.term!);
    marks.sig = sigFor(it, marks.term);
  } else {
    const g = keepTermSig(it, a);
    if (g) marks.sig = g;
  }
  if (has(s, 's')) marks.s = strOrNull(it, 's', s.s!) as DocStdStatus | null;
  if (has(s, 'doc')) marks.reqDoc = strOrNull(it, 'doc', s.doc!);
  if (has(s, 'cand')) marks.cand = flagOrNull(it, 'cand', s.cand!);
  const nextS = has(s, 's') ? s.s : nowS;
  const slot = (st: unknown): 'naReason' | 'exReason' => (st === 'na' ? 'naReason' : 'exReason');
  if (has(s, 'why')) marks[slot(nextS)] = strOrNull(it, 'why', s.why!);
  else if (has(s, 's') && (nextS === 'ex' || nextS === 'na') && slot(nextS) !== slot(nowS) && typeof nowWhy === 'string' && nowWhy !== '') marks[slot(nextS)] = nowWhy;
  for (const [k, v] of base) if (a.get(k) !== v) a.set(k, v);
  if (Object.keys(marks).length) setAttrStd(doc, it.entityId, it.itemId, marks);
}

/** 엔터티 한 항목 쓰기 — name · phys = 엔터티 맵 칸, term · doc(→ reqDoc) · s('ex' ↔ ex: true · null = 지움) · why(→ exReason) = setEntityStd */
function writeEntity(doc: Y.Doc, it: BulkAlignItem, e: Y.Map<unknown>): void {
  const s = it.set;
  const base: Array<[string, unknown]> = [];
  if (has(s, 'name')) base.push(['name', strOf(it, 'name', s.name!)]);
  if (has(s, 'phys')) base.push(['phys', strOrNull(it, 'phys', s.phys!) ?? '']);
  const marks: EntityStdMarks = {};
  if (has(s, 'term')) {
    marks.term = strOrNull(it, 'term', s.term!);
    marks.sig = sigFor(it, marks.term);
  } else {
    const g = keepTermSig(it, e);
    if (g) marks.sig = g;
  }
  if (has(s, 'doc')) marks.reqDoc = strOrNull(it, 'doc', s.doc!);
  if (has(s, 's')) marks.ex = s.s === 'ex' ? true : s.s === null ? null : bad(it, 's', s.s);
  if (has(s, 'why')) marks.exReason = strOrNull(it, 'why', s.why!);
  for (const [k, v] of base) if (e.get(k) !== v) e.set(k, v);
  if (Object.keys(marks).length) setEntityStd(doc, it.itemId, marks);
}

/** 살아 있는 대상 맵 — 안정 id로만(속성은 보낸 엔터티 id 아래에서). 없으면 null */
function targetOf(doc: Y.Doc, it: BulkAlignItem): Y.Map<unknown> | null {
  if (it.kind === 'entity') {
    const e = entitiesMap(doc).get(it.itemId);
    return isLive(e) && !e.get('ref') ? e : null;
  }
  const e = entitiesMap(doc).get(it.entityId);
  if (!isLive(e) || e.get('ref')) return null;
  const a = attrsOf(doc, it.entityId)?.get(it.itemId);
  return isLive(a) ? a : null;
}

export const bulkKind: BatchKindHandler = {
  kind: 'bulk',
  checkpointKind: 'before_bulk',
  batchKind: 'bulk',
  recordRequestKey: true,

  /** 같은 requestKey의 첫 묶음(change_batches.request_key) + 그 묶음 감사 after의 { applied, review } */
  async replay(q, req) {
    const [cb] = rowsOf<{ id: string }>(await q.execute(sql`select id from model.change_batches where request_key = ${req.requestKey}`));
    if (!cb) return null;
    const reply = await replyOf(q, cb.id);
    if (!reply) return null;
    const [a] = rowsOf<{ applied: string | null; review: unknown }>(await q.execute(sql`select after->>'applied' as applied, after->'review' as review from audit.events
      where actor_id = ${req.actor.id} and after->>'changeBatchId' = ${cb.id} order by id limit 1`));
    const n = a?.applied === null || a?.applied === undefined ? NaN : Number(a.applied);
    const review = Array.isArray(a?.review) ? (a.review as BatchReviewItem[]).map((r) => ({ id: r.id, kind: r.kind, why: r.why })) : [];
    return { ...reply, ...(Number.isInteger(n) && n >= 0 ? { applied: n } : {}), review };
  },

  build(doc, req) {
    const p = payloadOf(req);
    const snap = toSnapshot(doc);
    const model = modelOfSnapshot(snap);
    // TP2503c-03: 속성은 보낸 엔터티 아래에서만 읽는다(비교 · 쓰기 대상 = (entityId, itemId)) — 엔터티 하나만 담은 모델이라 다른 엔터티의
    // 같은 속성 id와 섞이지 않고, 그 엔터티 안에서는 id가 고유하므로 표준 표시(toDdlExtra D-057 생략)도 그대로 읽힌다
    const byEntity = new Map<string, ReturnType<typeof modelOfSnapshot> | null>();
    const entityModel = (entityId: string) => {
      if (!byEntity.has(entityId)) {
        const e = snap.entities.find((x) => x.id === entityId);
        byEntity.set(entityId, e && !e.ref ? modelOfSnapshot({ entities: [e], relations: [] }) : null);
      }
      return byEntity.get(entityId)!;
    };
    const nowOf = (it: BulkAlignItem) => {
      if (it.kind === 'entity') return alignItemNow(model, 'entity', it.itemId);
      const m = entityModel(it.entityId);
      return m ? alignItemNow(m, 'attr', it.itemId) : null;
    };
    const skipped = new Map<string, BatchReviewItem>();
    const todo: Array<{ it: BulkAlignItem; target: Y.Map<unknown>; nowS: unknown; nowWhy: unknown }> = [];
    for (const it of p.items) {
      // 그 처리가 쓰지 않는 필드는 받지 않는다(rules alignChanges는 alignWrites 안에서만 set을 만든다)
      const writes = new Set<string>(alignWrites(it.kind, it.action));
      for (const k of Object.keys(it.set)) if (!writes.has(k)) throw new Error(`${it.kind} ${it.itemId}: ${it.action}가 쓰지 않는 필드입니다 — ${k}`);
      const now = nowOf(it);
      const target = now ? targetOf(doc, it) : null;
      const verdict = target ? alignStale({ kind: it.kind, action: it.action, was: it.was }, now) : 'gone';
      if (verdict !== 'ok') {
        if (!skipped.has(it.itemId)) skipped.set(it.itemId, { id: it.itemId, kind: it.kind, why: verdict });
        continue;
      }
      todo.push({ it, target: target!, nowS: now!.s ?? null, nowWhy: now!.why ?? null });
    }
    // F-052 — 묶음 단위: 재검토로 남은 속성에 기대는 항목(자식 FK)은 함께 남긴다. 더 남길 것이 없을 때까지(항목 순서와 무관)
    const keyOf = (x: { entityId: string; itemId: string }) => JSON.stringify([x.entityId, x.itemId]);
    const kept = new Set(todo.map((t) => t.it));
    const left = new Set(p.items.filter((it) => it.kind === 'attr' && !kept.has(it)).map(keyOf));
    const users = new Map<string, BulkAlignItem[]>();
    for (const { it } of todo) {
      for (const n of it.needs ?? []) {
        const l = users.get(keyOf(n));
        if (l) l.push(it); else users.set(keyOf(n), [it]);
      }
    }
    for (const k of left) { // Set은 도는 동안 더한 것도 돈다
      for (const it of users.get(k) ?? []) {
        if (!kept.delete(it)) continue;
        left.add(keyOf(it));
        if (!skipped.has(it.itemId)) skipped.set(it.itemId, { id: it.itemId, kind: it.kind, why: 'changed' });
      }
    }
    if (kept.size < todo.length) todo.splice(0, todo.length, ...todo.filter((t) => kept.has(t.it)));
    if (todo.length) {
      doc.transact(() => {
        for (const t of todo) {
          if (t.it.kind === 'entity') writeEntity(doc, t.it, t.target);
          else writeAttr(doc, t.it, t.target, t.nowS, t.nowWhy);
        }
      });
    }
    const review = [...skipped.values()].sort(byId);
    return {
      createdIds: [], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: p.label,
      skipped: review, applied: todo.length, auditAfter: { applied: todo.length, review },
    };
  },

  async check(tx, req) {
    const b = payloadOf(req).basis;
    if (b.rulesVer !== JUDGE_RULES_VER) throw new BatchError('stale', {}, `판정 규칙 판이 바뀌었습니다(${b.rulesVer} → ${JUDGE_RULES_VER}) — 다시 미리보기`);
    // TP2503c-01 · D-062: 세대 행을 FOR SHARE로 읽는다(0016 정의자 함수 — 앱 계정은 SELECT만) — judge_bump(FOR UPDATE)와 같은 잠금 규약이라
    // 진행 중인 세대 올리기는 커밋을 기다린 뒤 새 세대를 보고, 이 묶음이 커밋할 때까지 세대 올리기는 기다린다(확인 ~ 커밋 사이에 끼어들지 못함)
    const gens = new Map(rowsOf<{ kind: string; gen: string | number }>(await tx.execute(sql`select kind, gen from model.judge_gens_share()`)).map((r) => [r.kind, Number(r.gen)]));
    const changed = ([['dict', b.dictGen], ['type', b.typeGen], ['policy', b.policyGen]] as const).filter(([k, g]) => gens.get(k) !== g).map(([k]) => k);
    if (changed.length) throw new BatchError('stale', {}, `판정 기준 세대가 바뀌었습니다(${changed.join(' · ')}) — 다시 미리보기`);
  },

  async businessTx() { /* 업무 상태 없음 — before_bulk 시점에서 되돌릴 수 있다(406kc checkpoint_restore) */ },
};
