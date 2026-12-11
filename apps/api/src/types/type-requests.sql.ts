import { eq, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import type { Actor, TypeRequestState } from '@neodb/domain';
import { typeRequestHandleDenyCode, type RulesCtx } from '@neodb/rules';

export const R = schema.typeRequests;
export type RequestRow = typeof R.$inferSelect;

export interface TypeRequestDto {
  id: string; rev: number; system: { code: string; name: string }; phys: string; where: string; why: string; by: { id: string; name: string | null }; at: string; state: TypeRequestState;
  ab: string | null; rejectWhy: string | null; doneBy: { id: string; name: string | null } | null; doneAt: string | null; canHandle: boolean;
}
/** canHandle = 대기 중이고 내가 그 시스템을 맡은 DA(R-27) */
export const requestDto = (ctx: RulesCtx, me: Actor, r: RequestRow, sysName: string): TypeRequestDto => ({
  id: r.id, rev: r.rev, system: { code: r.systemCode, name: sysName }, phys: r.phys, where: r.place, why: r.why, by: { id: r.by, name: r.byName }, at: r.at.toISOString(), state: r.state,
  ab: r.ab, rejectWhy: r.rejectWhy, doneBy: r.doneBy ? { id: r.doneBy, name: r.doneByName } : null, doneAt: r.doneAt?.toISOString() ?? null,
  canHandle: r.state === 'open' && typeRequestHandleDenyCode(ctx, me, r.systemCode) === null,
});

export async function lockRequest(tx: DbTx, id: string): Promise<RequestRow | undefined> {
  const [r] = await tx.select().from(R).where(eq(R.id, id)).for('update');
  return r;
}
/** 요청을 끝낸다(등록 · 거절 · 회수) — rev +1. 부르는 쪽이 행을 잠근 뒤 */
export async function closeRequest(tx: DbTx, r: RequestRow, me: Actor, set: { state: 'registered'; ab: string } | { state: 'rejected'; rejectWhy: string } | { state: 'withdrawn' }): Promise<RequestRow> {
  const [x] = await tx.update(R).set({ ...set, rev: r.rev + 1, doneAt: sql`now()`, doneBy: me.id, doneByName: me.name }).where(eq(R.id, r.id)).returning();
  return x!;
}
