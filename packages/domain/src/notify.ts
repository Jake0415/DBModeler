/**
 * 알림 계약(T-P3-701) — 종류 · 설정 · 문구 · outbox 토픽 본문 · SSE 상수. 순수(입출력 없음).
 * 기준: 목업 assets/app.js 2588 ~ 2608(NOTIFY_KINDS · pushNotif) · 3693 ~ 3709(알림 패널) · mypage.html 70 ~ 75 · 167 ~ 168(알림 설정) ·
 * approvals.html 862 ~ 944(결재 알림 문구) · model.html 363 · 2609(작업 완료 · 전체 되돌리기), 설계 §13.2(열람) · §13.5(outbox) · §13.6(세션).
 * 받는 사람 · 열람 판정은 @neodb/rules notify, 표 · 쓰기는 @neodb/db(schema-notify · writeNotifications).
 * 메일 실제 발송은 여기 없다(설정 값만 둔다 — 메일은 결재선 담당자에게만, 관리 단계).
 */
import { APPR_HIST_ACTS, APPR_STEPS, type ApprHistAct, type OutboxWrite } from './approval.js';
import { DICT_ROW_STATE_META, type DictBatchCounts, type DictRowState } from './dict-batch.js';
import type { DocType, LineStep, Step } from './index.js';

/* ---------- 종류 · 칩 · 설정 ---------- */

/** appr 결재 차례 · res 내 신청 결과 · cc 참조 · cand 후보 · job 긴 작업 · rev 재검토 · 공동 편집 · dict 타입 추가 요청(목업 datatypes.html 322줄) · sys 공지 */
export const NOTIFY_KINDS = ['appr', 'res', 'cc', 'cand', 'job', 'rev', 'dict', 'sys'] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

/** 앱 알림을 끌 수 있는 종류 — 결재 요청(appr)은 필수, dict · sys는 설정에 없어 끌 수 없다(목업 pushNotif는 sys를 거르지 않는다) */
export const NOTIFY_APP_OFF_KINDS = ['res', 'cc', 'cand', 'job', 'rev'] as const satisfies readonly NotifyKind[];
export type NotifyAppOffKind = (typeof NOTIFY_APP_OFF_KINDS)[number];
/** 메일을 끌 수 있는 종류 — 결재 요청 메일은 정책상 필수 */
export const NOTIFY_MAIL_OFF_KINDS = ['res'] as const satisfies readonly NotifyKind[];
export type NotifyMailOffKind = (typeof NOTIFY_MAIL_OFF_KINDS)[number];

export interface NotifyPrefSpec {
  kind: NotifyKind;
  label: string;
  /** must = 필수(끌 수 없음) · opt = 켜고 끔 · none = 메일 없음(‘—’) */
  app: 'must' | 'opt';
  mail: 'must' | 'opt' | 'none';
}
/** 마이페이지 › 알림 설정 표(목업 NOTIFY_KINDS 글자 · 순서 그대로) */
export const NOTIFY_PREF_SPECS: readonly NotifyPrefSpec[] = [
  { kind: 'appr', label: '결재 요청 (내 차례)', app: 'must', mail: 'must' },
  { kind: 'res', label: '내 신청 결과 (승인·반려·회수)', app: 'opt', mail: 'opt' },
  { kind: 'cc', label: '참조', app: 'opt', mail: 'none' },
  { kind: 'cand', label: '후보 등록·처리 결과', app: 'opt', mail: 'none' },
  { kind: 'job', label: '긴 작업 완료 (엑셀 검증·산출물)', app: 'opt', mail: 'none' },
  { kind: 'rev', label: '표준 재검토 가능 · 공동 편집 충돌', app: 'opt', mail: 'none' },
];

/** 끈 것만 저장한다 — 기록이 없으면 모두 받음(새 종류가 생겨도 기본은 받음) */
export interface NotifyPrefs {
  appOff: NotifyAppOffKind[];
  mailOff: NotifyMailOffKind[];
}
export const DEFAULT_NOTIFY_PREFS: Readonly<NotifyPrefs> = Object.freeze({ appOff: [], mailOff: [] });

