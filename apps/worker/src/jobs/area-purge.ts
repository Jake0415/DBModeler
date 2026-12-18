// 업무 영역 자동 영구 삭제 정기 작업(T-P6-202 · 계약 T-P6-101 domain AREA_PURGE_JOB — 매일 00:20 KST) — 설계 §13.1 · W-6 · BH-system-071.
// 시스템 홈을 열 때의 API 절차(apps/api area-life.service purgeExpiredAreas)와 같은 판정 · 같은 쓰기:
//   후보 = deleted_at 있고 예정일(purge_at)이 지난 영역 → 영역마다 자기 트랜잭션: 행 FOR UPDATE → 다시 읽어 판정(rules areaLifeGate auto_purge —
//   결재 중 · 확정본 · 결재 문서 · 다른 영역의 참조가 생겼으면 건너뜀, Admin이 처리) → iam.user_areas 지움(감사 ‘업무 담당자 할당 정리’) →
//   버전 → 판정 머리 잠금(F-575 — 짓기 · 알림과 같은 순서) → 영역 행 삭제(cascade) → 감사 ‘업무 영역 자동 영구 삭제’(행위자 없음 = 시스템).
// 이력 있는 영역의 영구 삭제 정책(NEODB_PURGE_HISTORY_POLICY — F-431 사람 확인)은 block만 동작한다(다른 값은 경고 뒤 block).
// 시스템 자동 영구 삭제는 API의 SystemPurgeSweeper(system-life — 시스템 정리 절차가 api org-store를 쓴다)가 맡는다 — 이 작업은 영역만.
import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { insertAudit, latestCheckpoint, schema, updatesAfter, type Db, type DbTx } from '@neodb/db';
import {
  APPR_DONE_STEPS, AREA_AUTO_PURGE_ACTOR, AREA_LIFE_AUDIT, AREA_PURGE_HISTORY_POLICY_DEFAULT, AREA_PURGE_HISTORY_POLICY_ENV, AREA_PURGE_JOB, AREA_PURGE_JOB_CRON, holdExpired, holdPurgeDate,
  type AreaUse,
} from '@neodb/domain';
import { liveItems } from '@neodb/model-doc';
import { areaLifeGate, areaLifeState } from '@neodb/rules';
import type { Logger } from '../log.js';
import { defineJob, type JobDefinition } from './registry.js';

const AREA = schema.areas, MV = schema.modelVersions, DOC = schema.documents, UA = schema.userAreas, SNAP = schema.snapshots;
type Q = Db | DbTx;

type SnapEnts = Array<{ ref: { area: string } | null }>;
/** 사본 본문(살아 있는 항목만)의 엔터티 참조 — entities 배열이 없으면 null(API area-life.reads snapshotEnts와 같은 읽기) */
export function snapshotRefs(body: unknown): SnapEnts | null {
  const es = body && typeof body === 'object' ? (body as { entities?: unknown }).entities : undefined;
  if (!Array.isArray(es)) return null;
  return (es as Array<{ ref?: { area?: unknown } | null } | null>).filter((e) => e && typeof e === 'object')
    .map((e) => (e!.ref && typeof e!.ref.area === 'string' && e!.ref.area ? { ref: { area: e!.ref.area.toLowerCase() } } : { ref: null }));
}
const tally = (areaId: string, ents: SnapEnts) => ({ refs: ents.filter((e) => e.ref && e.ref.area !== areaId).map((e) => e.ref!.area), ents: ents.filter((e) => !e.ref).length });

/**
 * 영역 지금 판(확정 안 된 판 먼저)의 참조 대상 영역 id — 버전 상태에 맞춰(TP6202-01): 결재 중 · 확정 = 그 버전의 사본(snapshot_id — 작업본 갱신이 정리돼도 참조가 남는다,
 * 사본 본문이 없으면 작업본), 작업 중 = 작업본, 문서가 없으면(아직 열지 않은 판) 직전 확정본 본문의 엔터티
 */
