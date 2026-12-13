// 만료 정기 작업(T-P4-303 · 계약 T-P4-301 domain expiry.ts) — 목업 ops-status.html 113줄 ‘사용 기한 만료 처리 매일 00:05’ · ‘관리 변경 확인 7일 만료 매시 정각’.
// - iam.users_expire: 사용 기한이 지난 계정 → 처리 표시(expired_at) + sess_rev + 1 + NOTIFY(iam_sess_rev — api가 세션 회수) + 세션 행 삭제 + 감사 ‘사용 기한 만료’.
//   날짜 비교는 domain USERS_EXPIRE_WHERE 한 곳(문서 · 스키마 주석 · 통합 시험과 같은 식). 멱등: 처음 1건 · 같은 날 다시 0건 · 기한을 늘렸다 다시 지나면 1건.
// - org.admin_requests_expire: 확인 기한이 지난 대기 요청 → expired(rules adminRequestNext expire) + 감사 + 신청자 알림.
// - iam.delegations_end: 위임 기간 끝 — 위임 표(T-P4-201 iam.delegations)가 아직 없어 자리만(표가 없으면 0건).
// - iam.expiry_notice: 사용 기한 끝 예정 알림(domain EXPIRY_NOTICE_DAYS 30 · 7 · 1일 앞) — 같은 사람 · 같은 기한 · 같은 단계는 한 번(알림 업무 키).
// 시각은 주입한 시계(now) — 시험은 시계를 앞당긴다(운영 경로에 시험용 엔드포인트를 만들지 않는다).
import { and, eq, lte, sql } from 'drizzle-orm';
import { insertAudit, schema, writeNotifications, type Db, type DbTx } from '@neodb/db';
import {
  EXPIRY_JOB_CRONS, EXPIRY_JOBS, EXPIRY_NOTICE_DAYS, SESS_REV_CHANNEL, USER_EXPIRED_AUDIT_ACT, USERS_EXPIRE_WHERE, kstDate,
  type ExpiryJobName, type ExpiryJobResult,
} from '@neodb/domain';
import { adminRequestNext, finishNotices, type NotifyDraft } from '@neodb/rules';
import { loadNotifyCtx, loadPrefs } from '../notify/context.js';
import type { Logger } from '../log.js';
import { defineJob, type JobDefinition } from './registry.js';

type Now = () => Date;
const AR = schema.adminRequests;

/** 관리 변경 요청 자동 취소 감사 동작 이름 — apps/api org-store.ts expireAdminRequestRow(api 늦은 만료 — TP4303-03)와 같은 감사 · 알림 모양. 먼저 확정한 쪽만 남긴다(wait일 때만 갱신) */
export const ADMIN_REQUEST_EXPIRED_AUDIT_ACT = '관리 변경 확인 자동 취소';
/** 관리 변경 요청 화면 주소(apps/api org-store adminRequestHref와 같은 모양) */
export const adminRequestHref = (no: string): string => `/approvals?box=confirm&ar=${encodeURIComponent(no)}`;

/** USERS_EXPIRE_WHERE의 $1(오늘 KST)을 매개변수로 — 식 문자열은 계약 한 곳 그대로 쓴다 */
const usersExpireWhere = (today: string) => sql.join(USERS_EXPIRE_WHERE.split('$1').map((p) => sql.raw(p)), sql`${today}`);

/** 사용 기한 만료 — 처리한 계정 수 */
export async function expireUsers(db: Db, now: Date): Promise<number> {
  const today = kstDate(now);
  return db.transaction(async (tx) => {
    // UPDATE의 조건은 행을 잠근 뒤 다시 본다 — 그사이 api가 기한을 늘렸거나 다른 실행이 먼저 처리했으면 0행(멱등 · 겹친 실행 안전)
    const rows = (await tx.execute(sql`update iam.users set expired_at = ${now.toISOString()}::timestamptz, sess_rev = sess_rev + 1
      where ${usersExpireWhere(today)} returning id, name, sess_rev, until::text as until`)).rows as Array<{ id: string; name: string; sess_rev: string | number; until: string }>;
    for (const r of rows) {
      const rev = Number(r.sess_rev);
      // 세션 회수 전파(설계 §13.6) — api encodeSessRev와 같은 본문. 커밋될 때만 나간다
      await tx.execute(sql`select pg_notify(${SESS_REV_CHANNEL}, ${JSON.stringify({ userId: r.id, rev })})`);
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, r.id));
      await insertAudit(tx, {
        actor: null, kind: 'admin', act: USER_EXPIRED_AUDIT_ACT, target: `${r.name}(${r.id})`, why: `사용 기한 ${r.until} 지남 — 세션 회수`,
        before: { until: r.until }, after: { until: r.until, expiredAt: now.toISOString() },
      });
    }
    return rows.length;
  });
}

