/**
 * 확정 신청 판정(순수) — 머리 [확정 신청] 상태 기계 · 보류 이유 · 검증 패널 [확정 신청 계속] · 제출 직전 검사 순서 · 신청 · 회수 결과 문구 · 사본 열람 배지 · 띠.
 * 목업 model.html 473 ~ 497(버튼) · 1286 ~ 1291(ck-go) · 1504 ~ 1525(cf-go) · 1526 ~ 1532(wd-go) · 2212(submitHold) · 2821 ~ 2860(잠금 띠 · 머리 버튼).
 * 권한은 canUser 하나(session/access와 같은 두 번 묻기 — R-17): 역할 없음 = 숨김(F-014), 담당 밖 = 흐리게 + 이유(BH-model-056).
 * 등급 용어는 목업 그대로 ‘막음 · 경고’(G6F02 — 장부 G6B05 문구 행).
 */
import type { ApprovalStep, Me } from '@neodb/api-client';
import { formatMessage, type ModelCheckItem, type ModelNextVersionResult, type ModelSubmitResult } from '@neodb/domain';
import { canUser, type PermId, type RulesCtx } from '@neodb/rules';
import { REASON_PW_TEMP, meToActor, type Access } from '../../session/access';
import { failureSentence } from '../../session/failure';
import { actorRefused } from '../../session/actor';
import { STEP_NAME } from '../approvals/apprRules';
import { josaM } from '../system/areaRules';
import { checkItemsOf, type ModelSnapshot, type ModelVersionSummary, type PortResult } from './modelVersionsPort';
import type { ModelSaveState } from './types';
import type { LockReason } from '../model/collabPort';

/* ---------- 문구 ---------- */
export const T = {
  outOfScope: '담당 시스템이 아니라 확정 신청할 수 없습니다',
  noPerm: '확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다',
  /** 신청 역할이 없는 계정(DA · 기관 담당자 · 감리 · Admin) — 머리 [확정 신청] 흐리게 + 이유(D-070 2 · BH-model-057) */
  noRole: '확정 신청은 모델러 역할만 할 수 있습니다',
  empty: '엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요',
  demo: '예시 화면에서는 확정 신청할 수 없습니다',
  withdrawDemo: '예시 화면에서는 회수할 수 없습니다',
  frozen: '확정 신청 처리 중 — 잠시 뒤 결재함에서 확인하세요',
  /** [v<n+1> 작업 시작](D-070 1 · BH-model-060 ~ 062) — model.edit 담당 범위 · 예시 · 결과 문구 */
  nextOutOfScope: '담당 시스템이 아니라 작업 버전을 시작할 수 없습니다',
  nextDemo: '예시 화면에서는 작업 버전을 시작할 수 없습니다',
  nextNoPerm: '작업 버전을 시작할 권한이 없습니다 — 담당 시스템의 모델러 · 업무 담당자만 시작합니다',
  nextState: '작업 버전을 시작하지 않았습니다 — 그사이 버전 상태가 바뀌었습니다. 새로고침해서 최신 상태를 확인하세요',
  review: '검토 중이라 다시 신청할 수 없습니다',
  confirmed: '확정본입니다 — 다음 작업 버전에서 신청합니다',
  stale: '다른 탭에서 이 버전이 더 최근에 저장됐습니다 — 이 탭의 내용으로는 확정 신청하지 않았습니다. 새로고침해서 최신 내용을 확인하세요',
  /** 표준 판정이 지금 작업본을 따라오지 못함 · 읽지 못함(TPG6F02-02) */
  /** 판정하는 사이 작업본(영역 · 버전 · 저장 순번)이 바뀜 — 판정한 대상과 신청할 대상이 다르면 보내지 않는다(TPG6F02-R1-02) */
  judgeMoved: '판정하는 사이 작업본이 바뀌어 확정 신청하지 않았습니다 — 다시 신청하세요',
  /** [확정 신청 계속] — 최신 표준 판정이 없을 때(이전 판정의 막음 건수를 말하지 않는다) */
  judgeNone: '표준 판정을 아직 받지 못했습니다 — 최신 판정을 받은 뒤 신청할 수 있습니다',
  /** 도메인 보안 값을 다 읽지 못함(TP3803-01) */
  privacyNone: '개인정보 검사를 마치지 못했습니다 — 도메인의 보안 속성을 읽은 뒤 신청할 수 있습니다',
  privacyWait: '개인정보 검사를 마치지 못해 확정 신청하지 않았습니다 — 잠시 뒤 다시 신청하세요',
  policyFail: '검수 기준을 읽지 못해 확정 신청하지 않았습니다 — 잠시 뒤 다시 신청하세요',
  codesFail: '컬럼 코드 그룹을 확인하지 못해 확정 신청하지 않았습니다 — 다시 시도하세요',
  judgeWait: '표준 판정을 아직 받지 못해 확정 신청하지 않았습니다 — 잠시 뒤 다시 신청하세요',
  /** 같은 신청이 서버에서 처리 중(F-318 — 같은 키 유지) */
  inProgress: '확정 신청을 처리하는 중입니다 — 잠시 뒤 [확정 신청]을 다시 누르면 결과를 받습니다',
  keyReused: '확정 신청하지 않았습니다. 같은 요청 키가 다른 내용에 쓰였습니다. 다시 신청하세요',
  notWithdrawable: '회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다',
} as const;
const reCheck = (n: number) => `제출 직전 재검사: 막음 ${n}건 — 확정 신청할 수 없습니다. 모델 검증에서 확인하세요`;

