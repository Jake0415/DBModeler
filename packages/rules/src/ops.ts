/**
 * SC-OPS 시스템 상태 판정(T-P6-102) — 순수 함수(DB · DOM 없음, 시각은 now로 받는다).
 * 기준: docs/arch/04-ops-self-check-plan.md §8(앞 절보다 우선) · §3.5 · 목업 ops-status.html render(요약 칸 · 배너) · BH-ops-status-*.
 *
 * 쓰는 곳: worker(201) — 점검 결과 → 화면 수준(ops*Level) · 알림 전이(opsAlertStep — 정기 작업은 opsJobAlertInput을 넣는다, T-09) · 받는 사람(opsRecipients).
 *          api(201)    — 권한(canSeeOps) · 카드별 신선도(opsFreshness — 요청 때 판단, §8.6 → OpsStatus.cards) · 복구 가능 시점(opsRecoverPoint) · 확인 막기(opsAckGate).
 *          web(401)    — 요약 칸(opsTiles) · 배너(opsBanner).
 *
 * 알림 전이표(§8.7):
 *   현재          | 점검 결과             | 다음                        | 사건
 *   (없음)        | fail 2회 연속         | 열림(fail)                  | open — 처음 1회
 *   (없음)        | warn                  | 열림(warn)                  | open — 처음 1회(앱만)
 *   열림(warn)    | fail                  | 열림(fail, 같은 발생)       | raise — 수준 상승 1회
 *   열림          | ok 3회 연속(15분)     | 해결(행은 resolved로 남음)  | resolve — 해결됨 1회
 *   열림          | stale · unk           | 그대로                      | 없음(점검 멈춤은 checks.stale 알림이 따로)
 *   열림          | 계속(warn · fail)     | 그대로                      | 마지막 통지 + 24시간마다 renotify(확인했으면 멈춤)
 *   해결          | 다시 fail             | 새 발생 — (없음)과 같은 규칙 | open
 */
import {
  OPS_CARD_KEYS, OPS_CARD_NAME, OPS_FRESHNESS_NAME, OPS_LIMITS, OPS_OWNER_ALSO, OPS_TEXT, OPS_THRESHOLDS, opsAgoText, opsAtText, opsDaysLeftText, opsUsageText,
  type Actor, type ErrorCode, type OpsAck, type OpsAlertLevel, type OpsAlertState, type OpsCard, type OpsCardKey, type OpsCheckKey, type OpsFreshness, type OpsJobResult, type OpsLevel,
  type OpsQueue, type OpsRecoverWhy, type OpsStatus, type Role,
} from '@neodb/domain';
import { canUser, expired, type RulesCtx } from './access.js';
import type { PermId } from './perms.js';

/** 시스템 상태를 보고 · 알림을 확인하는 권한 — settings(Admin). 목업 can('settings') · 04 §3.7. 새 권한을 만들지 않는다(PERMS 그대로) */
export const OPS_PERM: PermId = 'settings';
export const canSeeOps = (ctx: RulesCtx, u: Actor | undefined): boolean => canUser(ctx, u, OPS_PERM);

const iso = (t: Date | string) => (typeof t === 'string' ? new Date(t) : t).getTime();
const minutesSince = (t: Date | string, now: Date) => (now.getTime() - iso(t)) / 60_000;

/** 신선도(§8.6) — 기본 15분, 호스트 요약은 staleMin = OPS_LIMITS.hostSummaryStaleMin(60) */
export function opsFreshness(at: Date | string | null, now: Date, opts: { readFailed?: boolean; staleMin?: number } = {}): OpsFreshness {
  if (opts.readFailed) return 'error';
  if (at == null) return 'none';
  return minutesSince(at, now) > (opts.staleMin ?? OPS_LIMITS.staleMin) ? 'stale' : 'fresh';
}

const T = OPS_THRESHOLDS;
const hi = (v: number, w: number, f: number): OpsLevel => (v >= f ? 'fail' : v >= w ? 'warn' : 'ok');

export const opsDiskLevel = (pct: number | null): OpsLevel => (pct == null ? 'unk' : hi(pct, T.disk.warn, T.disk.fail));
export const opsCertLevel = (daysLeft: number | null): OpsLevel =>
  daysLeft == null ? 'unk' : daysLeft <= T.certDays.fail ? 'fail' : daysLeft <= T.certDays.warn ? 'warn' : 'ok';
export const opsQueueLevel = (q: OpsQueue | null): OpsLevel =>
  !q ? 'unk' : q.fail24 >= T.queue.fail24Fail ? 'fail' : q.fail24 >= T.queue.fail24Warn || q.wait > T.queue.waitWarn ? 'warn' : 'ok';