/** 이 종류의 앱 알림을 받는가 — 끌 수 없는 종류는 값이 잘못 들어 있어도 받는다 */
export function wantsAppNotify(p: Readonly<NotifyPrefs> | null | undefined, kind: NotifyKind): boolean {
  if (!(NOTIFY_APP_OFF_KINDS as readonly string[]).includes(kind)) return true;
  return !(p?.appOff ?? []).includes(kind as NotifyAppOffKind);
}

/** 알림 패널 칩(목업 app.js 3696줄) — ‘결재’는 결과(res)도 보인다 */
export const NOTIFY_CHIPS = [
  { chip: 'all', label: '전체', kinds: null },
  { chip: 'appr', label: '결재', kinds: ['appr', 'res'] },
  { chip: 'cand', label: '후보', kinds: ['cand'] },
  { chip: 'job', label: '작업', kinds: ['job'] },
  { chip: 'cc', label: '참조', kinds: ['cc'] },
  { chip: 'sys', label: '공지', kinds: ['sys'] },
] as const satisfies ReadonlyArray<{ chip: string; label: string; kinds: readonly NotifyKind[] | null }>;
export type NotifyChip = (typeof NOTIFY_CHIPS)[number]['chip'];
/** 칩 → 종류 조건. 전체는 null(거르지 않음) */
export const notifyChipKinds = (chip: NotifyChip): readonly NotifyKind[] | null => NOTIFY_CHIPS.find((c) => c.chip === chip)!.kinds;

/** 알림 대상 — doc 결재 문서 · area 업무 영역 · own 받는 사람 자신의 일 · org 로그인한 모두. 목록 · 개수 · SSE가 이것으로 열람을 다시 판정한다 */
export const NOTIFY_TARGET_KINDS = ['doc', 'area', 'own', 'org'] as const;
export type NotifyTargetKind = (typeof NOTIFY_TARGET_KINDS)[number];

/** title · body · href = 표 칸 길이, readIds = 읽음 요청 한 번의 id 수, keepDays = 보관(‘30일 보관’) */
export const NOTIFY_LIMITS = Object.freeze({ title: 300, body: 1000, href: 300, readIds: 200, keepDays: 30 });

/** 결재 기한(일) — 기관 운영 목표 설정이 생기기 전 기본값(목업 docLate `|| 3`) */
export const APPR_SLA_DAYS = 3;

/** 앱 안 경로만 — ‘/’ 하나로 시작(‘//’ · ‘/\’는 바깥 사이트), 공백 · 제어 글자 없음 */
export const isNotifyHref = (h: string): boolean => h.length <= NOTIFY_LIMITS.href && /^\/(?![/\\])[^\s\\]*$/.test(h);

/* ---------- 요청 본문 검사 ---------- */

type BodyCheck<T> = { ok: true; value: T } | { ok: false; field: string };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** PUT /notify-prefs 본문 */
export function checkNotifyPrefsBody(b: unknown): BodyCheck<NotifyPrefs> {
  if (!isObj(b)) return { ok: false, field: 'body' };
  const extra = Object.keys(b).find((k) => k !== 'appOff' && k !== 'mailOff');
  if (extra) return { ok: false, field: extra };
  const pick = <K extends string>(v: unknown, allow: readonly K[]): K[] | null =>
    Array.isArray(v) && new Set(v).size === v.length && v.every((x) => (allow as readonly unknown[]).includes(x)) ? allow.filter((k) => v.includes(k)) : null;
  const appOff = pick(b.appOff, NOTIFY_APP_OFF_KINDS);
  if (!appOff) return { ok: false, field: 'appOff' };
  const mailOff = pick(b.mailOff, NOTIFY_MAIL_OFF_KINDS);
  return mailOff ? { ok: true, value: { appOff, mailOff } } : { ok: false, field: 'mailOff' };
}

/** ids = 고른 알림 · all = 화면이 본 가장 새 알림(upTo)까지 모두 — 누르는 사이 온 알림은 안 읽음으로 남는다 */
export type NotifyReadBody = { ids: string[] } | { all: true; upTo: string };
/** 알림 id — bigserial(1 ~ 2^53−1) */
export const isNotifyId = (v: unknown): v is string => typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v) && Number.isSafeInteger(Number(v));