/* ---------- 권한(R-17 · F-014) ---------- */
/** model.submit — 역할이 없으면 숨김, 담당 시스템 밖이면 흐리게 + 이유, 기한 · 임시 비밀번호(지금만)는 흐리게 + 그 이유 */
export function submitAccess(me: Me, systemCode: string, today: string): Access {
  return scopedAccess(me, systemCode, today, 'model.submit', T.outOfScope);
}
/** model.edit — [v<n+1> 작업 시작](서버 modelVersionsStartNext와 같은 권한 · 담당 범위). 숨김 · 흐리게 규칙은 submitAccess와 같다 */
export function editAccess(me: Me, systemCode: string, today: string): Access {
  return scopedAccess(me, systemCode, today, 'model.edit', T.nextOutOfScope);
}
function scopedAccess(me: Me, systemCode: string, today: string, perm: PermId, outOfScope: string): Access {
  const now = meToActor(me);
  const ctx: RulesCtx = { today, org: { finalDict: true, finalModel: {} }, users: [now], systemOfArea: () => systemCode };
  const t = { system: systemCode };
  if (canUser(ctx, now, perm, t)) return { state: 'show' };
  const { until: _until, pwTemp: _pwTemp, ...always } = now;
  if (!canUser(ctx, always, perm)) return { state: 'hidden' };
  if (!canUser(ctx, always, perm, t)) return { state: 'dim', reason: outOfScope };
  if (now.until && now.until < today) return { state: 'dim', reason: formatMessage('error.auth.accountExpired', { until: now.until }) };
  return { state: 'dim', reason: REASON_PW_TEMP };
}

/** 보류 이유(목업 submitHold) — 연결 끊김 → 서버 미저장 → 브라우저 보관본 → 물리 반영 대기 */
export function holdReason(save: ModelSaveState): string | null {
  if (save.offline) return '연결이 끊겨 있습니다 — 다시 연결해 서버 저장이 확인된 뒤 신청하세요';
  if (save.unsaved !== null) return `서버에 저장되지 않은 편집이 있습니다(${save.unsaved || '저장 대기'}) — 서버 저장이 확인된 뒤 신청하세요`;
  if (save.localCopies > 0) return `이 버전의 브라우저 보관본 ${save.localCopies}개가 있습니다 — [비교]로 옮기거나 버린 뒤 신청하세요`;
  if (save.syncPending) return `물리에 반영하지 않은 논리 변경 ${save.syncPending}건이 있습니다 — [물리에 반영] 뒤 신청하세요(신청 때 막음)`;
  return null;
}

/* ---------- 사본 열람 ---------- */
export type SnapView =
  | { kind: 'loading' }
  /** 작업본 — 406 화면 그대로 */
  | { kind: 'work' }
  /** ?snap= 빈 값 · 모델 문서 아님 · 없음(존재를 숨긴 문서 포함) — BH-model-006 */
  | { kind: 'bad'; value: string }
  /** 문서는 보이지만 사본을 볼 수 없음 — BH-model-007 */
  | { kind: 'hidden'; docId: string; live: boolean }
  /** ?snap= 없이 검토 중 영역을 신청자 · 결재선이 아닌 사람이 열기 — 마지막 확정본(BH-model-008) */
  | { kind: 'reviewHidden'; ver: number; base: number | null; snapshot: ModelSnapshot | null }
  /** 검토 중(신청자 · 결재선) — BH-model-123 */
  | { kind: 'review'; ver: number; docId: string | null; step: ApprovalStep | null; snapshot: ModelSnapshot | null }
  /** 확정본(다음 버전 없음) — BH-model-124 */
  | { kind: 'confirmed'; ver: number; docId: string | null; snapshot: ModelSnapshot | null; docHidden?: boolean }
  /** ?snap=<문서> 사본 — BH-model-004 */
  | { kind: 'snap'; ver: number; docId: string; done: boolean; step: ApprovalStep; snapshot: ModelSnapshot; workVer: number; workState: ModelVersionSummary['state'] | null; latestDocId: string | null; docHidden?: boolean }
  /** 볼 수 있는 문서인데 사본 위치(ver · snapshotId)를 모름 — 계약에 없는 칸(D-042 ②) */
  | { kind: 'unknown'; docId: string };