export const opsRestartLevel = (n: number): OpsLevel => hi(n, T.restarts1h.warn, T.restarts1h.fail);
export const opsDbConnLevel = (used: number | null, max: number | null): OpsLevel => (used == null || !max ? 'unk' : hi((used / max) * 100, T.dbConnPct.warn, T.dbConnPct.fail));
export const opsClockLevel = (driftMs: number | null): OpsLevel => (driftMs == null ? 'unk' : hi(Math.abs(driftMs), T.clockMs.warn, T.clockMs.fail));
/** WAL — 마지막 보관이 10분 넘게 없으면 장애(§8.4 RPO 15분 예산, 무트래픽에도 5분마다 전환) */
export const opsWalLevel = (lastAt: Date | string | null, now: Date): OpsLevel => (lastAt == null ? 'unk' : minutesSince(lastAt, now) > T.walMin ? 'fail' : 'ok');
/** 백업 — 마지막 시도 실패 또는 마지막 성공이 26시간 넘음 → 장애(§3.4 · §8.4 ①), 기록 없음 → 확인 안 됨 */
export function opsBackupLevel(b: { lastOkAt: Date | string | null; lastTryOk: boolean | null }, now: Date): OpsLevel {
  if (b.lastOkAt == null && b.lastTryOk == null) return 'unk';
  if (b.lastTryOk === false) return 'fail';
  return b.lastOkAt == null || minutesSince(b.lastOkAt, now) > T.backupOkHours * 60 ? 'fail' : 'ok';
}
/**
 * 정기 작업(jobs.*) — 기준 주기 × 2 넘게 성공 없음 · 재시도 소진(fail) · 예약 누락(missed) → 장애, 다시 시도 중(retry) · 강제 종료(killed) → 주의(목업 ‘1건 다시 시도’),
 * 기록 없음 → 확인 안 됨(§3.5 · §8.10 T-09 ‘소진과 누락만 알림’). lastResult = 가장 최근 실행의 결과
 */
export function opsJobLevel(j: { everyMin: number; lastOkAt: Date | string | null; lastResult: OpsJobResult | null }, now: Date): OpsLevel {
  if (j.lastOkAt == null && j.lastResult == null) return 'unk';
  if (j.lastResult === 'fail' || j.lastResult === 'missed') return 'fail';
  if (j.lastOkAt == null || minutesSince(j.lastOkAt, now) > j.everyMin * 2) return 'fail';
  return j.lastResult === 'retry' || j.lastResult === 'killed' ? 'warn' : 'ok';
}

/**
 * 정기 작업의 **알림 전이 입력**(opsAlertStep에 넣는 값) — 화면 수준(opsJobLevel)과 따로(§8.10 T-09 ‘소진과 누락만 알림’, 리뷰 TP6102-03).
 *   재시도 소진(fail) · 예약 누락(missed) → fail. 주기 × 2 넘게 성공이 없는데 마지막 실행이 재시도 · 실행 중이 아니면(예약이 기록 없이 빠짐) → 누락과 같게 fail.
 *   재시도 중(retry) · 실행 중(running) · 재시도 성공(ok) → ok(알림 없음 — 화면은 주의로 보일 수 있다).
 *   강제 종료(killed) — 재시도가 남았으면(retryExhausted 없음 · false) 재시도 중과 같이 ok(성공 이력이 없거나 오래돼도 알림 없음, 리뷰 TP6102-RR1-02),
 *   재시도까지 소진됐으면(retryExhausted = true — worker가 attempt와 최대 재시도 수로 정한다) 소진과 같이 fail. retryExhausted는 killed에만 쓴다.
 *   기록 없음 → unk(전이 없음).
 * worker(201)는 jobs.* 키에 opsJobLevel이 아니라 이 값을 opsAlertStep에 넣는다 — warn을 넣지 않으므로 재시도 중에 알림이 열리지 않는다.
 */
export function opsJobAlertInput(
  j: { everyMin: number; lastOkAt: Date | string | null; lastResult: OpsJobResult | null; retryExhausted?: boolean },
  now: Date,
): 'ok' | 'fail' | 'unk' {
  if (j.lastOkAt == null && j.lastResult == null) return 'unk';
  if (j.lastResult === 'fail' || j.lastResult === 'missed') return 'fail';
  if (j.lastResult === 'killed') return j.retryExhausted === true ? 'fail' : 'ok';
  if (j.lastResult === 'retry' || j.lastResult === 'running') return 'ok';
  return j.lastOkAt == null || minutesSince(j.lastOkAt, now) > j.everyMin * 2 ? 'fail' : 'ok';
}

