import { eq } from 'drizzle-orm';
import { schema, writeOutbox, type DbTx } from '@neodb/db';
import { notifyOutbox, type LibChangedPayload } from '@neodb/domain';
import { libraryNotifyTargets } from '@neodb/rules';
import { libraryRows, systemAreas } from './library-read.js';

/**
 * 공통 엔터티 변경 알림 발행(T-P5-404 · RP-R03 · 33 §3-5 · TP5402-01) — 모델 확정이 커밋되는 **같은 트랜잭션**에서 부른다
 * (approvals model-effects confirm — 버전 행을 confirmed로 바꾼 뒤). 확정이 롤백되면 outbox 행도 함께 사라진다.
 *
 * 알림 대상(rules libraryNotifyTargets): 원본 영역 areaId가 ver로 새로 확정됐을 때, 그 확정본에 등록된(reg) 엔터티를 ver보다 옛 판으로 참조하는
 * 같은 시스템의 다른 영역마다 엔터티 묶음. 대상이 없으면 쓰지 않는다. 업무 키 lib:<원본>:<판>(같은 확정이 두 번 불려도 한 행).
 * 받는 사람 판정(사용처 영역 담당 모델러 · 지금 model.edit · 영역 열람 − 확정한 본인 by)은 worker 처리기(rules libChangedNotices)가 한다.
 */
export async function publishLibChanged(tx: DbTx, areaId: string, ver: number, by: string): Promise<LibChangedPayload | null> {
  const [a] = await tx.select({ systemCode: schema.areas.systemCode }).from(schema.areas).where(eq(schema.areas.id, areaId));
  if (!a) return null;
  const rows = await libraryRows(tx, await systemAreas(tx, a.systemCode));
  const targets = libraryNotifyTargets(rows, areaId, ver);
  if (!targets.length) return null;
  const payload: LibChangedPayload = { srcAreaId: areaId, ver, by, targets };
  await writeOutbox(tx, notifyOutbox('model.lib_changed', payload));
  return payload;
}