/** 머리 버전 배지 — null = 406 기본(작업 중 배지) */
export function snapBadge(v: SnapView): string | null {
  switch (v.kind) {
    case 'bad':
    case 'unknown':
      return '열 수 없음';
    case 'hidden':
      return '열람 제한';
    case 'reviewHidden':
      return v.base ? `v${v.base} 확정본` : '열람 제한';
    case 'review':
      // 목업 2842 · app.js 711 workLabel — ‘검토 중(결재 단계)’(F-614 ②)
      return `v${v.ver} · 검토 중${v.step ? `(${STEP_NAME[v.step]})` : ''}`;
    case 'confirmed':
      return `확정 v${v.ver}`;
    case 'snap':
      return `v${v.ver} ${v.done ? '확정본' : '제출 사본'}`;
    default:
      return null;
  }
}

export interface SnapBannerView {
  tone: 'info' | 'danger';
  /** 굵게 쓸 머리 · 나머지 글 */
  head: string;
  text: string;
  link: { label: string; to: string } | null;
}
const docLink = (label: string, id: string | null) => (id ? { label, to: `/approvals?doc=${encodeURIComponent(id)}` } : null);

/** 잠금 띠(목업 2826 ~ 2850줄) — null = 띠 없음 */
export function snapBanner(v: SnapView): SnapBannerView | null {
  switch (v.kind) {
    case 'bad':
      return { tone: 'danger', head: v.value, text: ' — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.', link: { label: '결재함', to: '/approvals' } };
    case 'unknown':
      return { tone: 'danger', head: v.docId, text: ' — 이 문서의 제출 사본 위치를 알 수 없습니다. 작업본을 대신 보여 주지 않습니다.', link: docLink('결재 보기', v.docId) };
    case 'hidden':
      return {
        tone: 'info',
        head: v.docId,
        text: v.live ? '는 결재 중입니다 — 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.' : '는 볼 수 없는 제출본입니다 — 신청자 · 결재선 · 열람 권한이 있는 사람만 볼 수 있습니다.',
        link: null,
      };
    case 'reviewHidden':
      return {
        tone: 'info',
        // 목업 2831 — josa('v' + VER, '은/는') · 확정본이 없으면 ‘보여 줄 내용이 없습니다’(F-614 ④)
        head: `${josaM(`v${v.ver}`, '은/는')} 결재 중`,
        text: `이라 신청자와 결재 담당자만 볼 수 있습니다. ${v.base ? `마지막 확정본 v${v.base}을 조회 전용으로 보여 줍니다.` : '아직 확정본이 없어 보여 줄 내용이 없습니다.'}`,
        link: null,
      };
    case 'review':
      return { tone: 'info', head: `검토 중 · ${v.docId ?? ''}`, text: `${v.step ? ` (${STEP_NAME[v.step]})` : ''} — 확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다.`, link: docLink('결재 보기', v.docId) };
    case 'confirmed':
      return { tone: 'info', head: `v${v.ver} 확정본${v.docId ? ` · ${v.docId}` : ''}`, text: ' — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.', link: v.docHidden ? null : docLink('결재 이력', v.docId) };
    case 'snap':
      return {
        tone: 'info',
        head: `${v.docId} · v${v.ver} ${v.done ? '확정본' : `제출 사본 (${STEP_NAME[v.step]})`}`,
        text: ` — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다.${v.ver !== v.workVer ? ` 지금 작업 버전은 v${v.workVer}입니다.` : ''}`,
        link: v.docHidden ? null : docLink('결재 보기', v.docId),
      };
    default:
      return null;
  }
}

/* ---------- 머리 버튼 ---------- */
export interface ButtonInput {
  access: Access;
  demo: boolean;
  entityCount: number;
  save: ModelSaveState;
  flowbandPrimary: boolean;
  cur: ModelVersionSummary | null;
  view: SnapView;
  /** 검토 중 문서가 내 신청인가 — 모르면 null */
  reviewMine: boolean | null;
  /** 차단 수 — 검증 규칙이 없으면 null */
  block: number | null;
  /** 세션 실시간 잠금 이유(TP2603w-01) — 없으면 null */
  lock?: string | null;
  /** 세션 잠금의 원본 사유 + 버전(host.lockKeyOf — `사유:버전`) — [v<n+1> 작업 시작]이 잠금 사유를 가른다(TPG6F10-R2-01). 없으면 null */
  lockKey?: string | null;
  /** model.edit 판정([v<n+1> 작업 시작]) — 없으면 access */
  edit?: Access;
}
export type ButtonAction = 'check' | 'confirm' | 'withdraw' | 'work' | 'next' | 'none';
export type ButtonView =
  | { kind: 'hidden' }
  | { kind: 'button'; label: string; badge: number | null; primary: boolean; dim: string | null; ariaLabel: string; title: string; action: ButtonAction; href?: string; ver?: number };

