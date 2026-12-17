/**
 * 시스템 상태(SC-OPS) 표시 글 — 순수 함수(목업 ops-status.html render의 글자 그대로). 판정은 @neodb/rules(opsTiles · opsBanner), 글 조각은 @neodb/domain(ops*Text · OPS_TEXT).
 */
import {
  OPS_BACKUP_KIND_NAME, OPS_FRESHNESS_NAME, OPS_FRESHNESS_TIP, OPS_RECOVER_WHY_TIP, OPS_TEXT, ROLE_NAME, opsAgoText, opsAtText, opsBytesText,
  type OpsAlert, type OpsBackup, type OpsFreshness, type OpsJob, type OpsLevel, type Role,
} from '@neodb/domain';

/** 상태 점 이름(목업 ST) */
export const LEVEL_NAME: Readonly<Record<OpsLevel, string>> = { ok: '정상', warn: '주의', fail: '장애', unk: OPS_TEXT.unknown };
/** 알림 수준 배지 색(목업 BADGE) */
export const LEVEL_BADGE: Readonly<Record<OpsLevel, string>> = { ok: 'b-success', warn: 'b-warning', fail: 'b-danger', unk: '' };

/** 신선도 배지(목업 fresh()) — fresh면 없음. 오래됨 주황 · 측정 안 됨 회색 · 읽기 실패 빨강 */
export function freshBadge(f: OpsFreshness): { text: string; tip: string; cls: string } | null {
  if (f === 'fresh') return null;
  return { text: OPS_FRESHNESS_NAME[f], tip: OPS_FRESHNESS_TIP[f], cls: f === 'stale' ? 'badge b-warning' : f === 'error' ? 'badge b-danger' : 'badge' };
}

/** 받는 사람 — 역할 이름을 ‘ · ’로(목업 ‘Admin · 기관 담당자’) */
export const alertToText = (to: readonly Role[]): string => to.map((r) => ROLE_NAME[r] ?? r).join(' · ');

/** ISO → KST ‘HH:MM’ */
export const hhmmOf = (iso: string): string => opsAtText(iso).slice(6);

/** 조치 칸 — 확인한 알림은 ‘{이름} · HH:MM 확인함’ */
export const ackedText = (a: OpsAlert): string | null => (a.ack ? OPS_TEXT.ackedBy(a.ack.byName, hhmmOf(a.ack.at)) : null);

/** 경과 분(now 기준) */
export const minutesAgo = (iso: string, now: number): number => Math.floor((now - new Date(iso).getTime()) / 60_000);

/** 백업 카드 kv(목업 os-bk) — 복구 가능 시점은 확인된 경우만 시각, 아니면 ‘확인 안 됨’ + 이유 툴팁(§8.10 T-06) */
export interface BackupView {
  last: string;
  wal: string;
  point: string | null;
  pointTip: string;
  restore: string | null;
  space: string | null;
}
export function backupView(b: OpsBackup, now: number): BackupView {
  const kind = b.lastOkKind ? OPS_BACKUP_KIND_NAME[b.lastOkKind] : null;
  return {
    last: b.lastOkAt ? `${opsAtText(b.lastOkAt)}${kind ? ` (${kind})` : ''}` : OPS_TEXT.unknown,
    wal: b.walLevel === 'unk' || b.walLastAt == null ? OPS_TEXT.unknown : `마지막 보관 ${opsAgoText(minutesAgo(b.walLastAt, now))}`,
    point: b.recoverPoint && b.recoverWhy === 'verified' ? `${opsAtText(b.recoverPoint)} 까지` : null,
    pointTip: OPS_RECOVER_WHY_TIP[b.recoverWhy] || OPS_RECOVER_WHY_TIP['not-tested'],
    restore: b.restoreTestAt ? `${opsAtText(b.restoreTestAt)} 복구 시험 통과` : null,
    space: b.repoFreeBytes == null ? null : `${opsBytesText(b.repoFreeBytes)} 남음${b.repoFreePct == null ? '' : ` (${b.repoFreePct}%)`}`,
  };
}

/** 정기 작업 마지막 결과 — 시각 · 메모, 확인 안 되면 ‘—’(목업 jobs) */
export function jobResultText(j: OpsJob): string {
  if (j.at == null) return '—';
  return j.note ? `${opsAtText(j.at)} · ${j.note}` : opsAtText(j.at);
}

/** 사용률 막대 색(목업 os-meter — 70 주황 · 80 빨강) */
export const meterCls = (pct: number): string => (pct >= 80 ? 'f' : pct >= 70 ? 'w' : '');
/** 1시간 내 재시작 칸(목업 — 3번 초과 빨강 · 1 ~ 3 주황 · 0 흐림) */
export const restartCls = (n: number): string => (n > 3 ? 'os-n f' : n ? 'os-n w' : 'muted');
