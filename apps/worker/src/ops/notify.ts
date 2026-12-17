// 운영 알림 전달(T-P6-201, 04 §3.6 · §8.7) — outbox ops.alert → 앱 알림(notify.notifications). 앱 계정(neodb_app — ops SELECT).
// 받는 사람은 전달 때마다 다시 검사(rules opsRecipients — 사용 중 · 기한 안 · settings). Admin = 전체 글, 기관 담당자 = 제한 글(무엇이 · 누구에게 연락 — 서버 경로 · 오류 원문 없음),
// 둘 다 없으면 ‘수신자 없음 보류’(로그 error — CLI가 열린 알림으로 보인다). 중복 억제: outbox 업무 키(발생 · 사건 · 회차) + 사람 — notify.notifications (사람, 업무 키) 유일.
// 토픽 ops.alert는 계약 T-P6-103이 더한다 — 그 전에는 처리기를 등록표에 넣지 않는다(jobs/index.ts).
import { sql } from 'drizzle-orm';
import { writeNotifications, type Db } from '@neodb/db';
import { OPS_ALERT_LEVELS, OPS_CHECK_KEYS, OPS_JOBS, OPS_LEVEL_NAME, isOpsCheckKey, type OpsAlertLevel, type OpsCheckKey } from '@neodb/domain';
import { finishNotices, opsRecipients, type NotifyDraft } from '@neodb/rules';
import type { OutboxEvent, OutboxHandler } from '../jobs/outbox.js';
import type { Logger } from '../log.js';
import { loadNotifyCtx, loadPrefs } from '../notify/context.js';

/** 알림을 여는 점검 키의 이름(앱 알림 제목) */
const KEY_NAME: Readonly<Record<string, string>> = {
  'disk.data': '데이터 저장 공간', 'disk.pgwal': 'WAL 보관 대기 저장 공간', 'disk.log': '로그 저장 공간', 'db.conn': 'DB 연결', queue: '작업 대기열',
  'backup.run': '백업', 'backup.wal': 'WAL 보관', 'cert.tls': 'HTTPS 인증서', restart: '서비스 재시작', clock: '서버 시각', version: '서비스 버전', 'checks.stale': '상태 확인 멈춤',
};
export const opsKeyName = (key: string): string => KEY_NAME[key] ?? (key.startsWith('jobs.') ? `정기 작업 ${OPS_JOBS.find((j) => `jobs.${j.key}` === key)?.name ?? key.slice(5)}` : key);

const EVENTS = ['open', 'raise', 'resolve', 'renotify'] as const;
type Ev = (typeof EVENTS)[number];
/** 계약 T-P6-103 OpsAlertOutboxPayload와 같은 모양(회차는 업무 키에만) */
export interface OpsAlertPayload { alertId: string; event: Ev; key: OpsCheckKey; level: OpsAlertLevel }

export function parseOpsAlertPayload(p: Record<string, unknown>): OpsAlertPayload | null {
  const { alertId, event, key, level } = p;
  if (typeof alertId !== 'string' || !/^[0-9a-f-]{36}$/.test(alertId)) return null;
  if (typeof event !== 'string' || !(EVENTS as readonly string[]).includes(event)) return null;
  if (typeof key !== 'string' || !isOpsCheckKey(key)) return null;
  if (typeof level !== 'string' || !(OPS_ALERT_LEVELS as readonly string[]).includes(level)) return null;
  return { alertId, event: event as Ev, key, level: level as OpsAlertLevel };
}

/** 제목 — 사건마다 */
export function opsAlertTitle(e: Pick<OpsAlertPayload, 'event' | 'key' | 'level'>): string {
  const name = opsKeyName(e.key);
  const lv = OPS_LEVEL_NAME[e.level];
  switch (e.event) {
    case 'open': return `시스템 상태 ${lv} — ${name}`;
    case 'raise': return `시스템 상태 장애로 바뀜 — ${name}`;
    case 'renotify': return `시스템 상태 ${lv} 계속 — ${name}(아직 해결되지 않음)`;
    case 'resolve': return `시스템 상태 해결됨 — ${name}`;
  }
}
/** 기관 담당자 제한 글 — 무엇이 · 누구에게 연락(서버 경로 · 오류 원문 없음) */
export const opsLimitedBody = (e: Pick<OpsAlertPayload, 'event' | 'key'>): string =>
  e.event === 'resolve' ? `${opsKeyName(e.key)} 문제가 해결되었습니다.` : `${opsKeyName(e.key)}에 문제가 있습니다. 시스템 운영 담당(설치 · 유지보수 업체)에게 연락해 주세요.`;

export const OPS_STATUS_HREF = '/ops-status';
/** 기관 담당자는 시스템 상태 화면 권한(settings)이 없다 — 내 정보로 */
export const OPS_LIMITED_HREF = '/mypage';

export function createOpsAlertHandler(o: { getDb: () => Db; now?: () => Date; log?: Logger }): OutboxHandler {
  return async (e: OutboxEvent) => {
    const p = parseOpsAlertPayload(e.payload);
    if (!p) throw new Error(`ops.alert 본문 모양이 틀립니다(${e.bizKey})`);
    await o.getDb().transaction(async (tx) => {
      const [a] = (await tx.execute(sql`select what from ops.alerts where id = ${p.alertId}`)).rows as Array<{ what: string }>;
      if (!a) return; // 보존 기한으로 지워진 발생 — 보낼 것이 없다
      const ctx = await loadNotifyCtx(tx, (o.now ?? (() => new Date()))());
      const r = opsRecipients(ctx, p.key, p.level);
      if (r.hold) {
        o.log?.error('운영 알림 수신자 없음 — 보류(사용 중인 Admin · 기관 담당자가 없습니다)', { key: p.key, event: p.event, alertId: p.alertId });
        return;
      }
      const title = opsAlertTitle(p).slice(0, 300);
      const drafts: NotifyDraft[] = [];
      if (r.userIds.length) drafts.push({ to: [...r.userIds].sort(), kind: 'sys', target: { t: 'own' }, title, body: p.event === 'resolve' ? `해결됨 — ${a.what}`.slice(0, 1000) : a.what.slice(0, 1000), href: OPS_STATUS_HREF });
      if (r.limited.length) drafts.push({ to: [...r.limited].sort(), kind: 'sys', target: { t: 'own' }, title, body: opsLimitedBody(p), href: OPS_LIMITED_HREF });
      const ids = [...r.userIds, ...r.limited];
      await writeNotifications(tx, finishNotices(ctx, drafts, e.bizKey, await loadPrefs(tx, ids)));
    });
  };
}

/** 시험용 — 알림을 여는 키 전부에 이름이 있다 */
export const OPS_NAMED_KEYS: readonly string[] = OPS_CHECK_KEYS.filter((k) => KEY_NAME[k]);