/** POST /notifications/read 본문 */
export function checkNotifyReadBody(b: unknown): BodyCheck<NotifyReadBody> {
  if (!isObj(b)) return { ok: false, field: 'body' };
  const keys = Object.keys(b).sort().join();
  if (keys === 'ids') return Array.isArray(b.ids) && b.ids.length >= 1 && b.ids.length <= NOTIFY_LIMITS.readIds && b.ids.every(isNotifyId) ? { ok: true, value: { ids: [...b.ids] as string[] } } : { ok: false, field: 'ids' };
  if (keys === 'all,upTo') return b.all !== true ? { ok: false, field: 'all' } : isNotifyId(b.upTo) ? { ok: true, value: { all: true, upTo: b.upTo } } : { ok: false, field: 'upTo' };
  return { ok: false, field: 'body' };
}

/* ---------- outbox 토픽 · 본문 · 업무 키 ---------- */

/** 알림을 만드는 토픽. 결재(appr.notify)는 기존 토픽 · 본문 그대로 */
export const NOTIFY_TOPICS = ['appr.notify', 'model.work', 'model.restore_all', 'job.done', 'model.lib_changed'] as const;
export type NotifyTopic = (typeof NOTIFY_TOPICS)[number];

/** appr.notify — 지금 apps/api approvals · model-versions가 쓰는 본문. 실행자 · 사유 · 항목은 받는 쪽이 이력 · 문서에서 읽는다(그 rev의 이력 행) */
export interface ApprNotifyPayload {
  docId: string;
  act: ApprHistAct | 'submit';
  from: Step | null;
  to: Step;
  rev: number;
  req: string;
  [more: string]: unknown;
}
/** model.work — 작성 상태가 바뀜. done + set이면 참조 알림, 그 밖(doing · 저장 때 자동 기록 touch)은 알림 없이 화면 갱신(SSE changed)만 */
export interface ModelWorkPayload {
  areaId: string;
  ver: number;
  /** 작성 상태 rev(model_versions.work_rev) — 업무 키 */
  rev: number;
  st: 'doing' | 'done';
  by: string;
  cause: 'set' | 'touch';
  /** 미준수 수 · 막는 항목 수(알면) */
  bad?: number;
  block?: number;
}
/** model.restore_all — 작업본 전체 되돌리기(mode all)가 커밋됨. label = 되돌린 시점 이름 */
export interface RestoreAllPayload {
  areaId: string;
  ver: number;
  changeBatchId: string;
  by: string;
  label: string;
  applied: number;
  /** 되돌리기를 커밋할 때 그 문서에 접속 중이던 사람 id(collab이 채운다 — 조회만 하는 연결이 들어도 된다, 편집 권한은 받는 쪽이 거른다). 없으면 빈 배열 */
  editors: string[];
}
export const NOTIFY_JOBS = ['dict_batch', 'common_batch', 'model_def', 'export'] as const;
export type NotifyJob = (typeof NOTIFY_JOBS)[number];
/** job.done — 긴 작업이 끝남(실패 포함). run = 같은 작업의 몇 번째 실행인가(다시 검증하면 +1) */
export interface JobDonePayload {
  job: NotifyJob;
  id: string;
  by: string;
  ok: boolean;
  /** 파일 이름 */
  name: string;
  run: number;
  /** 사전 엑셀 검증 — 분류별 행 수 */
  counts?: Partial<DictBatchCounts>;
  /** 실패 문구(사용자에게 보이는 글) */
  error?: string;
}
/**
 * 공통 엔터티 원본 새 확정본 토픽(RP-R03 · T-P5-402, 33 §3-5). T-P5-404가 토픽 값 목록(마이그레이션 0046) · 발행(api 모델 확정) · worker 처리기를
 * 한 번에 켰다(TP5402-01 — 처리기 없는 토픽이 알림 없이 전달 완료가 되지 않게).
 */
export const LIB_CHANGED_TOPIC = 'model.lib_changed' as const;
/**
 * model.lib_changed 본문 — 공통 엔터티 원본 영역이 새로 확정됨. 모델 확정이 커밋되는 트랜잭션에서 API(404)가 쓴다.
 * targets = 그 판(ver)보다 옛 판으로 원본의 등록 엔터티를 참조하는 영역마다 엔터티 id(@neodb/rules libraryNotifyTargets) — 비면 쓰지 않는다.
 * 받는 쪽은 영역마다 담당 모델러에게 알림 한 줄(rules libChangedNotices — 종류 rev).
 */