/**
 * 복구 가능 시점(§8.4 ③ · §8.10 T-06, 리뷰 TP6102-04) — 복구 시험으로 확인된 시각(testedPoint = ops.backup_runs restore-test ok의 recover_point)은
 * WAL 보관이 정상(ok)일 때만 보여 준다. WAL 보관이 끊기면(fail) 과거 복구 시험이 성공했어도 null + wal-fail, 상태를 모르면(unk 등) null + wal-unk.
 * 상태 API(201)는 OpsBackup.recoverPoint · recoverWhy를 이 함수로만 채운다.
 */
export function opsRecoverPoint(i: { testedPoint: string | null; walLevel: OpsLevel }): { recoverPoint: string | null; recoverWhy: OpsRecoverWhy } {
  if (i.walLevel === 'fail') return { recoverPoint: null, recoverWhy: 'wal-fail' };
  if (i.walLevel !== 'ok') return { recoverPoint: null, recoverWhy: 'wal-unk' };
  if (i.testedPoint == null) return { recoverPoint: null, recoverWhy: 'not-tested' };
  return { recoverPoint: i.testedPoint, recoverWhy: 'verified' };
}

/** 요약 칸(목업 os-sum 5칸 — 순서 · 글 그대로). fresh = 이 칸이 보는 카드의 신선도(화면은 fresh가 아니면 배지 · 툴팁, OPS_FRESHNESS_NAME · TIP) */
export interface OpsTile { key: 'svc' | 'backup' | 'disk' | 'queue' | 'cert'; label: string; level: OpsLevel; value: string; sub: string; fresh: OpsFreshness }

/** 칸 → 카드(인증서 칸은 ‘인증서 · 시각 · 버전’ 카드) */
const TILE_CARD: Readonly<Record<OpsTile['key'], OpsCardKey>> = { svc: 'svc', backup: 'backup', disk: 'disk', queue: 'queue', cert: 'etc' };

/**
 * 카드 신선도를 칸에 반영(§8.6 · BH-ops-status-022 · 027 · 029, 리뷰 TP6102-02) — 오래된 정상값을 보여 주지 않는다.
 *   fresh → 그대로. stale → 수준은 확인 안 됨(마지막 값이 장애였으면 장애 그대로 — 나쁜 소식은 낮추지 않음), 값은 마지막 값, 아래 글 ‘오래됨 · 마지막 확인 {시각}’.
 *   none · error → 값이 없다: 확인 안 됨 · ‘—’ · ‘측정 안 됨’ · ‘읽기 실패’.
 */
function withFresh(t: Omit<OpsTile, 'fresh'>, card: OpsCard): OpsTile {
  if (card.fresh === 'fresh') return { ...t, fresh: 'fresh' };
  if (card.fresh === 'stale') {
    return { ...t, level: t.level === 'fail' ? 'fail' : 'unk', sub: `${OPS_FRESHNESS_NAME.stale} · ${OPS_TEXT.lastChecked(opsAtText(card.at))}`, fresh: 'stale' };
  }
  return { ...t, level: 'unk', value: '—', sub: OPS_FRESHNESS_NAME[card.fresh], fresh: card.fresh };
}