const HIDDEN: ButtonView = { kind: 'hidden' };
const dimBtn = (label: string, reason: string, aria: string, title = ''): ButtonView => ({ kind: 'button', label, badge: null, primary: false, dim: reason, ariaLabel: aria, title, action: 'none' });
/**
 * [v<n+1> 작업 시작](D-070 1 · BH-model-060 ~ 062 · 목업 model.html 2857 nextBtn) — 주 버튼, 누르면 modelVersionsStartNext(경로 ver = 보고 있는 확정 버전).
 * 권한은 model.edit(담당 범위): 역할 없음 = 숨김, 담당 밖 · 기한 · 임시 비밀번호 = 흐리게 + 이유. 예시 화면도 흐리게 + 이유.
 * 세션 잠금은 사유로 가른다: 옛 버전이 결재 중 · 확정돼 걸린 잠금(review · confirmed · next)은 다음 버전 시작과 무관해 보지 않고(TPG6F10-R1-01 · D-070 1),
 * 권한 회수(revoked) · 다른 탭 저장(stale-tab) · 영역 없음 · 사유를 모르는 잠금은 흐리게 + 이유(TPG6F10-R2-01 — 목업 2861 liveRoleChanged면 시작 전에 멈춤).
 */
const NEXT_OK_LOCKS: ReadonlySet<string> = new Set<LockReason>(['review', 'confirmed', 'next']);
const lockBlocksNext = (i: ButtonInput): string | null => {
  if (!i.lock) return null;
  const reason = i.lockKey?.split(':')[0] ?? '';
  return NEXT_OK_LOCKS.has(reason) ? null : i.lock;
};
function nextBtn(n: number, i: ButtonInput): ButtonView {
  const a = i.edit ?? i.access;
  if (a.state === 'hidden') return HIDDEN;
  const label = `v${n + 1} 작업 시작`;
  const why = i.demo ? T.nextDemo : a.state === 'dim' ? a.reason : lockBlocksNext(i);
  if (why) return { kind: 'button', label, badge: null, primary: true, dim: why, ariaLabel: `${label} (불가: ${why})`, title: why, action: 'none', ver: n };
  return { kind: 'button', label, badge: null, primary: true, dim: null, ariaLabel: label, title: '', action: 'next', ver: n };
}

export function buttonView(i: ButtonInput): ButtonView {
  const v = i.view;
  if (v.kind === 'snap') {
    // 확정본 사본 — 마지막 확정 문서 그 자체이고 다음 작업 버전이 없으면 [v<n+1> 작업 시작], 더 새 작업 버전이 있으면 [v<n> 작업 버전 열기](063)
    if (v.done && v.workState === 'confirmed' && v.latestDocId === v.docId) return nextBtn(v.ver, i);
    if (v.done && v.ver < v.workVer) return { kind: 'button', label: `v${v.workVer} 작업 버전 열기`, badge: null, primary: false, dim: null, ariaLabel: `v${v.workVer} 작업 버전 열기`, title: '', action: 'work', href: `/model?area=${v.snapshot.meta.areaId}` };
    return HIDDEN;
  }
  // 예시 화면은 회수도 흐리게 + 이유 — 회수 창 · approvalsWithdraw로 가지 않는다(MS-model-4 · TPG6F09-02)
  if (v.kind === 'review') return !i.reviewMine ? HIDDEN : i.demo ? dimBtn('회수', T.withdrawDemo, `회수 (불가: ${T.withdrawDemo})`) : { kind: 'button', label: '회수', badge: null, primary: false, dim: null, ariaLabel: '회수', title: '', action: 'withdraw' };
  if (v.kind === 'confirmed') return nextBtn(v.ver, i);
  if (v.kind !== 'work' || !i.cur || i.cur.state !== 'edit') return HIDDEN;
  // R-17 · D-092 덧붙임 5(F-858): 역할상 신청할 수 없으면(PERMS model.submit 없음) 숨김 — 지금만 못 하는 경우(담당 밖 · 기한 · 임시 비밀번호)는 아래 흐리게 + 이유
  if (i.access.state === 'hidden') return HIDDEN;
  const primary = !i.flowbandPrimary;
  if (i.demo) return dimBtn('확정 신청', T.demo, `확정 신청 (불가: ${T.demo})`);
  if (i.lock) return dimBtn('확정 신청', i.lock, `확정 신청 (불가: ${i.lock})`);
  if (i.access.state === 'dim') return dimBtn('확정 신청', i.access.reason, `확정 신청 (불가: ${i.access.reason})`);
  if (i.cur.freeze?.state === 'frozen') return dimBtn('확정 신청', T.frozen, `확정 신청 (불가: ${T.frozen})`);
  if (i.entityCount === 0) return dimBtn('확정 신청', T.empty, `확정 신청 (불가: ${T.empty})`);
  // BH-model-525: 물리 반영 대기는 보류가 아니라 ‘신청 전 풀 것’에 더한다 — 눌러서 모델 검증(동기화 묶음)으로. 신청 자체는 preSubmit · 서버가 막는다
  const sync = i.save.syncPending ?? 0;
  const hold = holdReason({ ...i.save, syncPending: null });
  if (hold) return dimBtn('확정 신청', hold, `확정 신청 (지금은 보류: ${hold})`, hold);
  const n = (i.block ?? 0) + sync;
  const syncTxt = sync ? `(물리 반영 대기 ${sync}건 포함)` : '';
  if (n > 0)
    return {
      kind: 'button',
      label: '확정 신청',
      badge: n,
      primary,
      dim: null,
      ariaLabel: `확정 신청 — 신청 전 풀 것 ${n}건${syncTxt}, 모델 검증 열기`,
      title: `신청 전에 풀 것 ${n}건${syncTxt} — 눌러서 모델 검증을 엽니다 · 편집과 저장은 막지 않습니다`,
      action: 'check',
    };
  return { kind: 'button', label: '확정 신청', badge: null, primary, dim: null, ariaLabel: '확정 신청', title: '', action: 'confirm' };
}