export interface LibChangedPayload {
  srcAreaId: string;
  ver: number;
  by: string;
  targets: Array<{ areaId: string; entityIds: string[] }>;
}
export interface NotifyPayloads {
  'appr.notify': ApprNotifyPayload;
  'model.work': ModelWorkPayload;
  'model.restore_all': RestoreAllPayload;
  'job.done': JobDonePayload;
  'model.lib_changed': LibChangedPayload;
}

/** 새 토픽의 outbox 행 — 쓰는 쪽(api · collab · worker)이 업무 트랜잭션에서 @neodb/db writeOutbox에 그대로 넘긴다. appr.notify는 기존 키(`appr:<문서>:<rev>:notify`) */
export function notifyOutbox<T extends Exclude<NotifyTopic, 'appr.notify'>>(topic: T, payload: NotifyPayloads[T]): OutboxWrite {
  const p = payload as unknown as ModelWorkPayload & RestoreAllPayload & JobDonePayload & LibChangedPayload;
  const bizKey =
    topic === 'model.work' ? `work:${p.areaId}:${p.ver}:${p.rev}`
      : topic === 'model.restore_all' ? `restore-all:${p.changeBatchId}`
      : topic === 'model.lib_changed' ? libChangedBizKey(p)
      : `job:${p.job}:${p.id}:${p.run}`;
  return { bizKey, topic, payload: payload as unknown as Record<string, unknown> };
}

/** 알림 한 줄의 중복 막기 키(받는 사람과 함께 고유) — 같은 outbox 행이 두 번 전달돼도 한 번만 */
export const notifyEventKey = (bizKey: string, kind: NotifyKind): string => `${bizKey}#${kind}`;

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const int = (v: unknown, min: number): v is number => Number.isSafeInteger(v) && (v as number) >= min;
const optInt = (v: unknown) => v === undefined || int(v, 0);
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const oneOf = (v: unknown, xs: readonly unknown[]) => xs.includes(v);

const PAYLOAD_OK: Record<NotifyTopic, (p: Record<string, unknown>) => boolean> = {
  'appr.notify': (p) => str(p.docId) && oneOf(p.act, ['submit', ...APPR_HIST_ACTS]) && (p.from === null || oneOf(p.from, APPR_STEPS)) && oneOf(p.to, APPR_STEPS) && int(p.rev, 1) && str(p.req),
  'model.work': (p) => uuid(p.areaId) && int(p.ver, 1) && int(p.rev, 1) && oneOf(p.st, ['doing', 'done']) && str(p.by) && oneOf(p.cause, ['set', 'touch']) && optInt(p.bad) && optInt(p.block),
  'model.restore_all': (p) => uuid(p.areaId) && int(p.ver, 1) && str(p.changeBatchId) && str(p.by) && typeof p.label === 'string' && int(p.applied, 1) && Array.isArray(p.editors) && p.editors.every(str),
  'job.done': (p) =>
    oneOf(p.job, NOTIFY_JOBS) && str(p.id) && str(p.by) && typeof p.ok === 'boolean' && str(p.name) && int(p.run, 1) &&
    (p.counts === undefined || (isObj(p.counts) && Object.values(p.counts).every((n) => int(n, 0)))) && (p.error === undefined || typeof p.error === 'string'),
  'model.lib_changed': (p) => parseLibChangedPayload(p) !== null,
};
/** outbox 본문 읽기 — 모양이 틀리면 null(받는 쪽은 던져서 실패 목록으로 보낸다) */
export function parseNotifyPayload<T extends NotifyTopic>(topic: T, payload: unknown): NotifyPayloads[T] | null {
  return isObj(payload) && PAYLOAD_OK[topic](payload) ? (payload as unknown as NotifyPayloads[T]) : null;
}
/** model.lib_changed 업무 키 — 원본 영역 · 판마다 하나(notifyOutbox가 쓴다) */
export function libChangedBizKey(p: Pick<LibChangedPayload, 'srcAreaId' | 'ver'>): string {
  return `lib:${p.srcAreaId}:${p.ver}`;
}
/** model.lib_changed 본문 읽기 — 모양이 틀리면 null(parseNotifyPayload가 쓴다) */
export function parseLibChangedPayload(payload: unknown): LibChangedPayload | null {
  if (!isObj(payload)) return null;
  const p = payload;
  const ok =
    uuid(p.srcAreaId) && int(p.ver, 1) && str(p.by) && Array.isArray(p.targets) && p.targets.length > 0 &&
    p.targets.every((t) => isObj(t) && uuid(t.areaId) && Array.isArray(t.entityIds) && t.entityIds.length > 0 && t.entityIds.every(str));
  return ok ? (p as unknown as LibChangedPayload) : null;
}

