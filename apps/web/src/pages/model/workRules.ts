/**
 * 작성 상태(FB-3) 화면 규칙 — T-P2-G6F12c. 목업 model.html 44(#work-done) · 324 ~ 344(workAsk · drawWorkBar · #work-done) · app.js 703 ~ 719.
 * 판정 · 이름은 @neodb/rules workLabel · workStateOf · canSetWork만 쓴다(여기서 다시 계산하지 않는다) — 이 파일은 그 결과를 문구 · 클래스로 옮긴다.
 * 기록은 PUT /areas/{areaId}/versions/{ver}/work(modelVersionsSetWork) 본문 { st, expectRev } — expectRev = 화면이 가진 work.rev(기록 없으면 0).
 */
import type { ModelVersion, WorkState } from '@neodb/api-client';
import { formatMessage, type ApiError, type WorkSetDenyReason, type WorkSt } from '@neodb/domain';
import { canSetWork, workLabel, workStateOf, type WorkTone } from '@neodb/rules';
import type { EditAccess } from './modelRules';
import { actorRefused } from '../../session/actor';

/** 배지 색(목업 cls) — 기존 배지 클래스만 */
export const TONE_CLS: Readonly<Record<WorkTone, string>> = { info: 'b-info', success: 'b-success', violet: 'b-violet', warning: 'b-warning', none: '' };

/** 한국 표준시(UTC+9 고정, 서머타임 없음) — 서버 날짜 기준 Asia/Seoul과 같다. 브라우저 시간대와 무관 */
const KST_MS = 9 * 60 * 60 * 1000;

