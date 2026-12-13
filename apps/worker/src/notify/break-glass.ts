// 관리자 비상 로그인 공지(T-P4-303 · TP4303-04 · BH-login-027) — outbox auth.break_glass(계약 auth-sso.openapi.json authBreakGlass — worker 처리기는 303).
// 받는 사람 = 비상 로그인한 사람 말고 **사용 중인 Admin 전원**(중지 · 사용 기한 지남 제외 — rules canSeeNotifyTarget own). 앱 알림 sys(domain breakGlassNotice — /audit, 본문 = 사유).
// 멱등(F-338): 알림 업무 키 = outbox 업무 키(break-glass:<감사 행 id>) — notify.notifications (사람, 업무 키) 유일 색인이 다시 전달에서 한 번만 남긴다.
import { writeNotifications, type Db } from '@neodb/db';
import { breakGlassNotice, parseBreakGlassPayload } from '@neodb/domain';
import { canSeeNotifyTarget, finishNotices, type NotifyDraft } from '@neodb/rules';
import type { OutboxEvent, OutboxHandler } from '../jobs/outbox.js';
import { loadNotifyCtx, loadPrefs } from './context.js';

export function createBreakGlassHandler(o: { getDb: () => Db; now?: () => Date }): OutboxHandler {
  return async (e: OutboxEvent) => {
    const p = parseBreakGlassPayload(e.payload);
    if (!p) throw new Error(`auth.break_glass 본문 모양이 틀립니다(${e.bizKey})`);
    await o.getDb().transaction(async (tx) => {
      const ctx = await loadNotifyCtx(tx, (o.now ?? (() => new Date()))());
      const to = ctx.users.filter((u) => u.id !== p.userId && u.roles.includes('admin') && canSeeNotifyTarget(ctx, u, { t: 'own' })).map((u) => u.id).sort();
      if (!to.length) return;
      const n = breakGlassNotice(p.name);
      const draft: NotifyDraft = { to, kind: n.kind, target: { t: 'own' }, title: n.title.slice(0, 300), body: p.why.slice(0, 1000), href: n.href };
      await writeNotifications(tx, finishNotices(ctx, [draft], e.bizKey, await loadPrefs(tx, to)));
    });
  };
}