export function opsTiles(s: OpsStatus, now: Date): OpsTile[] {
  const bad = s.services.filter((r) => r.level !== 'ok');
  const svcLevel: OpsLevel = bad.some((r) => r.level === 'fail') ? 'fail' : bad.length ? 'unk' : 'ok';
  const b = s.backup;
  const bkLevel: OpsLevel = b.level === 'fail' || b.walLevel === 'fail' ? 'fail' : b.walLevel === 'unk' ? 'unk' : 'ok';
  const walAgo = b.walLastAt == null ? OPS_TEXT.unknown : opsAgoText(Math.floor(minutesSince(b.walLastAt, now)));
  const data = s.disk?.find((d) => d.key === 'data') ?? null;
  const raw: Array<Omit<OpsTile, 'fresh'>> = [
    { key: 'svc', label: OPS_TEXT.tile.svc, level: svcLevel, value: `${s.services.length - bad.length} / ${s.services.length}`, sub: bad.length ? OPS_TEXT.svcBad(bad.map((r) => r.name)) : OPS_TEXT.svcAll },
    { key: 'backup', label: OPS_TEXT.tile.backup, level: bkLevel, value: opsAtText(b.lastOkAt), sub: OPS_TEXT.backupSub(walAgo) },
    data
      ? { key: 'disk', label: OPS_TEXT.tile.disk, level: opsDiskLevel(data.pct), value: `${data.pct}%`, sub: OPS_TEXT.diskSub(opsUsageText(data.usedBytes, data.totalBytes)) }
      : { key: 'disk', label: OPS_TEXT.tile.disk, level: 'unk', value: '—', sub: OPS_TEXT.unknown },
    s.queue
      ? { key: 'queue', label: OPS_TEXT.tile.queue, level: opsQueueLevel(s.queue), value: `${s.queue.wait}건`, sub: OPS_TEXT.queueSub(s.queue.run, s.queue.fail24) }
      : { key: 'queue', label: OPS_TEXT.tile.queue, level: 'unk', value: '—', sub: OPS_TEXT.unknown },
    s.cert.until != null && s.cert.daysLeft != null
      ? { key: 'cert', label: OPS_TEXT.tile.cert, level: s.cert.level, value: opsDaysLeftText(s.cert.daysLeft), sub: OPS_TEXT.certSub(s.cert.until) }
      : { key: 'cert', label: OPS_TEXT.tile.cert, level: 'unk', value: '—', sub: OPS_TEXT.unknown },
  ];
  return raw.map((t) => withFresh(t, s.cards[TILE_CARD[t.key]]));
}

/**
 * 맨 위 배너(목업 bn) — 점검 전체가 신선하지 않음(오래됨 · 측정 안 됨 · 읽기 실패 — 글이 서로 다르다) > 장애 알림 > 주의 알림 > 일부 카드가 신선하지 않음 > 정상.
 * fresh = 배너를 정한 신선도(일부 카드면 그 카드들 가운데 가장 나쁜 것 — 읽기 실패 > 측정 안 됨 > 오래됨). 리뷰 TP6102-02.
 */
export interface OpsBanner { level: OpsLevel; tone: 'success' | 'warning' | 'danger'; fresh: OpsFreshness; title: string; sub: string }

const FRESH_RANK: Readonly<Record<OpsFreshness, number>> = { fresh: 0, stale: 1, none: 2, error: 3 };

export function opsBanner(s: OpsStatus): OpsBanner {
  if (s.fresh === 'stale') return { level: 'unk', tone: 'warning', fresh: 'stale', ...OPS_TEXT.banner.unk(s.at ? opsAtText(s.at).slice(6) : '—') };
  if (s.fresh === 'none') return { level: 'unk', tone: 'warning', fresh: 'none', ...OPS_TEXT.banner.none };
  if (s.fresh === 'error') return { level: 'unk', tone: 'warning', fresh: 'error', ...OPS_TEXT.banner.error };
  const nFail = s.alerts.filter((a) => a.level === 'fail').length;
  if (nFail) return { level: 'fail', tone: 'danger', fresh: 'fresh', ...OPS_TEXT.banner.fail(nFail) };
  if (s.alerts.length) return { level: 'warn', tone: 'warning', fresh: 'fresh', ...OPS_TEXT.banner.warn(s.alerts.length) };
  const notFresh = OPS_CARD_KEYS.filter((k) => s.cards[k].fresh !== 'fresh');
  if (notFresh.length) {
    const worst = notFresh.map((k) => s.cards[k].fresh).reduce((a, f) => (FRESH_RANK[f] > FRESH_RANK[a] ? f : a), 'stale' as OpsFreshness);
    return { level: 'unk', tone: 'warning', fresh: worst, ...OPS_TEXT.banner.partial(notFresh.map((k) => OPS_CARD_NAME[k])) };
  }
  return { level: 'ok', tone: 'success', fresh: 'fresh', ...OPS_TEXT.banner.ok(opsAtText(s.at)) };
}

/** 알림 추적 상태 — open = 열린 발생(ops.alerts 열린 행), failStreak = 열리기 전 fail 연속(ops.checks.fail_streak) */
export interface OpsAlertTrack {
  open: { level: OpsAlertLevel; okStreak: number; notifiedAt: string; acked: boolean } | null;
  failStreak: number;
}
export type OpsAlertEvent = 'open' | 'raise' | 'resolve' | 'renotify';