/* ---------- 문구 ---------- */

export interface NotifyText {
  title: string;
  body: string;
  href: string;
}
const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const text = (title: string, body: string, href: string): NotifyText => ({ title: clip(title, NOTIFY_LIMITS.title), body: clip(body, NOTIFY_LIMITS.body), href });
const dots = (...xs: Array<string | null | undefined | false>): string => xs.filter((x): x is string => !!x).join(' · ');

type DocRef = { id: string; title: string; type: DocType };
const docHref = (id: string, box?: string) => `/approvals?${box ? `box=${box}&` : ''}doc=${encodeURIComponent(id)}`;
const STEP_WHO: Record<LineStep, string> = { da: 'DA', biz: '업무 담당자', final: '기관 담당자' };
const STEP_WAIT: Record<LineStep, string> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' };

/** 결재 차례 — 목업 app.js 229 · approvals.html 913 · 918 */
export function apprTurnText(d: DocRef, step: LineStep, reqName: string): NotifyText {
  if (step === 'da') return text(`${d.id} ${d.type === 'model' ? '모델 확정' : '사전 신청'} — DA 승인 차례`, dots(reqName, d.title), docHref(d.id));
  return text(`${d.id}. ${STEP_WAIT[step]} 차례`, d.title, docHref(d.id));
}

export interface ApprResult {
  act: 'approve' | 'reject' | 'reject_items' | 'comment' | 'undo';
  from: Step | null;
  to: Step;
  why?: string;
  /** reject_items — 반려한 항목 이름 · 사유 */
  items?: ReadonlyArray<{ name: string; why: string }>;
  /** comment — 쓴 사람 · 글 */
  byName?: string;
  text?: string;
  /** 모델 확정 — 버전 */
  modelVer?: number;
  /** 사전 반영 — 반영 · 반려 항목 수, 엑셀 묶음인가 */
  applied?: number;
  rejected?: number;
  batch?: boolean;
}
/** 내 신청 결과 — 목업 approvals.html 776 · 867 · 885 ~ 944. 실행 취소 문구는 목업에 없다(서버 기능 F-690) */
export function apprResultText(d: DocRef, r: ApprResult): NotifyText {
  const href = docHref(d.id, 'mine');
  switch (r.act) {
    case 'reject':
      return text(`${d.id} 반려됨. 보완 필요`, r.why ?? '', href);
    case 'reject_items':
      return text(`${d.id} 항목 ${(r.items ?? []).length}건이 반려되어 바구니로 돌아갔습니다`, dots(...(r.items ?? []).map((i) => `${i.name}: ${i.why}`)), '/dictionary?basket=1');
    case 'comment':
      return text(`${d.id}에 의견이 달렸습니다`, dots(r.byName, (r.text ?? '').slice(0, 60)), href);
    case 'undo':
      return text(`${d.id} 실행 취소. ${STEP_WAIT[r.to as LineStep]} 대기`, d.title, href);
    case 'approve':
      if (r.to === 'biz' || r.to === 'final') return text(`${d.id} ${STEP_WHO[r.from as LineStep]} 승인됨. ${STEP_WAIT[r.to]} 대기`, d.title, href);
      if (d.type === 'model') return text(`${d.id} 최종 승인. v${r.modelVer} 확정본`, d.title, href);
      return text(dots(`${d.id} 반영됨 — 반영 ${r.applied ?? 0}`, r.rejected ? `반려 ${r.rejected}(바구니로 돌아감)` : ''), dots(d.title, r.batch && '엑셀 원본을 반영본으로 맞추세요'), href);
  }
}

