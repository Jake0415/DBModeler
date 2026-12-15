// 알림 만들기(T-P3-702, 설계 §13.5) — outbox 토픽 → 받는 사람(@neodb/rules 초안) → 열람 · 설정으로 거름(finishNotices) → 행 쓰기(@neodb/db writeNotifications).
// 멱등(F-338): (받는 사람, 업무 키 + 종류) 고유 색인이 막는다 — 다시 전달 · 겹친 처리에서도 한 번. 처리기 하나 = 트랜잭션 하나(행 + 신호가 함께 커밋).
// 본문 모양이 틀리면 던진다 → 재시도 뒤 실패 목록.
import { writeNotifications, type Db, type DbTx } from '@neodb/db';
import { candReviewBlindText, candReviewText, parseNotifyPayload, type ApprovalDoc, type NotifyPayloads, type NotifyTopic } from '@neodb/domain';
import { apprNotices, canSeeNotifyTarget, canUser, canUserSeeDoc, finishNotices, jobNotices, libChangedNotices, restoreAllNotices, workDoneNotices, type NotifyDraft, type NotifyTarget, type RulesCtx } from '@neodb/rules';
import type { OutboxEvent, OutboxHandler } from '../jobs/outbox.js';
import { apprEventOf } from './appr-event.js';
import { loadApprDoc, loadArea, loadAreaModelers, loadCandReview, loadConfirmedEntityNames, loadNotifyCtx, loadPrefs, type CandReviewArea } from './context.js';
import { signalChanged } from './signal.js';

/** 같은 토픽의 처리기를 모두 부른다 — 하나가 실패해도 나머지를 부르고 첫 오류를 던진다(모두 멱등이라 재시도 때 다시 불려도 된다) */
export const chainHandlers = (...hs: readonly OutboxHandler[]): OutboxHandler => async (e, ctx) => {
  const errs: unknown[] = [];
  for (const h of hs) { try { await h(e, ctx); } catch (err) { errs.push(err); } }
  if (errs.length) throw errs[0];
};

async function store(tx: DbTx, ctx: RulesCtx, drafts: readonly NotifyDraft[], bizKey: string): Promise<void> {
  const prefs = await loadPrefs(tx, [...new Set(drafts.flatMap((d) => d.to))]);
  await writeNotifications(tx, finishNotices(ctx, drafts, bizKey, prefs));
}

const nameOf = (ctx: RulesCtx, id: string) => ctx.users.find((u) => u.id === id)?.name ?? id;

/**
 * 후보 승인 뒤 반영 — 재검토 가능(MD-43 · 30-metadata-design.md 158줄, 알림 종류 rev · 문구 @neodb/domain candReviewText).
 * 그 영역을 편집할 수 있는 사람(PERMS model.edit — 그 시스템 담당 모델러 · 업무 담당) 가운데 영역을 볼 수 있는 사람. 중지 · 기한 만료 · 다른 시스템은
 * canUser · canSeeNotifyTarget이 뺀다. 결재자 · 신청자라도 편집할 수 있으면 받는다(표준 맞추기를 다시 돌릴 사람).
 * 그 결재 문서를 열람할 수 없는 사람(canUserSeeDoc — 결재 화면과 같은 판정)에게는 문서 번호 · 결재 상태 없는 문구(candReviewBlindText)로 보낸다(설계 §13.2 · TP4G6S9-01).
 * 사용 중지 영역은 loadCandReview가 뺀다(TP4G6S9-02).
 */
export function candReviewNotices(ctx: RulesCtx, doc: ApprovalDoc, a: CandReviewArea): NotifyDraft[] {
  if (!a.names.length) return [];
  const target: NotifyTarget = { t: 'area', areaId: a.areaId, live: a.live };
  const to = ctx.users.filter((u) => canUser(ctx, u, 'model.edit', { system: a.live.systemCode }) && canSeeNotifyTarget(ctx, u, target));
  const seen = to.filter((u) => canUserSeeDoc(ctx, u, doc)).map((u) => u.id).sort();
  const blind = to.filter((u) => !canUserSeeDoc(ctx, u, doc)).map((u) => u.id).sort();
  const o = { areaId: a.areaId, areaName: a.areaName, names: a.names };
  return [
    ...(seen.length ? [{ to: seen, kind: 'rev' as const, target, ...candReviewText({ docId: doc.id, ...o }) }] : []),
    ...(blind.length ? [{ to: blind, kind: 'rev' as const, target, ...candReviewBlindText(o) }] : []),
  ];
}