/** ISO 시각 → 한국 날짜 YYYY-MM-DD(UTC 그대로 자르면 한국 새벽엔 하루 전 — F-1281). 시각이 없는 날짜 · 읽을 수 없는 글자는 앞 10자 그대로 */
export const dayOf = (s: string | null | undefined): string => {
  if (!s) return '';
  if (!s.includes('T')) return s.slice(0, 10);
  const ms = Date.parse(s.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isNaN(ms) ? s.slice(0, 10) : new Date(ms + KST_MS).toISOString().slice(0, 10);
};

/* ---------- 문구(목업 그대로) ---------- */
export const WORK_DONE_ASK = '작업 완료 표시';
export const WORK_ASK = { title: '작업 완료를 풀까요?', ok: '작업 중으로 돌리기' } as const;
/** 서버 미저장 편집이 있을 때(model.html 337) */
export const WORK_PENDING = '서버에 저장되지 않은 편집이 있습니다 — 저장된 뒤 작업 완료로 표시하세요';
/** 보이는 값과 최신 값이 다름(model.html 335 · F3-07) */
export const WORK_STALE = '다른 곳에서 작성 상태가 바뀌었습니다 — 화면을 새로 맞췄습니다. 다시 확인하세요';
/** 저장 실패(model.html 336 · 342) */
export const WORK_FAIL = '작성 상태를 저장하지 못했습니다 — 새로고침한 뒤 다시 하세요';
/** 편집 시작 확인에서 돌리지 못함(model.html 327) */
export const WORK_UNDO_FAIL = '작성 상태를 바꾸지 못했습니다 — 새로고침한 뒤 다시 하세요';
export const WORK_UNDONE = '작업 중으로 돌렸습니다';
export const WORK_UNDONE_EDIT = '작업 중으로 돌렸습니다 — 하려던 편집을 다시 하세요';
export const workDoneToast = (ver: number): string => `v${ver} 작업을 작업 완료로 표시했습니다 — 확정 신청은 따로 합니다`;

/** 작업 완료 표시 창 본문 끝 문장(model.html 339) */
export function workDoneText(ver: number, block: number): string {
  return `v${ver} 작업을 끝냈다고 표시하고 DA · 영역 담당에게 알립니다. 결재는 시작되지 않습니다 — [확정 신청]을 따로 하세요.${block ? ' 막는 항목이 남아 있어 지금은 확정 신청이 되지 않습니다.' : ''} 나중에 고치면 작업 중으로 돌아갑니다.`;
}

/** 작업 완료를 풀까요? 본문(model.html 327) */
export function workAskBody(ver: number, work: WorkState | null): string {
  const d = dayOf(work?.doneAt);
  return `v${ver} 작업은 작업 완료로 표시돼 있습니다${d ? `(${d})` : ''}. 고치면 작업 완료를 풀고 작업 중으로 돌아갑니다.`;
}

/* ---------- 머리 배지 ---------- */
/** 작업 버전(edit)일 때의 머리 배지 ‘v<n> · <작성 상태>’ + 툴팁(확정본 기준 · 작업 시작 · 작업 완료). 결재 중 · 확정이면 null(잠금 배지 그대로 — drawWorkBar) */
export function workBadge(v: ModelVersion, work: WorkState | null, ents: number): { text: string; cls: string; title: string } | null {
  if (v.state !== 'edit') return null;
  const lock = { state: v.state, ver: v.ver };
  const L = workLabel(work, lock, ents);
  const w = workStateOf(work, lock, ents);
  const title = [v.baseVer ? `v${v.baseVer} 확정본 기준` : '확정본 없음 — 첫 작업 버전', w.startAt ? `작업 시작 ${dayOf(w.startAt)}` : '', w.doneAt ? `작업 완료 ${dayOf(w.doneAt)}` : '']
    .filter(Boolean)
    .join(' · ');
  return { text: `v${v.ver} · ${L.text}`, cls: TONE_CLS[L.tone], title };
}

/* ---------- #work-done ---------- */
/** canSetWork가 막는 이유(목업은 문구 없이 저장 실패 — 버튼을 흐리게 하는 이유로) */
const DENY: Readonly<Record<WorkSetDenyReason, string>> = {
  deleted: '삭제된 업무 영역이라 작성 상태를 바꿀 수 없습니다',
  archived: '사용 중지한 업무 영역이라 작성 상태를 바꿀 수 없습니다',
  review: '결재 중인 버전이라 작성 상태를 바꿀 수 없습니다',
  confirmed: '확정된 버전이라 작성 상태를 바꿀 수 없습니다',
};

export interface WorkBtnIn {
  version: ModelVersion;
  work: WorkState | null;
  /** 이 버전의 살아 있는 엔터티 수(참조 제외) */
  ents: number;
  access: EditAccess;
  /** 영역 보관(사용 중지) */
  off: boolean;
  /** 사본 보기(?snap=) */
  snap: boolean;
  /** 세션이 결재 중 · 확정으로 잠김(서버 state 알림) */
  locked: boolean;
}
export interface WorkBtn {
  st: WorkSt;
  text: string;
  title: string;
  /** 흐리게 + 이유(누르면 이유를 알림) — null이면 누를 수 있음 */
  why: string | null;
}

/**
 * 버튼 — 역할상 못 하면(model.edit 없음 · 담당 시스템 밖) 숨김, 결재 중 · 확정 · 사본 보기는 버튼 대신 잠금 표시(숨김),
 * 보관(사용 중지)처럼 지금만 못 하면 흐리게 + 이유(R-17). 연결 문제(port)는 누를 때 실행 시점 확인이 막는다.
 */
export function workButton(i: WorkBtnIn): WorkBtn | null {
  if (i.snap || i.locked || i.version.state !== 'edit') return null;
  const a = i.access;
  if (a.state === 'hidden') return null;
  if (a.state === 'dim' && (a.cause === 'scope' || a.cause === 'review' || a.cause === 'confirmed')) return null;
  const can = canSetWork(i.version.state, i.off, false);
  const why = can.ok ? null : a.state === 'dim' && a.cause === 'off' ? a.reason : DENY[can.reason];
  const { st } = workStateOf(i.work, { state: i.version.state, ver: i.version.ver }, i.ents);
  return st === 'done'
    ? { st, text: '작업 완료 풀기', title: '작업 중으로 돌립니다', why }
    : { st, text: '작업 완료 표시', title: '확정 신청 전에 작업을 끝냈다고 표시합니다 — DA · 담당에게 알림(강제 아님: 확정 신청하면 자동으로 작업 완료)', why };
}

/** 지금 상태로 ‘작업 완료’인가(편집을 시작하면 풀까요? — workAsk) */
export const isWorkDone = (v: ModelVersion, work: WorkState | null, ents: number): boolean => v.state === 'edit' && workStateOf(work, { state: 'edit', ver: v.ver }, ents).st === 'done';

/** 서버에 저장되지 않은 편집(목업 serverPending) — 남은 편집 · 저장 중 · 저장 실패 · 브라우저 보관 */
export const isServerPending = (s: { unsaved: number; save: { kind: string } }): boolean => s.unsaved > 0 || s.save.kind === 'run' || s.save.kind === 'err' || s.save.kind === 'kept';

/* ---------- PUT 실패 갈래 ---------- */
/**
 * 첫 저장 = 작업 중(T-P2-G6F39 · 목업 app.js 719 workTouch) — 서버가 첫 저장 커밋에서 기록(doing + 시작일)을 만든다. 화면은 저장 ACK 뒤
 * 이 버전 기록이 아직 없으면 영역을 한 번 다시 읽는다(버전마다 한 번 — 기록을 만들지 않는 영역(보관)에서 저장마다 다시 읽지 않게).
 */
export const needsWorkSync = (i: { ackSeq: number | null | undefined; work: WorkState | null; ver: number; syncedVer: number | null }): boolean =>
  (i.ackSeq ?? 0) > 0 && i.syncedVer !== i.ver && !(i.work && i.work.ver === i.ver);

/**
 * 저장 ACK 뒤 기록 조회(TPG6F39-01) — ACK 전에 시작한 조회(포커스 등)가 진행 중이면 그 응답은 저장 전 값일 수 있다.
 * 그 조회를 기다린 뒤 이 버전 기록이 아직 없으면 ACK 이후 새 조회를 한 번 더 한다(그 뒤로는 더 부르지 않음 — 무한 다시 읽기 없음).
 * 진행 중 조회가 없으면 바로 새 조회 한 번.
 */
export async function syncAfterAck(o: { inflight: Promise<void> | null; start: () => Promise<void>; hasRec: () => boolean }): Promise<void> {
  if (o.inflight) {
    await o.inflight.catch(() => undefined);
    if (o.hasRec()) return;
  }
  await o.start();
}

/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
export type WorkFailure = { kind: 'stale'; work: WorkState | null; text: string } | { kind: 'locked'; text: string } | { kind: 'toast'; text: string } | { kind: 'actor' };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 409 CONFLICT_STALE_REVISION = 다른 곳에서 바뀜(detail.work로 화면 값), 409 LOCK_HELD · CONFLICT_STATE = 버전 상태를 다시 읽음, 그 밖 = 실패 알림 */
export function workFailure(r: { status: number; error: ApiError }): WorkFailure {
  const e = r.error;
  // 업무 409(다른 곳에서 바뀜 · 잠김)보다 앞에서
  if (actorRefused(r)) return { kind: 'actor' };
  if (r.status === 409 && e.code === 'CONFLICT_STALE_REVISION') {
    const w = isRec(e.detail) && isRec(e.detail.work) ? (e.detail.work as unknown as WorkState) : null;
    return { kind: 'stale', work: w, text: WORK_STALE };
  }
  if (r.status === 409 && (e.code === 'LOCK_HELD' || e.code === 'CONFLICT_STATE')) return { kind: 'locked', text: WORK_FAIL };
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: formatMessage('error.permission.changed') };
  return { kind: 'toast', text: WORK_FAIL };
}