/** 참조 — 끝난 문서(목업 app.js NOTIFS0 n4 꼴) */
export const apprCcText = (d: DocRef, reqName: string, step: 'done' | 'rejected'): NotifyText => text(`참조: ${d.id} ${d.title}`, `${reqName} 신청 · ${step === 'done' ? '완료' : '반려'}`, docHref(d.id, 'cc'));

/** 사전 반영으로 쓰던 항목이 바뀜 — 목업 approvals.html 931 */
export const dictChangedText = (docId: string, names: readonly string[]): NotifyText =>
  text(`${docId} 사전 반영. 사용 중인 항목 ${names.length}건 변경`, `${clip(names.join(', '), 800)} · 사용하는 모델은 [표준 맞추기]에서 다시 판정`, '/standardize');

const areaHref = (areaId: string) => `/model?area=${encodeURIComponent(areaId)}`;
/** 작업 완료 참조 — 목업 model.html 363 */
export const workDoneText = (o: { areaId: string; areaName: string; ver: number; byName: string; bad?: number; block?: number }): NotifyText =>
  text(`${o.areaName} v${o.ver} 작업 완료 — 확정 신청 전`, dots(o.byName, o.bad !== undefined && `미준수 ${o.bad}`, o.block !== undefined && `막는 항목 ${o.block}`), areaHref(o.areaId));

/** 전체 되돌리기 — 목업 model.html 2609 */
export const restoreAllText = (o: { areaId: string; areaName: string; ver: number; byName: string; label: string; applied: number }): NotifyText =>
  text(`${o.areaName} v${o.ver} — 작업본 전체 되돌리기`, `${o.byName} · ‘${o.label}’ 시점으로 ${o.applied}개 항목을 되돌렸습니다. 내 편집이 바뀌었는지 확인하세요(되돌리기 직전 상태는 작업본 기록에 있습니다)`, areaHref(o.areaId));

/** 공통 엔터티 원본에 새 확정본(RP-R03 · T-P5-402 — 목업 model.html 라이브러리 토스트 ‘… 갱신하면 속성이 새 확정본으로 바뀝니다’). 받는 영역(사용처) 화면으로 */
export const libChangedText = (o: { areaId: string; areaName: string; srcAreaName: string; ver: number; entityNames: readonly string[] }): NotifyText =>
  text(`${o.areaName} — 공통 엔터티 원본에 새 확정본(${o.srcAreaName} v${o.ver})`, `${o.entityNames.join(' · ')} — 갱신하면 속성이 새 확정본으로 바뀝니다`, areaHref(o.areaId));

const JOB_NAME: Record<NotifyJob, string> = { dict_batch: '엑셀 검증', common_batch: '공통표준 새 판 비교', model_def: '엑셀 정의서 읽기', export: '산출물 만들기' };
/** 일괄 처리 완료 — 목업 app.js NOTIFS0 n2 */
export function jobDoneText(o: Omit<JobDonePayload, 'run'>): NotifyText {
  const href = o.job === 'dict_batch' ? `/uploads?b=${encodeURIComponent(o.id)}` : o.job === 'common_batch' ? '/std-common' : o.job === 'model_def' ? '/import-excel' : '/outputs';
  const counts = (Object.keys(DICT_ROW_STATE_META) as DictRowState[]).map((s) => (o.counts?.[s] ? `${DICT_ROW_STATE_META[s].label} ${o.counts[s]}` : ''));
  return text(`${JOB_NAME[o.job]} ${o.ok ? '완료' : '실패'} — ${o.name}`, o.ok ? dots(...counts) : o.error ?? '', href);
}

/* ---------- SSE · 프로세스 사이 신호 ---------- */

/** GET /api/v1/events 이벤트 이름 — 본문 · 규칙은 계약 조각 notify.openapi.json */
export const SSE_EVENTS = ['ready', 'notification', 'read', 'changed', 'bye'] as const;
export type SseEvent = (typeof SSE_EVENTS)[number];
/**
 * changed.what — 다시 읽을 것(결재함 · 작성 상태 · 모델 잠금 · 사전).
 * dict(F-1159) = 사전 항목이 결재로 확정(반영)됨 — 그 결재를 볼 수 없는 사람의 열린 모델 화면도 표준 연결 판정(연결 끊김)을 다시 읽게 한다.
 * 무엇이 바뀌었는지는 싣지 않는다(id = SSE_DICT_ID 고정 — 사전은 dict.view로 모두 볼 수 있는 자료라 받는 사람 범위를 넓히지 않는다).
 */