/* ---------- 검증 패널 [확정 신청 계속](목업 1286 ~ 1291줄) ---------- */
export interface CheckGoInput {
  access: Access;
  block: number | null;
  hold: string | null;
  state: ModelVersionSummary['state'] | null;
  demo: boolean;
  lock?: string | null;
  /** 표준 판정 상태 — pending · failed면 화면의 막음 건수는 이전 판정(참고)이라 가부 · 건수에 쓰지 않는다(TPG6F02-R1-02). 없으면 ready로 본다 */
  judge?: 'ready' | 'pending' | 'failed' | 'off';
  /** 도메인 보안 값을 아직 다 읽지 못함(TP3803-01) — 막음이 이미 있으면 그 건수가 먼저 */
  privacy?: 'pending' | 'failed' | null;
}
export function checkGoView(i: CheckGoInput): { hidden: boolean; label: string; why: string } {
  if (i.judge === 'pending' || i.judge === 'failed') return { hidden: i.access.state === 'hidden', label: '확정 신청 계속', why: T.judgeNone };
  const n = i.block ?? 0;
  const why = n
    ? `막음 ${n}건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다`
    : i.privacy
      ? T.privacyNone
    : i.lock
      ? i.lock
      : i.hold
      ? i.hold
      : i.state === 'review'
        ? T.review
        : i.state === 'confirmed'
          ? T.confirmed
          : i.demo
            ? T.demo
            : i.access.state === 'dim'
              ? i.access.reason
              : '';
  return { hidden: i.access.state === 'hidden', label: n ? `확정 신청 계속 (막음 ${n}건)` : '확정 신청 계속', why };
}

/* ---------- 제출 직전 검사(목업 1504 ~ 1525줄 순서 — 보류 → 차단 → (그사이 저장 = 서버 expectedSeq) → 권한) ---------- */
export type PreSubmit = { ok: true } | { ok: false; text: string; open: 'check' | null };
export function preSubmit(i: { hold: string | null; block: number | null; access: Access; lock?: string | null }): PreSubmit {
  if (i.lock) return { ok: false, text: i.lock, open: null };
  if (i.hold) return { ok: false, text: `확정 신청을 보류했습니다 — ${i.hold}`, open: null };
  if (i.block) return { ok: false, text: reCheck(i.block), open: 'check' };
  if (i.access.state !== 'show') return { ok: false, text: T.noPerm, open: null };
  return { ok: true };
}

/* ---------- 보낼 대상 고정(TP2603-02) ---------- */
export const STALE_TARGET = '작업 버전이 바뀌었습니다 — 최신 상태를 다시 불러온 뒤 신청하세요';
/**
 * 경로(areaId · ver) · expectedRev · expectedSeq가 같은 작업 버전에서 온 값인지 — host.save.serverSeq는 host.ver의 순번이고,
 * expectedRev는 서버 지금 버전(cur)의 rev다. 둘이 같은 edit 버전이 아니면 보내지 않는다.
 */