async function refsOf(db: Q, areaId: string, ver: number, state: string = 'edit', snapshotId: string | null = null): Promise<{ refs: string[]; ents: number }> {
  if (state !== 'edit' && snapshotId) {
    const [s] = await db.select({ body: SNAP.body }).from(SNAP).where(eq(SNAP.id, snapshotId));
    const es = snapshotRefs(s?.body);
    if (es) return tally(areaId, es);
  }
  const cp = await latestCheckpoint(db, areaId, ver);
  const ups = await updatesAfter(db, areaId, ver, cp?.seq ?? 0);
  let ents: Array<{ ref: { area: string } | null }> = [];
  if (cp || ups.length) {
    const doc = new Y.Doc();
    try {
      const parts = [...(cp ? [new Uint8Array(cp.state)] : []), ...ups.map((u) => new Uint8Array(u.update))];
      Y.applyUpdate(doc, parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts));
      ents = liveItems(doc).entities.map((e) => ({ ref: e.ref ? { area: e.ref.area } : null }));
    } finally {
      doc.destroy();
    }
  } else {
    const r = await db.execute<{ body: unknown }>(sql`
      select s.body from ${MV} v join ${MV} b on b.area_id = v.area_id and b.state = 'confirmed'
         and b.ver = coalesce(v.base_ver, (select max(p.ver) from ${MV} p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
        join ${SNAP} s on s.id = b.snapshot_id where v.area_id = ${areaId} and v.ver = ${ver}`);
    ents = snapshotRefs(r.rows?.[0]?.body) ?? [];
  }
  return tally(areaId, ents);
}

/** 이력(AreaUse) 다시 모음 — API area-life.reads areaUseOf와 같은 셈 */
export async function collectAreaUse(db: Q, areaId: string): Promise<AreaUse> {
  const vers = await db.execute<{ area_id: string; name: string; off: boolean; ver: number; state: string; snapshot_id: string | null }>(sql`
    select distinct on (v.area_id) v.area_id, a.name, a.off, v.ver, v.state, v.snapshot_id from ${MV} v join ${AREA} a on a.id = v.area_id
     order by v.area_id, (v.state <> 'confirmed') desc, v.ver desc`);
  const refBy: string[] = [];
  let ents = 0;
  for (const v of vers.rows ?? []) {
    const r = await refsOf(db, v.area_id, Number(v.ver), v.state, v.snapshot_id ?? null);
    if (v.area_id === areaId) ents = r.ents;
    else if (r.refs.includes(areaId)) refBy.push(v.name + (v.off ? '(보관)' : ''));
  }
  const [c] = await db.select({ n: sql<number>`count(*) filter (where ${MV.state} = 'confirmed')::int`, rv: sql<number>`count(*) filter (where ${MV.state} = 'review')::int` }).from(MV).where(eq(MV.areaId, areaId));
  const [d] = await db.select({ n: sql<number>`count(*)::int`, open: sql<number>`count(*) filter (where ${DOC.step} not in (${sql.join(APPR_DONE_STEPS.map((s) => sql`${s}`), sql`, `)}))::int` })
    .from(DOC).where(and(eq(DOC.type, 'model'), eq(DOC.area, areaId)));
  return { confirmed: (c?.n ?? 0) > 0, docs: d?.n ?? 0, review: (c?.rv ?? 0) > 0 || (d?.open ?? 0) > 0, refBy, ents };
}

/** 정책 값 읽기(F-431) — block 아니면 경고만 */
function checkPolicy(log?: Logger): void {
  const raw = process.env[AREA_PURGE_HISTORY_POLICY_ENV]?.trim();
  if (raw && raw !== AREA_PURGE_HISTORY_POLICY_DEFAULT) log?.warn?.(`${AREA_PURGE_HISTORY_POLICY_ENV}=${raw}는 아직 동작하지 않습니다(F-431) — block으로 처리`, {});
}

export interface AreaPurgeOutcome { purged: Array<{ areaId: string; name: string; systemCode: string }>; skipped: Array<{ areaId: string; reason: string }> }