/** 알림 전이(§8.7, 위 표). result = 이번 점검 수준(stale = 값이 오래됨) */
export function opsAlertStep(t: OpsAlertTrack, result: OpsLevel | 'stale', now: Date): { next: OpsAlertTrack; event: OpsAlertEvent | null } {
  const at = now.toISOString();
  if (result === 'stale' || result === 'unk') return { next: t, event: null };
  const o = t.open;
  if (!o) {
    if (result === 'ok') return { next: { open: null, failStreak: 0 }, event: null };
    if (result === 'warn') return { next: { open: { level: 'warn', okStreak: 0, notifiedAt: at, acked: false }, failStreak: 0 }, event: 'open' };
    const streak = t.failStreak + 1;
    if (streak < OPS_LIMITS.failToOpen) return { next: { open: null, failStreak: streak }, event: null };
    return { next: { open: { level: 'fail', okStreak: 0, notifiedAt: at, acked: false }, failStreak: 0 }, event: 'open' };
  }
  if (result === 'ok') {
    const ok = o.okStreak + 1;
    if (ok >= OPS_LIMITS.okToResolve) return { next: { open: null, failStreak: 0 }, event: 'resolve' };
    return { next: { open: { ...o, okStreak: ok }, failStreak: 0 }, event: null };
  }
  if (result === 'fail' && o.level === 'warn') return { next: { open: { ...o, level: 'fail', okStreak: 0, notifiedAt: at }, failStreak: 0 }, event: 'raise' };
  const due = !o.acked && iso(now) - iso(o.notifiedAt) >= OPS_LIMITS.renotifyHours * 3600_000;
  return { next: { open: { ...o, okStreak: 0, ...(due ? { notifiedAt: at } : {}) }, failStreak: 0 }, event: due ? 'renotify' : null };
}

/** 알림 확인(ACK) 막는 이유 — 순서대로 본다. 이미 확인한 알림을 다시 확인하지 않는다(화면은 버튼 대신 ‘… 확인함’) */
export type OpsAckDenyReason = 'no_perm' | 'not_found' | 'resolved' | 'acked';
export interface OpsAckDeny { reason: OpsAckDenyReason; code: ErrorCode }
export const OPS_ACK_DENY: Readonly<Record<OpsAckDenyReason, OpsAckDeny>> = Object.freeze({
  no_perm: { reason: 'no_perm', code: 'FORBIDDEN' },
  not_found: { reason: 'not_found', code: 'NOT_FOUND' },
  resolved: { reason: 'resolved', code: 'CONFLICT_STATE' },
  acked: { reason: 'acked', code: 'CONFLICT_STATE' },
});
export function opsAckGate(i: { canManage: boolean; alert: { state: OpsAlertState; ack: OpsAck | null } | null }): OpsAckDeny | null {
  if (!i.canManage) return OPS_ACK_DENY.no_perm;
  if (!i.alert) return OPS_ACK_DENY.not_found;
  if (i.alert.state !== 'open') return OPS_ACK_DENY.resolved;
  if (i.alert.ack) return OPS_ACK_DENY.acked;
  return null;
}

/**
 * 받는 사람(§3.6 · §8.7) — 발송 때마다 다시 검사. Admin = settings 권한(사용 중 · 기한 안).
 * 기관 담당자(owner)는 OPS_OWNER_ALSO의 키 · 수준부터 함께 받고, Admin이 없으면 대신 받는다 — 기관 담당자에게는 **제한 문구**(무엇이 · 누구에게 연락, 서버 경로 · 오류 원문 없음 → limited).
 * 둘 다 없으면 hold(‘수신자 없음 보류’ — CLI 표시, 적격자가 생기면 열린 알림을 넘겨 줌).
 */
export interface OpsRecipients { to: Role[]; userIds: string[]; limited: string[]; hold: boolean }

const levelRank: Readonly<Record<OpsAlertLevel, number>> = { warn: 1, fail: 2 };

export function opsRecipients(ctx: RulesCtx, key: OpsCheckKey, level: OpsAlertLevel): OpsRecipients {
  const admins = ctx.users.filter((u) => canSeeOps(ctx, u)).map((u) => u.id);
  const owners = ctx.users.filter((u) => u.roles.includes('owner') && u.status !== 'stopped' && !expired(u, ctx.today) && !admins.includes(u.id)).map((u) => u.id);
  const min = OPS_OWNER_ALSO[key];
  const ownerToo = min != null && levelRank[level] >= levelRank[min] && owners.length > 0;
  if (admins.length) return { to: ownerToo ? ['admin', 'owner'] : ['admin'], userIds: admins, limited: ownerToo ? owners : [], hold: false };
  if (owners.length) return { to: ['owner'], userIds: [], limited: owners, hold: false };
  return { to: [], userIds: [], limited: [], hold: true };
}
