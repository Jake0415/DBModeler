import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from './index.js';
import type { DbTx } from './audit.js';
import { users } from './schema.js';
import { userAreas } from './schema-user-areas.js';

/**
 * 할당 업무 영역 읽기 — 사용자 ID → 영역 id 목록(영역 id 순). ids를 주면 그 사용자만, 빈 배열이면 빈 결과. 할당이 없는 사용자는 키가 없다.
 * 서버는 판정마다 계정을 DB에서 다시 읽는다(설계 §13.4 · F7-03) — Actor.areas = get(id) ?? [].
 */
export async function loadUserAreas(db: Db | DbTx, ids?: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (ids && !ids.length) return out;
  const rows = await db
    .select({ userId: userAreas.userId, areaId: userAreas.areaId })
    .from(userAreas)
    .where(ids ? inArray(userAreas.userId, [...ids]) : undefined)
    .orderBy(asc(userAreas.userId), asc(userAreas.areaId));
  for (const r of rows) {
    const list = out.get(r.userId);
    if (list) list.push(r.areaId);
    else out.set(r.userId, [r.areaId]);
  }
  return out;
}

/**
 * 할당 업무 영역 바꾸기 — 한 사용자의 할당을 areaIds로 맞춘다(소문자로 맞춘 뒤 중복은 하나로). 빠진 것은 지우고 새것만 넣는다 —
 * 그대로인 행은 건드리지 않아 할당한 사람 · 때가 남는다. 바뀐 것을 돌려준다(감사 ‘할당 업무 영역 전 → 후’ · 세션 종료 판단 — F7-03 · F7-05).
 * 업무 트랜잭션 안에서 부른다(감사 행과 함께 커밋). 넓히기 확인(D-017)과 담당 시스템 검사는 부르는 쪽 몫.
 */
export async function replaceUserAreas(tx: DbTx, userId: string, areaIds: readonly string[], by: string): Promise<{ added: string[]; removed: string[] }> {
  // uuid는 대소문자를 가리지 않는다 — 소문자로 맞춘 뒤 비교한다(DB가 돌려주는 값 · apps/api areaIdOrNull과 같게, TP2605a-03)
  const want = [...new Set(areaIds.map((a) => a.toLowerCase()))];
  // 같은 사용자의 동시 변경은 사용자 행 잠금으로 줄 세운다(앱 계정은 user_areas UPDATE가 없어 그 표는 FOR UPDATE로 잠글 수 없다)
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
  const cur = (await tx.select({ areaId: userAreas.areaId }).from(userAreas).where(eq(userAreas.userId, userId))).map((r) => r.areaId);
  const removed = cur.filter((a) => !want.includes(a));
  const added = want.filter((a) => !cur.includes(a));
  if (removed.length) await tx.delete(userAreas).where(and(eq(userAreas.userId, userId), inArray(userAreas.areaId, removed)));
  if (added.length) await tx.insert(userAreas).values(added.map((areaId) => ({ userId, areaId, by })));
  return { added, removed };
}