/** 관리 변경 요청 확인 기한 지남 → expired. 처리한 요청 수 */
export async function expireAdminRequests(db: Db, now: Date): Promise<number> {
  const nowIso = now.toISOString();
  return db.transaction(async (tx) => {
    const due = await tx.select().from(AR).where(and(eq(AR.status, 'wait'), lte(AR.until, now))).orderBy(AR.until, AR.id).for('update', { skipLocked: true });
    if (!due.length) return 0;
    const ctx = await loadNotifyCtx(tx, now);
    const prefs = await loadPrefs(tx, [...new Set(due.map((r) => r.requester))]);
    let n = 0;
    for (const r of due) {
      const next = adminRequestNext({ status: r.status, until: r.until.toISOString() }, 'expire', { now: nowIso, deny: null, isRequester: false });
      if (!next.ok || next.to !== 'expired') continue;
      const [row] = await tx.update(AR).set({ status: 'expired', decidedAt: now, decidedBy: null, rev: r.rev + 1 }).where(and(eq(AR.id, r.id), eq(AR.status, 'wait'))).returning({ id: AR.id });
      if (!row) continue;
      n++;
      await insertAudit(tx, {
        actor: null, kind: 'admin', act: ADMIN_REQUEST_EXPIRED_AUDIT_ACT, target: `${r.no} ${r.title}`, why: `확인 기한(${r.until.toISOString()})까지 확인되지 않음`,
        before: { status: 'wait' }, after: { status: 'expired' },
      });
      const draft: NotifyDraft = { to: [r.requester], kind: 'res', target: { t: 'own' }, title: `${r.no} 자동 취소 — 확인 기한 지남`, body: r.title.slice(0, 1000), href: adminRequestHref(r.no) };
      await writeNotifications(tx, finishNotices({ ...ctx, today: kstDate(now) }, [draft], `admin-req:${r.id}:expired`, prefs));
    }
    return n;
  });
}

/** 위임 기간 끝 — 위임 표(T-P4-201)가 생기기 전에는 0건(자리만). 표가 있으면 201 계약대로 이 함수를 채운다 */
export async function endDelegations(db: Db | DbTx, _now: Date): Promise<{ count: number; ready: boolean }> {
  const r = (await db.execute(sql`select to_regclass('iam.delegations') is not null as ready`)).rows as Array<{ ready: boolean }>;
  return { count: 0, ready: !!r[0]?.ready };
}

/** 남은 날(0 = 오늘이 마지막 날) → 알림 단계(EXPIRY_NOTICE_DAYS 가운데 들어가는 가장 작은 값). 범위 밖이면 null — 늦게 돌아도 한 단계에 한 번 */
export function expiryNoticeDays(daysLeft: number): number | null {
  if (!Number.isInteger(daysLeft) || daysLeft < 0) return null;
  return [...EXPIRY_NOTICE_DAYS].sort((a, b) => a - b).find((d) => daysLeft <= d) ?? null;
}

/** 사용 기한 끝 예정 알림(본인 — 앱 알림 sys). 새로 넣은 알림 수 */
export async function noticeExpiry(db: Db, now: Date): Promise<number> {
  const today = kstDate(now);
  const max = Math.max(...EXPIRY_NOTICE_DAYS);
  return db.transaction(async (tx) => {
    const rows = (await tx.execute(sql`select id, until::text as until, (until - ${today}::date) as left from iam.users
      where until is not null and until >= ${today}::date and until <= ${today}::date + ${max}::int and status <> 'stopped' order by id`)).rows as Array<{ id: string; until: string; left: number }>;
    if (!rows.length) return 0;
    const ctx = { ...(await loadNotifyCtx(tx, now)), today };
    const prefs = await loadPrefs(tx, rows.map((r) => r.id));
    let n = 0;
    for (const r of rows) {
      const left = Number(r.left);
      const step = expiryNoticeDays(left);
      if (step === null) continue;
      const draft: NotifyDraft = {
        to: [r.id], kind: 'sys', target: { t: 'own' },
        title: left === 0 ? '사용 기한이 오늘 끝납니다' : `사용 기한이 ${left}일 뒤 끝납니다`,
        body: `사용 기한 ${r.until}까지 — 연장이 필요하면 기관 담당자에게 요청하세요`, href: '/mypage',
      };
      n += (await writeNotifications(tx, finishNotices(ctx, [draft], `expiry:user:${r.id}:${r.until}:${step}`, prefs))).length;
    }
    return n;
  });
}

/** 정기 작업 4개(메일 발송은 notify/mail-send.ts) — 주기는 domain EXPIRY_JOB_CRONS */
export function createExpiryJobs(o: { getDb: () => Db; now?: Now; log?: Logger }): JobDefinition<Record<string, never>>[] {
  const now = o.now ?? (() => new Date());
  const job = (name: ExpiryJobName, run: (db: Db, at: Date) => Promise<number>) => defineJob<Record<string, never>>({
    name, timeoutSec: 300, retry: { limit: 2, delaySec: 60, backoff: true }, cron: EXPIRY_JOB_CRONS[name],
    handler: async () => {
      const at = now();
      const count = await run(o.getDb(), at);
      const r: ExpiryJobResult = { job: name, at: at.toISOString(), count };
      o.log?.info('만료 작업', { ...r });
    },
  });
  return [
    job(EXPIRY_JOBS.usersExpire, expireUsers),
    job(EXPIRY_JOBS.adminRequestsExpire, expireAdminRequests),
    job(EXPIRY_JOBS.delegationsEnd, async (db, at) => (await endDelegations(db, at)).count),
    job(EXPIRY_JOBS.expiryNotice, noticeExpiry),
  ];
}