export const SSE_CHANGED = ['approvals', 'work', 'model', 'dict'] as const;
/** changed.what = dict의 id — 식별자 없음(고정 값) */
export const SSE_DICT_ID = '*';
/**
 * ready를 받을 때마다(처음 · 다시 붙음 · 서버 LISTEN 복구) 화면이 다시 읽을 것 — changed는 id가 없어 다시 보내지 않으므로
 * 끊긴 사이의 변경은 이것으로만 따라잡는다. 화면에 떠 있는 것만 읽으면 된다
 */
export const SSE_REFETCH = ['notifications', ...SSE_CHANGED] as const;

/** 서버가 끊는 이유(bye.code) — reconnect false면 화면은 EventSource를 닫는다(세션이 끝난 이유는 로그인 화면으로) */
export const SSE_BYE = {
  SESSION_REVOKED: { reconnect: false },
  SESSION_EXPIRED: { reconnect: false },
  AUTH_REQUIRED: { reconnect: false },
  TOO_MANY: { reconnect: false },
  SHUTDOWN: { reconnect: true },
} as const;
export type SseByeCode = keyof typeof SSE_BYE;

/** 하트비트 25초(nginx 유휴 60초보다 짧게) · 다시 붙기 3초 · 세션 재확인 60초 · 한 사람 연결 10개 · 놓친 알림 다시 보내기 200건 */
export const SSE_LIMITS = Object.freeze({ heartbeatSec: 25, retryMs: 3000, sessionCheckSec: 60, maxPerUser: 10, replayMax: 200 });

/** PostgreSQL LISTEN/NOTIFY 채널 — 알림을 넣은 트랜잭션이 커밋될 때 나간다(@neodb/db writeNotifications). 신호일 뿐: 받는 쪽은 그 행을 DB에서 다시 읽는다 */
export const NOTIFY_CHANNEL = 'neodb_notify';
export interface NotifySignal {
  userId: string;
  id: string;
}
export const encodeNotifySignal = (s: NotifySignal): string => JSON.stringify({ userId: s.userId, id: s.id });
export function decodeNotifySignal(payload: string): NotifySignal | null {
  try {
    const v: unknown = JSON.parse(payload);
    return isObj(v) && str(v.userId) && isNotifyId(v.id) ? { userId: v.userId, id: v.id } : null;
  } catch {
    return null;
  }
}

/**
 * 후보 승인 뒤 반영 — 재검토 가능(MD-43 · T-P4-101, 알림 종류 rev). 후보 큐에서 전환한 신청이 반영되면, 그 후보가 나온 업무 영역(후보 발생 위치)마다
 * 그 영역을 편집할 수 있는 모델러에게 한 건. names = 그 영역에서 나온 후보 중 반영된 이름. 목업에 문구가 없어 dictChangedText 꼴을 따른다.
 */
/**
 * 같은 재검토 알림 — 그 결재 문서를 열람할 수 없는 받는 사람용(설계 §13.2 · TP4G6S9-01 · F-1530 — apps/worker에서 옮김). 문서 번호 · 결재 상태 없이
 * 후보 건수 · 영역 · 이름, 링크는 그 영역 표준 맞추기. 제목은 candReviewText에서 ‘{문서} 반영 — ’만 뺀 글이다.
 */
export const candReviewBlindText = (o: { areaId: string; areaName: string; names: readonly string[] }): NotifyText =>
  text(`후보였던 ${o.names.length}건이 표준이 됐습니다. ${o.areaName} 재검토 가능`, `${clip(o.names.join(', '), 800)} · [표준 맞추기]에서 다시 판정하세요`, `/standardize?area=${encodeURIComponent(o.areaId)}`);
export const candReviewText = (o: { docId: string; areaId: string; areaName: string; names: readonly string[] }): NotifyText =>
  text(`${o.docId} 반영 — 후보였던 ${o.names.length}건이 표준이 됐습니다. ${o.areaName} 재검토 가능`, `${clip(o.names.join(', '), 800)} · [표준 맞추기]에서 다시 판정하세요`, `/standardize?area=${encodeURIComponent(o.areaId)}`);