const MAKE: { [T in NotifyTopic]: (tx: DbTx, p: NotifyPayloads[T], bizKey: string) => Promise<void> } = {
  'appr.notify': async (tx, p, bizKey) => {
    const d = await loadApprDoc(tx, p.docId);
    if (!d) throw new Error(`결재 문서가 없습니다(${p.docId})`);
    const ctx = await loadNotifyCtx(tx);
    const ev = apprEventOf(p, bizKey, { req: d.doc.req, batchId: d.batchId }, d.hist, d.items, new Map(ctx.users.map((u) => [u.id, u.name])));
    await store(tx, ctx, apprNotices(ctx, d.doc, ev), bizKey);
    // MD-43 — 반영(끝)으로 넘어갔고 지금도 끝난 문서면, 이 문서로 표준이 된 후보가 나온 영역마다 한 건(업무 키를 영역별로 — 같은 사람이 여러 영역이어도 한 건씩)
    if (p.to === 'done' && d.doc.step === 'done') {
      for (const a of await loadCandReview(tx, p.docId)) await store(tx, ctx, candReviewNotices(ctx, d.doc, a), `${bizKey}:cand:${a.areaId}`);
    }
    await signalChanged(tx, 'approvals', p.docId);
  },
  'model.work': async (tx, p, bizKey) => {
    const area = await loadArea(tx, p.areaId);
    if (!area) return; // 지운 영역 — 알릴 곳이 없다
    if (p.st === 'done' && p.cause === 'set') {
      const ctx = await loadNotifyCtx(tx);
      await store(tx, ctx, workDoneNotices(ctx, { ...area, ver: p.ver, by: p.by, byName: nameOf(ctx, p.by), bad: p.bad, block: p.block }), bizKey);
    }
    await signalChanged(tx, 'work', p.areaId);
  },
  'model.restore_all': async (tx, p, bizKey) => {
    const area = await loadArea(tx, p.areaId);
    if (!area) return;
    const ctx = await loadNotifyCtx(tx);
    await store(tx, ctx, restoreAllNotices(ctx, { ...area, ver: p.ver, by: p.by, byName: nameOf(ctx, p.by), editors: p.editors, label: p.label, applied: p.applied }), bizKey);
  },
  'job.done': async (tx, p, bizKey) => {
    const ctx = await loadNotifyCtx(tx);
    await store(tx, ctx, jobNotices(ctx, p), bizKey);
  },
  /*
   * T-P5-404 · RP-R03 — 공통 엔터티 원본 새 확정본 → 사용처 영역(targets)마다 담당 모델러에게 rev 알림 한 줄(D-169 ④ · rules libChangedNotices —
   * 지금 model.edit · 영역을 볼 수 있는 사람 − 확정한 본인). 업무 키를 영역별로(`<키>:<영역>`) — 같은 사람이 여러 사용처 영역이어도 영역마다 한 건.
   * 지운 사용처 영역은 건너뛴다. 원본 영역이 지워졌으면 알릴 원본이 없어 아무것도 쓰지 않는다.
   */
  'model.lib_changed': async (tx, p, bizKey) => {
    const src = await loadArea(tx, p.srcAreaId);
    if (!src) return;
    const names = await loadConfirmedEntityNames(tx, p.srcAreaId, p.ver);
    const ctx = await loadNotifyCtx(tx);
    for (const t of p.targets) {
      const area = await loadArea(tx, t.areaId);
      if (!area) continue;
      const modelers = await loadAreaModelers(tx, t.areaId);
      const entityNames = t.entityIds.map((id) => names.get(id) ?? id);
      await store(tx, ctx, libChangedNotices(ctx, { ...area, by: p.by, byName: nameOf(ctx, p.by), ver: p.ver, srcAreaId: p.srcAreaId, srcAreaName: src.areaName, entityNames, modelers }), `${bizKey}:${t.areaId}`);
    }
  },
};

export function createNotifyHandlers(o: { getDb: () => Db }): Record<NotifyTopic, OutboxHandler> {
  const on = <T extends NotifyTopic>(topic: T): OutboxHandler => async (e: OutboxEvent) => {
    const p = parseNotifyPayload(topic, e.payload);
    if (!p) throw new Error(`${topic} 본문 모양이 틀립니다(${e.bizKey})`);
    await o.getDb().transaction((tx) => MAKE[topic](tx, p, e.bizKey));
  };
  return { 'appr.notify': on('appr.notify'), 'model.work': on('model.work'), 'model.restore_all': on('model.restore_all'), 'job.done': on('job.done'), 'model.lib_changed': on('model.lib_changed') };
}
