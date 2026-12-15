import {
  apprCcText,
  apprResultText,
  apprTurnText,
  dictChangedText,
  jobDoneText,
  libChangedText,
  notifyEventKey,
  restoreAllText,
  wantsAppNotify,
  workDoneText,
  type Actor,
  type ApprHistAct,
  type ApprovalDoc,
  type JobDonePayload,
  type LineStep,
  type NotifyKind,
  type NotifyPrefs,
  type NotifyTargetKind,
  type NotifyText,
  type Step,
} from '@neodb/domain';
import { approversFor, canUser, canUserSeeDoc, expired, inReview, type RulesCtx } from './access.js';

/**
 * 알림 받는 사람 규칙(T-P3-701) — 순수. 업무 사건 → 알림 초안(apprNotices · workDoneNotices · restoreAllNotices · jobNotices) → 저장할 행(finishNotices).
 * 열람 권한이 없는 사람에게는 보내지 않는다(설계 §13.2): 보낼 때(finishNotices)와 볼 때(목록 · 개수 · SSE) 모두 canSeeNotifyTarget 하나로 판정한다.
 * 문구는 @neodb/domain notify, 저장은 @neodb/db writeNotifications.
 */
/**
 * 지금 살아 있는 영역(설계 §13.2) — 부르는 쪽이 **판정하는 때마다** DB에서 읽는다(catalog.areas deleted_at is null). 지워졌거나 없으면 null.
 * systemCode = 지금 소속 시스템(areas.system_code). 알림 행에 저장된 system_code는 보낼 때의 기록일 뿐 판정에 쓰지 않는다.
 */
export interface NotifyLiveArea {
  systemCode: string;
}

export type NotifyTarget =
  /** 결재 문서 — null = 문서를 찾지 못함(아무도 못 봄) */
  | { t: 'doc'; doc: ApprovalDoc | null }
  /** 업무 영역 — live null = 지워졌거나 없음(아무도 못 봄) */
  | { t: 'area'; areaId: string; live: NotifyLiveArea | null }
  /** 받는 사람 자신의 일(내가 올린 파일 · 내 산출물) */
  | { t: 'own' }
  /** 로그인한 모두 */
  | { t: 'org' };

export interface NotifyDraft extends NotifyText {
  to: string[];
  kind: NotifyKind;
  target: NotifyTarget;
}

/** notify.notifications에 넣을 한 줄(@neodb/db NotificationInsert와 같은 모양) */
export interface NotifyRow extends NotifyText {
  userId: string;
  kind: NotifyKind;
  eventKey: string;
  targetKind: NotifyTargetKind;
  docId: string | null;
  areaId: string | null;
  systemCode: string | null;
}

const usable = (ctx: RulesCtx, u: Actor | undefined): u is Actor => !!u && u.status !== 'stopped' && !expired(u, ctx.today);

/** 이 사람이 이 알림의 대상을 볼 수 있는가 — 중지 · 기한 만료는 모두 false */
export function canSeeNotifyTarget(ctx: RulesCtx, u: Actor | undefined, target: NotifyTarget): boolean {
  if (!usable(ctx, u)) return false;
  if (target.t === 'doc') return !!target.doc && canUserSeeDoc(ctx, u, target.doc);
  if (target.t === 'area') return !!target.live && canUser(ctx, u, 'model.view', { system: target.live.systemCode });
  return true;
}

const draft = (to: Iterable<string>, kind: NotifyKind, target: NotifyTarget, text: NotifyText): NotifyDraft[] => {
  const ids = [...new Set(to)].sort();
  return ids.length ? [{ to: ids, kind, target, ...text }] : [];
};

/* ---------- 결재(appr.notify) ---------- */

/** 전달하는 때의 문서 — hist는 apprLiveHist로 되돌린 결정을 뺀 판정용 이력 */
export interface NotifyApprDoc extends ApprovalDoc {
  title: string;
  modelVer?: number;
}

export interface NotifyApprEvent {
  act: ApprHistAct | 'submit';
  from: Step | null;
  to: Step;
  /** 이 일을 한 사람 */
  actor: { id: string; name: string };
  /** 신청자 이름 */
  reqName: string;
  why?: string;
  /** comment — 글 */
  text?: string;
  /** reject_items — 반려한 항목 */
  items?: ReadonlyArray<{ name: string; why: string }>;
  /** 사전 마지막 승인 — 반영 · 반려 항목 수, 쓰던 항목(변경 · 미사용 · 삭제) 이름, 엑셀 묶음인가 */
  applied?: number;
  rejected?: number;
  changed?: readonly string[];
  batch?: boolean;
}

