// 저장에 딸린 작성 상태 기록(T-P2-G6F39 · T-P3-013 F-716 · F-736 · F-805) — 손 편집 저장 · 서버 묶음 · 완전히 지우기 · 물리에 반영이 같은 트랜잭션에서 부른다.
//  · 기록이 없으면 작업 중 + 시작일(@neodb/rules workTouch). 감사는 남기지 않는다 — 사람이 표시한 것이 아니다.
//  · 작업 완료인데 편집이 저장되면(화면이 모르고 보낸 편집) 편집을 버리지 않고 작업 중으로 돌린다 + 감사 ‘작업 완료 풀기’(목업 model.html 429 ~ 431 F3-N002).
//    돌리지 못하면(감사 실패 등) 편집도 저장하지 않는다 — 같은 트랜잭션.
//  · 결재 중 · 확정 · 보관 · 삭제 영역은 기록하지 않는다(rules canSetWork).
//  · 바뀌면 outbox model.work(cause touch) — worker가 화면 갱신 신호를 보낸다(알림 없음).
import { and, eq, sql } from 'drizzle-orm';
import { insertAudit, schema, workColsOf, workOfRow, type DbTx } from '@neodb/db';
import { notifyOutbox, workAuditAct, type ModelVersionState, type WorkState } from '@neodb/domain';
import { planWorkSet, workTouch } from '@neodb/rules';
import { putOutbox } from './outbox.js';

const MV = schema.modelVersions, A = schema.areas, U = schema.users;
export const WORK_UNDONE_WHY = '작업 완료로 표시된 뒤 편집이 저장돼 작업 중으로 돌림(FB-3)';

/** 감사 넣기 실패 — 트랜잭션 본문에서 던져 전부 되돌린다(부르는 쪽이 audit_failed로 답한다) */
export class AuditFailedError extends Error {
  constructor(override readonly cause: unknown) { super(`감사 넣기 실패 — ${(cause as Error)?.message ?? String(cause)}`); }
}
export async function writeAudit(...a: Parameters<typeof insertAudit>): Promise<void> {
  try { await insertAudit(...a); } catch (e) { throw new AuditFailedError(e); }
}

/** 잠근 버전 행 + 영역 칸 */
export interface LockedVersion {
  state: ModelVersionState;
  /** 확정 신청 고정 중(만료 전) */
  frozen: boolean;
  work: WorkState | null;
  area: { name: string; systemCode: string; archived: boolean; deleted: boolean };
}

/**
 * 버전 행을 잠그고 읽는다 — FOR NO KEY UPDATE(외래 키 확인 FOR KEY SHARE와 부딪치지 않고, 뒤의 작성 상태 UPDATE가 잠금을 올리지 않아 교착이 없다).
 * 작성 상태를 읽은 뒤 커밋할 때까지 PUT …/work(FOR UPDATE)가 끼어들지 못한다. 없으면 null.
 */
export async function lockVersion(tx: DbTx, areaId: string, ver: number): Promise<LockedVersion | null> {
  const [r] = await tx
    .select({
      state: MV.state, ver: MV.ver, workSt: MV.workSt, workRev: MV.workRev, workStartAt: MV.workStartAt, workDoneAt: MV.workDoneAt, workDoneBy: MV.workDoneBy,
      frozen: sql<boolean>`(${MV.frozenSeq} is not null and ${MV.freezeExpiresAt} > now())`,
    })
    .from(MV)
    .where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)))
    .for('no key update'); // OF를 쓰지 않는다 — drizzle이 스키마까지 붙여 구문 오류가 난다(그래서 영역은 따로 읽는다)
  if (!r) return null;
  const [a] = await tx.select({ name: A.name, systemCode: A.systemCode, off: A.off, deletedAt: A.deletedAt }).from(A).where(eq(A.id, areaId));
  if (!a) return null;
  return { state: r.state, frozen: r.frozen, work: workOfRow(r), area: { name: a.name, systemCode: a.systemCode, archived: a.off, deleted: a.deletedAt !== null } };
}

/** 잠근 뒤(lockVersion) 작성 상태를 기록한다 — 바꿨으면 참. by.name이 없으면 사용자 이름을 읽는다(감사용) */
export async function recordWork(tx: DbTx, areaId: string, ver: number, v: LockedVersion, by: { id: string; name?: string; ip?: string | null }): Promise<boolean> {
  const target = { state: v.state, archived: v.area.archived, deleted: v.area.deleted };
  const ctx = { ver, now: new Date().toISOString(), by: by.id };
  let next = workTouch(v.work, target, ctx);
  const undone = next === null && v.work?.st === 'done';
  if (undone) {
    const p = planWorkSet(v.work, target, { st: 'doing', expectRev: v.work!.rev }, ctx);
    next = p.kind === 'set' ? p.work : null;
  }
  if (!next) return false;
  await tx.update(MV).set(workColsOf(next)).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  if (undone) {
    const name = by.name ?? (await tx.select({ name: U.name }).from(U).where(eq(U.id, by.id)))[0]?.name ?? by.id;
    await writeAudit(tx, {
      act: workAuditAct('doing'), kind: 'work', actor: { id: by.id, name }, ip: by.ip ?? null, sysCode: v.area.systemCode, target: `${v.area.name} v${ver}`, why: WORK_UNDONE_WHY,
      before: { st: v.work!.st, rev: v.work!.rev }, after: { st: next.st, rev: next.rev },
    });
  }
  await putOutbox(tx, notifyOutbox('model.work', { areaId, ver, rev: next.rev, st: 'doing', by: by.id, cause: 'touch' }));
  return true;
}

/**
 * 이미 작업 중인가 — 잠그지 않고 본다(TP3013-05). 작업 중이면 저장이 기록할 것이 없어 버전 행을 잠그지 않는다.
 * 갱신을 넣은 **뒤**의 값은 확실하다: ydoc_updates의 외래 키 확인(FOR KEY SHARE)이 커밋까지 PUT …/work(FOR UPDATE)를 막는다.
 */
export async function isDoing(tx: DbTx, areaId: string, ver: number): Promise<boolean> {
  const [r] = await tx.select({ st: MV.workSt }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  return r?.st === 'doing';
}

/** 잠그고 기록 — 손 편집 저장(Store.saveBatch). 트랜잭션의 첫 문장이어야 한다(잠금 순서) */
export async function touchWork(tx: DbTx, areaId: string, ver: number, by: string): Promise<boolean> {
  const v = await lockVersion(tx, areaId, ver);
  return v ? recordWork(tx, areaId, ver, v, { id: by }) : false;
}