export function submitTarget(
  host: { areaId: string; ver: number; save: Pick<ModelSaveState, 'serverSeq'> },
  cur: ModelVersionSummary | null,
): { ok: true; areaId: string; ver: number; expectedRev: number; expectedSeq: number } | { ok: false; text: string } {
  if (!cur || cur.state !== 'edit' || cur.ver !== host.ver) return { ok: false, text: STALE_TARGET };
  return { ok: true, areaId: host.areaId, ver: cur.ver, expectedRev: cur.rev, expectedSeq: host.save.serverSeq };
}

/* ---------- 신청 · 회수 결과 ---------- */
export type SubmitOutcome =
  | { kind: 'ok'; text: string; docId: string }
  /** 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내한다. 화면은 보이지 않고 키는 확정(새 키)(TP3003-02) */
  | { kind: 'actor' }
  /** settled = 결과 확정(새 키) · false = 결과 모름(같은 키로 다시 — F-318) */
  | { kind: 'toast'; text: string; action: 'check' | 'reload' | null; items: ModelCheckItem[] | null; refetch: boolean; settled: boolean };

/** 신청 성공 알림(목업 1524줄) — n = 1단계 담당 수(문서 stepApprovers, 모르면 null → ‘담당에게’) */
export function submitOkText(docId: string, n: number | null): string {
  return `확정 신청 ${docId} — 1단계 ${n == null ? '담당에게' : `담당 ${n}명에게`} 알렸습니다. 결재가 끝날 때까지 이 업무 영역은 조회 전용입니다`;
}

/** 결재선 공백(서버 CONFLICT_STATE detail.gaps) — 목업 lineGaps 토스트 ‘<시스템> 모델을 처리할 <단계> 담당자가 없습니다 …’ */
export function gapText(systemName: string, gaps: readonly string[]): string {
  return `${systemName} 모델을 처리할 ${gaps.map((s) => STEP_NAME[s as ApprovalStep] ?? s).join(' · ')} 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요`;
}

/* ---------- 연결된 용어 신청(목업 fillConfirm 517줄 · reqEnded — BH-model-351 · 361) ---------- */
export interface ReqLink {
  /** ‘엔터티.속성’ */
  key: string;
  docId: string;
  /** 엔터티 · 속성 id와 속성 이름(그 문서의 용어 항목 찾기 — 서버 std-judge linkState와 같은 기준) */
  e: string;
  a: string;
  name: string;
}
/** 연결 문서에서 읽은 값 — 단계 · 항목(종류 · 이름 · 상태). 읽지 못했으면 null */
export type ReqDoc = { step: string; items?: ReadonlyArray<{ kind: string; name: string; status?: string }> } | null | undefined;
/** 신청 중 용어로 준수에 들어간 속성(s = req + reqDoc) */
export function reqLinks(items: { entities: ReadonlyArray<{ id: string; name: string; ref?: unknown; attrs: ReadonlyArray<{ id: string; name: string; s?: string; reqDoc?: string }> }> } | null | undefined): ReqLink[] {
  const out: ReqLink[] = [];
  for (const e of items?.entities ?? []) {
    if (e.ref) continue;
    for (const a of e.attrs) if (a.s === 'req' && a.reqDoc) out.push({ key: `${e.name}.${a.name}`, docId: a.reqDoc, e: e.id, a: a.id, name: a.name });
  }
  return out;
}
/**
 * 끝난 용어 신청에 묶여 신청을 막는 속성(‘엔터티.속성(문서 단계)’ — 목업 reqEnded). 서버 std-judge linkState · D-057과 같은 조건(TPG6F02-R1-01):
 * 그 문서에 **이 속성과 이름이 같은 용어(term) 항목**이 확인된 경우에만 그 문서를 막음 근거로 쓴다 — 그 항목이 모두 반려됐거나 문서가 반려 · 회수면 막는다.
 * 그런 항목이 없으면(다른 용어 · 이름 일부와 같은 단어뿐) 연결은 없는 것 — 문서가 끝났어도 원인으로 표시하지 않는다(막을지는 판정의 막음 항목이 정한다).
 * 읽지 못한 문서(열람 불가 · 없음)와 진행 중 문서는 세지 않는다(서버 재검사가 기준).
 */