const RESULT_ACTS = ['approve', 'reject', 'reject_items', 'comment', 'undo'] as const;
type ResultAct = (typeof RESULT_ACTS)[number];
const isResult = (a: string): a is ResultAct => (RESULT_ACTS as readonly string[]).includes(a);

/**
 * 결재 사건 → 알림.
 *   차례(appr)  신청 · 승인 · 실행 취소로 새 단계가 열리면 그 단계를 처리할 수 있는 사람(approversFor) − 한 사람 − 신청자.
 *               전달이 늦어 문서가 이미 다른 단계면 만들지 않는다(지난 차례를 알리지 않음).
 *   결과(res)   승인 · 반려 · 항목 반려 · 의견 · 실행 취소 → 신청자(본인이 한 일이면 없음). 회수 · 재검사 실패는 알림 없음(목업과 같음).
 *   참조(cc)    완료 · 반려로 끝나면 참조자 − 신청자 − 한 사람(결재 중에는 참조자가 문서를 볼 수 없다 — canUserSeeDoc).
 *   공지(sys)   사전 반영으로 쓰던 항목이 바뀌면 모델러 전원에게 문서마다 하나.
 */
export function apprNotices(ctx: RulesCtx, doc: NotifyApprDoc, ev: NotifyApprEvent): NotifyDraft[] {
  const target: NotifyTarget = { t: 'doc', doc };
  const out: NotifyDraft[] = [];
  if (ev.act === 'submit' || ev.act === 'approve' || ev.act === 'undo') {
    if (doc.step === ev.to && inReview(doc)) {
      const to = approversFor(ctx, doc, doc.step).map((u) => u.id).filter((id) => id !== ev.actor.id && id !== doc.req);
      out.push(...draft(to, 'appr', target, apprTurnText(doc, doc.step as LineStep, ev.reqName)));
    }
  }
  if (isResult(ev.act) && doc.req !== ev.actor.id) {
    out.push(...draft([doc.req], 'res', target, apprResultText(doc, {
      act: ev.act, from: ev.from, to: ev.to, why: ev.why, items: ev.items, byName: ev.actor.name, text: ev.text,
      modelVer: doc.modelVer, applied: ev.applied, rejected: ev.rejected, batch: ev.batch,
    })));
  }
  if (ev.act !== 'comment' && (ev.to === 'done' || ev.to === 'rejected') && doc.step === ev.to) {
    out.push(...draft((doc.cc ?? []).filter((id) => id !== doc.req && id !== ev.actor.id), 'cc', target, apprCcText(doc, ev.reqName, ev.to)));
  }
  if (ev.to === 'done' && doc.type === 'dict' && ev.changed?.length) {
    out.push(...draft(ctx.users.filter((u) => usable(ctx, u) && u.roles.includes('modeler')).map((u) => u.id), 'sys', { t: 'org' }, dictChangedText(doc.id, ev.changed)));
  }
  return out;
}

/* ---------- 모델 · 작업 ---------- */

export interface NotifyArea {
  areaId: string;
  areaName: string;
  /** 전달하는 때의 영역 — 지워졌으면 null(알림 없음) */
  live: NotifyLiveArea | null;
  ver: number;
  /** 한 사람 */
  by: string;
  byName: string;
}

/** 이 영역을 볼 수 있는 사람만 */
const seers = (ctx: RulesCtx, ids: Iterable<string>, target: NotifyTarget): string[] => [...ids].filter((id) => canSeeNotifyTarget(ctx, ctx.users.find((u) => u.id === id), target));

/** 작업 완료 표시 → 지금 신청하면 DA 승인 차례가 될 사람 + 영역 담당 − 본인(목업 model.html 363). ctx.systemOfArea 없이도 되게 시스템을 문서에 싣는다 */
export function workDoneNotices(ctx: RulesCtx, o: NotifyArea & { owner: string | null; bad?: number; block?: number }): NotifyDraft[] {
  if (!o.live) return [];
  const target: NotifyTarget = { t: 'area', areaId: o.areaId, live: o.live };
  const d: ApprovalDoc = { id: '', type: 'model', step: 'da', req: o.by, area: o.areaId, sysAt: { code: o.live.systemCode } };
  const ids = new Set(approversFor(ctx, d, 'da').map((u) => u.id));
  if (o.owner) ids.add(o.owner);
  ids.delete(o.by);
  return draft(seers(ctx, ids, target), 'cc', target, workDoneText(o));
}