/** 예정일이 지난 삭제 영역 자동 영구 삭제 — 영역마다 자기 트랜잭션(하나가 막혀도 나머지는 한다) */
export async function purgeExpiredAreas(db: Db, at: Date, log?: Logger): Promise<AreaPurgeOutcome> {
  checkPolicy(log);
  const cand = await db.select({ id: AREA.id, purgeAt: AREA.purgeAt }).from(AREA).where(isNotNull(AREA.deletedAt)).orderBy(asc(AREA.purgeAt), asc(AREA.id));
  const out: AreaPurgeOutcome = { purged: [], skipped: [] };
  for (const c of cand.filter((x) => holdExpired(x.purgeAt, at))) {
    try {
      await db.transaction(async (tx) => {
        const [a] = await tx.select().from(AREA).where(eq(AREA.id, c.id)).for('update');
        if (!a || !a.deletedAt) return;
        // TP6202-02: 버전 행을 먼저 잠그고 이력을 모은다(확정 신청 commitSubmit과 버전 행에서 직렬화 — 뒤의 판정 머리 잠금과 같은 순서)
        await tx.select({ v: MV.ver }).from(MV).where(eq(MV.areaId, a.id)).orderBy(desc(MV.ver)).for('update');
        const use = await collectAreaUse(tx, a.id);
        const d = areaLifeGate('auto_purge', { exists: true, state: areaLifeState(a), use, canManage: false, roleChanged: false, now: at, purgeAt: a.purgeAt, name: a.name });
        if (d) { out.skipped.push({ areaId: a.id, reason: d.reason }); return; }
        const pd = holdPurgeDate(a.purgeAt);
        const target = `${a.name} (${a.id})`;
        const un = await tx.delete(UA).where(eq(UA.areaId, a.id)).returning({ u: UA.userId });
        if (un.length) {
          await insertAudit(tx, { actor: { ...AREA_AUTO_PURGE_ACTOR }, ip: null, kind: 'admin', act: AREA_LIFE_AUDIT.unassign, target, why: `영역을 영구 삭제해 할당 ${un.length}건을 지움`, sysCode: a.systemCode, before: { users: un.map((x) => x.u).sort() }, after: null });
        }
        // F-575: 버전 → 판정 머리 순서로 잠근 뒤 지운다(짓기 · 알림과 같은 순서)
        await tx.select({ v: MV.ver }).from(MV).where(eq(MV.areaId, a.id)).for('update');
        await tx.execute(sql`select 1 from model.judge_heads where area_id = ${a.id} for update`);
        await tx.delete(AREA).where(eq(AREA.id, a.id));
        await insertAudit(tx, {
          // 감사 한 사람 ‘시스템’(T-P6-405 · D-190 — api area-life purgeIn 자동과 같음)
          actor: { ...AREA_AUTO_PURGE_ACTOR }, ip: null, kind: 'admin', act: AREA_LIFE_AUDIT.auto_purge, target, sysCode: a.systemCode,
          why: `삭제(30일 보관) 기간 만료 · 예정일 ${pd} · 엔터티 ${use.ents}개와 작업 내용 영구 삭제(자동)`, before: { name: a.name, system: a.systemCode, purgeDate: pd }, after: null,
        });
        out.purged.push({ areaId: a.id, name: a.name, systemCode: a.systemCode });
      });
    } catch (e) {
      log?.warn?.('업무 영역 자동 영구 삭제 실패', { areaId: c.id, error: e instanceof Error ? e.message : String(e) });
      out.skipped.push({ areaId: c.id, reason: 'error' });
    }
  }
  return out;
}

/** 정기 작업 정의(domain AREA_PURGE_JOB · AREA_PURGE_JOB_CRON) */
export function createAreaPurgeJob(o: { getDb: () => Db; now?: () => Date; log?: Logger }): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: AREA_PURGE_JOB, timeoutSec: 600, retry: { limit: 2, delaySec: 300, backoff: true }, cron: AREA_PURGE_JOB_CRON,
    handler: async () => {
      const at = (o.now ?? (() => new Date()))();
      const r = await purgeExpiredAreas(o.getDb(), at, o.log);
      o.log?.info('업무 영역 자동 영구 삭제', { at: at.toISOString(), purged: r.purged.length, skipped: r.skipped.length });
    },
  });
}