export function reqEnded(links: readonly ReqLink[], docOf: (docId: string) => ReqDoc): string[] {
  return reqEndedLinks(links, docOf).map((x) => x.text);
}
/** reqEnded와 같은 판정 — 막는 연결(속성 id 포함)과 안내 글 */
export function reqEndedLinks(links: readonly ReqLink[], docOf: (docId: string) => ReqDoc): Array<ReqLink & { text: string }> {
  const out: Array<ReqLink & { text: string }> = [];
  for (const l of links) {
    const d = docOf(l.docId);
    if (!d) continue;
    const hit = (d.items ?? []).filter((x) => x.kind === 'term' && x.name === l.name);
    if (!hit.length) continue;
    const docEnded = d.step === 'rejected' || d.step === 'withdrawn';
    if (!docEnded && !hit.every((x) => x.status === 'rejected')) continue;
    out.push({ ...l, text: `${l.key}(${l.docId} ${STEP_NAME[(docEnded ? d.step : 'rejected') as ApprovalStep] ?? d.step})` });
  }
  return out;
}
/**
 * 막는 판정 항목이 모두 끝난 연결 신청의 그 속성인가(D-091 덧붙임 12 — 그러면 막음 안내 대신 반려·회수 안내가 먼저: 원인이 더 구체적,
 * 목업 model.html 1510 ~ 1517 화면 결과와 같음). 다른 막음이 하나라도 섞이면 false(TPG6F02-R1-07 — 막음 안내 먼저)
 * 막음은 원인(코드)별로 본다(TPG6F35-03): 끝난 신청이 만드는 막음은 표준 판정의 ‘표준이 아닌 속성’(std-judge T-ENDED → comb → attrStd)뿐 —
 * 같은 속성이라도 다른 원인의 막음(중복 물리명 dupCol · 이름 규칙 attrRule …)이 있으면 false(모델 검증 안내 우선).
 */
export function blockOnlyEnded(items: ReadonlyArray<{ lvl: string; code?: string; e?: string | null; ai?: string | null }>, ended: ReadonlyArray<{ e: string; a: string }>): boolean {
  const blk = items.filter((x) => x.lvl === 'block');
  return blk.length > 0 && blk.every((x) => x.code === ENDED_BLOCK_CODE && ended.some((l) => l.e === x.e && l.a === x.ai));
}
/** 끝난 연결 신청이 만드는 막음 코드(rules model-check — 연결이 끝나면 판정 s = comb → attrStd) */
const ENDED_BLOCK_CODE = 'attrStd';
export const reqEndedText = (names: readonly string[]): string =>
  `용어 신청이 반려·회수된 속성 ${names.length}건이 있습니다(${names.join(', ')}) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요`;

/** 같은 버전 중복 신청 문구(목업 — BH-model-358) */
export const dupText = (docId: string | null | undefined): string => (docId ? `이미 진행 중인 확정 신청 ${docId}이 있습니다` : '이미 진행 중인 확정 신청이 있습니다');

/** 서버가 ‘이미 검토 중’(CONFLICT_STATE · not_edit · review)으로 거절했나 — 서버는 문서 번호를 주지 않아 화면이 버전 목록에서 찾는다(BH-model-358) */
export function reviewDupOf(r: PortResult<unknown>): boolean {
  if (r.ok || r.error.code !== 'CONFLICT_STATE') return false;
  const d = r.error.detail as { reason?: unknown; state?: unknown } | undefined;
  return d?.reason === 'not_edit' && d?.state === 'review';
}

export function submitOutcome(r: PortResult<ModelSubmitResult>, o: { systemName?: string } = {}): SubmitOutcome {
  if (r.ok) return { kind: 'ok', docId: r.data.docId, text: submitOkText(r.data.docId, null) };
  // 업무 409(중복 · 낡은 리비전 · 상태)보다 앞에서
  if (actorRefused(r)) return { kind: 'actor' };
  const e = r.error;
  const toast = (text: string, o: Partial<Extract<SubmitOutcome, { kind: 'toast' }>> = {}): SubmitOutcome => ({ kind: 'toast', text, action: null, items: null, refetch: false, settled: true, ...o });
  if (r.status === 0 || r.status >= 500) return toast(failureSentence('확정 신청하지 않았습니다', r.status >= 500 && r.status !== 503 ? undefined : r.status === 503 ? e : undefined), { settled: false });
  if (e.code === 'VALIDATION_MODEL_CHECK') {
    const items = checkItemsOf(e) ?? [];
    const block = (e.detail as { block?: number } | undefined)?.block ?? items.filter((x) => x.lvl === 'block').length;
    return toast(reCheck(block), { action: 'check', items });
  }
  if (e.code === 'CONFLICT_DUPLICATE') {
    // TPG6F02-05(F-318): 처리 중 = 결과 모름 — 같은 본문 · 같은 키를 들고 다시 / 키 재사용 = 새 키 / 그 밖 = 이미 진행 중인 신청
    const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
    if (reason === 'idempotency_in_progress') return toast(T.inProgress, { settled: false });
    if (reason === 'idempotency_key_reused') return toast(T.keyReused);
    const id = (e.detail as { docId?: unknown } | undefined)?.docId;
    return toast(dupText(typeof id === 'string' ? id : null), { refetch: true });
  }
  if (e.code === 'CONFLICT_STALE_REVISION') return toast(T.stale, { action: 'reload', refetch: true });
  const gaps = (e.detail as { gaps?: unknown } | undefined)?.gaps;
  if (e.code === 'CONFLICT_STATE' && Array.isArray(gaps) && gaps.length && o.systemName) return toast(gapText(o.systemName, gaps.map(String)));
  if (e.code === 'CONFLICT_FROZEN' || e.code === 'CONFLICT_STATE') return toast(e.message, { refetch: true });
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return toast(formatMessage('error.permission.changed'), { refetch: true });
  if (r.status === 403) return toast(T.noPerm, { refetch: true });
  return toast(e.message.split(/\.\s+/).length >= 3 ? e.message : failureSentence('확정 신청하지 않았습니다', e));
}