/**
 * 작업본 전체 되돌리기 → 그때 **접속 중이던 공동 편집자**(editors — 설계 §13.1 311줄) 가운데 지금 편집 권한(model.edit)이 있는 사람 − 본인.
 * 목업 model.html 2609는 접속을 흉내 낼 수 없어 편집 가능한 모델러 전원이었다 — 설계가 우선.
 */
export function restoreAllNotices(ctx: RulesCtx, o: NotifyArea & { editors: readonly string[]; label: string; applied: number }): NotifyDraft[] {
  if (!o.live) return [];
  const { systemCode } = o.live;
  const target: NotifyTarget = { t: 'area', areaId: o.areaId, live: o.live };
  const ids = ctx.users.filter((u) => u.id !== o.by && o.editors.includes(u.id) && canUser(ctx, u, 'model.edit', { system: systemCode })).map((u) => u.id);
  return draft(seers(ctx, ids, target), 'rev', target, restoreAllText(o));
}

/**
 * 공통 엔터티 원본 새 확정본(토픽 model.lib_changed — T-P5-402 · RP-R03) → 사용처 영역(areaId)의 담당 모델러(modelers — catalog 영역 담당 · 할당) 가운데
 * 지금 그 시스템에서 편집 권한(model.edit)이 있고 영역을 볼 수 있는 사람 − 확정한 본인. 종류 rev(재검토 · 공동 편집 칩 — 새 종류를 만들지 않는다).
 */
export function libChangedNotices(ctx: RulesCtx, o: NotifyArea & { srcAreaId: string; srcAreaName: string; entityNames: readonly string[]; modelers: readonly string[] }): NotifyDraft[] {
  if (!o.live) return [];
  const { systemCode } = o.live;
  const target: NotifyTarget = { t: 'area', areaId: o.areaId, live: o.live };
  const ids = ctx.users.filter((u) => u.id !== o.by && o.modelers.includes(u.id) && canUser(ctx, u, 'model.edit', { system: systemCode })).map((u) => u.id);
  return draft(seers(ctx, ids, target), 'rev', target, libChangedText(o));
}

/** 일괄 처리 완료 → 시킨 사람 */
export function jobNotices(ctx: RulesCtx, o: Omit<JobDonePayload, 'run'>): NotifyDraft[] {
  return draft(seers(ctx, [o.by], { t: 'own' }), 'job', { t: 'own' }, jobDoneText(o));
}

/* ---------- 마무리 ---------- */

/**
 * 초안 → 저장할 행. 볼 수 없는 사람 · 없는 계정 · 앱 알림을 끈 사람을 빼고 사람 · 종류마다 한 줄(중복 막기 키 = 업무 키 + 종류).
 * 한 업무 키가 같은 종류의 초안을 둘 만들면 같은 키가 되어 뒤의 것은 저장되지 않는다 — 만드는 함수는 종류마다 하나만 낸다.
 */
export function finishNotices(ctx: RulesCtx, drafts: readonly NotifyDraft[], bizKey: string, prefs: ReadonlyMap<string, Readonly<NotifyPrefs>>): NotifyRow[] {
  const users = new Map(ctx.users.map((u) => [u.id, u]));
  return drafts.flatMap((d) =>
    [...new Set(d.to)]
      .filter((id) => canSeeNotifyTarget(ctx, users.get(id), d.target) && wantsAppNotify(prefs.get(id), d.kind))
      .map((userId) => ({
        userId,
        kind: d.kind,
        eventKey: notifyEventKey(bizKey, d.kind),
        title: d.title,
        body: d.body,
        href: d.href,
        targetKind: d.target.t,
        docId: d.target.t === 'doc' ? (d.target.doc?.id ?? null) : null,
        areaId: d.target.t === 'area' ? d.target.areaId : null,
        systemCode: d.target.t === 'area' ? (d.target.live?.systemCode ?? null) : d.target.t === 'doc' ? (d.target.doc?.sysAt?.code ?? null) : null,
      })),
  );
}