/**
 * [v<n+1> 작업 시작] 결과(목업 model.html 2863 flash) — 만듦 = 성공 ‘v<n> 작업 버전을 시작했습니다 …’, 이미 있음 = 안내 ‘이미 v<n> 작업 버전이 시작돼 있습니다 …’,
 * 둘 다 그 영역 작업본으로 옮긴다(go). 409 stale(다른 탭에서 더 새 버전 — detail.ver = 최신)은 목업 startNextVersion { ok: false, ver }처럼 ‘이미 v<최신> …’ 안내 후 옮긴다(TPG6F10-R1-03).
 * 그 밖의 실패는 이유를 알리고 옮기지 않는다 — 결과를 모름(네트워크 · 5xx)이면 settled false(같은 키로 다시).
 */
/** quiet = 행위자 거절 — 셸이 안내하므로 화면은 글을 보이지 않는다(TP3003-02) */
export type NextOutcome = { ok: true; go: true; type: 'success' | 'info'; text: string } | { ok: false; go: boolean; type: 'danger' | 'info'; text: string; settled: boolean; refetch: boolean; quiet?: true };
export function nextOutcome(r: PortResult<ModelNextVersionResult>, from: number): NextOutcome {
  if (r.ok) {
    return r.data.created
      ? { ok: true, go: true, type: 'success', text: `v${r.data.ver} 작업 버전을 시작했습니다 — v${from} 확정본을 기준으로 변경을 기록합니다` }
      : { ok: true, go: true, type: 'info', text: `이미 v${r.data.ver} 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다` };
  }
  const no = (text: string, o: { settled?: boolean; refetch?: boolean; type?: 'danger' | 'info' } = {}): NextOutcome => ({ ok: false, go: false, type: o.type ?? 'danger', text, settled: o.settled ?? true, refetch: o.refetch ?? false });
  if (actorRefused(r)) return { ok: false, go: false, type: 'danger', text: '', settled: true, refetch: false, quiet: true };
  const e = r.error;
  if (r.status === 0 || r.status >= 500) return no(failureSentence('작업 버전을 시작하지 않았습니다', r.status === 503 ? e : undefined), { settled: false });
  const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
  if (e.code === 'CONFLICT_DUPLICATE' && reason === 'idempotency_in_progress') return no('작업 버전 시작을 처리하는 중입니다 — 잠시 뒤 다시 누르세요', { settled: false, type: 'info' });
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return no(formatMessage('error.permission.changed'), { refetch: true });
  if (r.status === 403) return no(e.code === 'FORBIDDEN_SCOPE' ? T.nextOutOfScope : T.nextNoPerm, { refetch: true });
  const latest = (e.detail as { ver?: unknown } | undefined)?.ver;
  if (e.code === 'CONFLICT_STATE' && reason === 'stale' && typeof latest === 'number')
    return { ok: false, go: true, type: 'info', text: `이미 v${latest} 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다`, settled: true, refetch: true };
  if (r.status === 404 || e.code === 'CONFLICT_STATE') return no(T.nextState, { refetch: true });
  return no(e.message.split(/\.\s+/).length >= 3 ? e.message : failureSentence('작업 버전을 시작하지 않았습니다', e));
}

export function withdrawOutcome(r: { ok: boolean; status: number; error?: { code: string; message: string } }, docId: string): { ok: boolean; text: string; quiet?: true } {
  if (r.ok) return { ok: true, text: `${docId} 확정 신청을 회수했습니다 — 다시 편집할 수 있습니다` };
  // 행위자 거절은 ‘회수할 수 없음’(409)이 아니다 — 셸이 안내(TP3003-02)
  if (actorRefused(r)) return { ok: false, text: '', quiet: true };
  if (r.error?.code === 'FORBIDDEN_STALE_PERMISSION') return { ok: false, text: formatMessage('error.permission.changed') };
  if (r.status === 404 || r.status === 409 || r.status === 403) return { ok: false, text: T.notWithdrawable };
  return { ok: false, text: failureSentence('회수하지 않았습니다') };
}
