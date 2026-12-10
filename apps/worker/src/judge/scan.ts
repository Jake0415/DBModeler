// 판정 훑기(judge.scan — T-P2-502, 설계 §13.3 · D-055 ①). 할 일만 찾는다(가볍게): 영역 · 버전마다 짓기 방식을 정해 judge.build를 넣는다.
// 깨우는 길: 1분 cron(안전망) · 주기 보내기(JUDGE_SCAN_INTERVAL_SEC, 기본 5초) · LISTEN neodb_judge_wake(503b 재구축 · 적용) · outbox dict.applied.
// collab은 저장 훅 · NOTIFY를 내지 않는다 — 작업본 저장은 최신 순번(ydoc_updates PK 색인)으로 알아챈다(확인 필요 1, 트리거는 F-557 P6).
import { JUDGE_RULES_VER } from '@neodb/domain';
import { affectedItems, dirtySince, markJudgeHead, readJudgeGens, type Db, type DbTx, type JudgeGensNow } from '@neodb/db';
import { sql } from 'drizzle-orm';
import { errText, type Logger } from '../log.js';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import type { JudgeBuildData } from './build.js';
import { decideTarget, gensBehind, headDirty, needsFull, type DirtyRef, type ScanDecision, type ScanHead, type ScanTarget } from './plan.js';

export const JUDGE_SCAN = 'judge.scan';
/** 훑기는 하나만 대기 · 실행(겹쳐 쌓이지 않음) */
export const JUDGE_SCAN_KEY = 'scan';
/** 안전망 예약 — 1분마다(UTC) */
export const JUDGE_SCAN_CRON = '* * * * *';
/** 깨우기 채널 — 503b(apps/api)의 재구축 요청 · 적용이 pg_notify로 보낸다. 두 앱이 같은 문자열(시험으로 고정 — domain 상수로 옮기는 일은 followup) */
export const JUDGE_WAKE_CHANNEL = 'neodb_judge_wake';

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/**
 * 투영 대상 — 영역(삭제 보관 제외)마다 edit · review 버전 + 마지막 confirmed 하나(D-055 · 확인 필요 6 — 그보다 오래된 확정본은 머리를 만들지 않는다).
 * 확정본 · 제출본인데 스냅샷이 없는 버전은 뺀다(지을 원본이 없음). maxSeq = 작업본 최신 순번(갱신 · 체크포인트 중 큰 값 — loadDoc의 순번과 같음).
 */
export async function loadScanTargets(db: Db | DbTx): Promise<ScanTarget[]> {
  const rows = rowsOf<{
    area_id: string; ver: number; state: ScanTarget['state']; snap_hash: string | null; max_seq: string;
    src_kind: ScanHead['srcKind'] | null; src_seq: string | null; h_hash: string | null; dict_gen: string | null; type_gen: string | null; policy_gen: string | null; rules_ver: number | null; h_state: ScanHead['state'] | null; h_at: string | null;
  }>(await db.execute(sql`
    select v.area_id, v.ver, v.state, s.hash snap_hash,
      greatest(coalesce((select max(u.seq) from model.ydoc_updates u where u.area_id = v.area_id and u.ver = v.ver), 0),
               coalesce((select max(c.seq) from model.ydoc_checkpoints c where c.area_id = v.area_id and c.ver = v.ver), 0)) max_seq,
      h.src_kind, h.src_seq, h.snap_hash h_hash, h.dict_gen, h.type_gen, h.policy_gen, h.rules_ver, h.state h_state, h.updated_at::text h_at
    from model.model_versions v
    join catalog.areas a on a.id = v.area_id and a.deleted_at is null
    left join model.snapshots s on s.id = v.snapshot_id
    left join model.judge_heads h on h.area_id = v.area_id and h.ver = v.ver
    where (v.state = 'edit' or s.hash is not null)
      and (v.state <> 'confirmed' or v.ver = (select max(c.ver) from model.model_versions c where c.area_id = v.area_id and c.state = 'confirmed'))
    order by v.area_id, v.ver`));
  return rows.map((r) => ({
    areaId: r.area_id, ver: Number(r.ver), state: r.state, snapHash: r.snap_hash, maxSeq: Number(r.max_seq),
    head: r.src_kind === null ? null : {
      srcKind: r.src_kind, srcSeq: r.src_seq === null ? null : Number(r.src_seq), snapHash: r.h_hash,
      dictGen: Number(r.dict_gen), typeGen: Number(r.type_gen), policyGen: Number(r.policy_gen), rulesVer: Number(r.rules_ver), state: r.h_state!, ...(r.h_at ? { at: r.h_at } : {}),
    },
  }));
}

export interface ScanPlan { gens: JudgeGensNow; targets: ScanTarget[]; decisions: ScanDecision[]; dirtyRows: number }

/**
 * 훑기 계획 — REPEATABLE READ · 읽기 전용 트랜잭션 하나에서 세대 · 대상 · 바뀐 참조 · 영향 항목을 같은 시점으로 읽는다
 * (세대와 바뀐 참조를 다른 시점에 읽으면 새 세대의 참조를 놓친 채 머리 세대만 올릴 수 있다).
 */
export async function planScan(db: Db, rulesVer: number = JUDGE_RULES_VER): Promise<ScanPlan> {
  return db.transaction(async (tx) => {
    const gens = await readJudgeGens(tx);
    const targets = await loadScanTargets(tx);
    const behind = targets.map((t) => t.head).filter((h): h is ScanHead => !!h && gensBehind(h, gens));
    let dirty: DirtyRef[] = [];
    const affected = new Map<string, number>();
    if (behind.length) {
      const min = { dict: Math.min(...behind.map((h) => h.dictGen)), type: Math.min(...behind.map((h) => h.typeGen)), policy: Math.min(...behind.map((h) => h.policyGen)) };
      dirty = await dirtySince(tx, min);
      // 항목 단위 참조(policy · * 없는 머리들)의 합집합으로 영향 항목을 한 번에 — 넓게 고르면 짓기가 자기 스냅샷에서 다시 좁힌다
      const refs = new Map<string, DirtyRef>();
      for (const h of behind) {
        const mine = headDirty(h, dirty);
        if (!needsFull(mine)) for (const r of mine) refs.set(`${r.refKind}\u0000${r.refKey}`, r);
      }
      if (refs.size) for (const x of await affectedItems(tx, [...refs.values()])) affected.set(`${x.areaId}:${x.ver}`, (affected.get(`${x.areaId}:${x.ver}`) ?? 0) + 1);
    }
    const decisions = targets.map((t) => decideTarget(t, gens, dirty, affected.get(`${t.areaId}:${t.ver}`) ?? 0, rulesVer));
    const [c] = rowsOf<{ n: string }>(await tx.execute(sql`select count(*) n from model.judge_dirty`));
    return { gens, targets, decisions, dirtyRows: Number(c?.n ?? 0) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export interface ScanDeps {
  db: Db;
  log: Logger;
  /** judge.build 보내기(singletonKey = <areaId>:<ver>) — 억제되면 null */
  sendBuild(data: JudgeBuildData): Promise<string | null>;
  /** 판정 규칙 판(기본 JUDGE_RULES_VER) */
  rulesVer?: number;
}

export interface ScanResult { targets: number; sent: number; full: number; items: number; marked: number; staled: number; dirtyDeleted: number; dirtyLeft: number; ms: number }

/**
 * 훑기 한 번 — 계획(한 스냅샷) → 머리 표시 · 짓기 보내기 → 바뀐 참조 정리.
 * - markStale: 세대가 올랐는데 아직 짓지 못한 fresh 머리를 stale로(상태만 — R1-01, 503b 목록 head.stale ‘판정 갱신 중’).
 * - mark: 영향 항목 0 — 머리 기준만 계획 세대로 올린다(markJudgeHead fresh — 집계 · 구축 시각은 그대로). 계획 때 본 머리가 그대로일 때만(markIfUnchanged — TPG6F16-02).
 * - 정리(할 일 8 · 확인 필요 5): 종류마다 대상 머리 세대 중 가장 낮은 값 이하인 행만 지운다(모든 머리가 따라잡은 세대). 대상 머리가 없으면 계획 세대 이하 전부
 *   (머리 없는 영역은 full로 지으므로 기다리지 않는다). 대상 밖 머리(지난 확정본)는 기다리지 않는다.
 */
export async function runJudgeScan(deps: ScanDeps): Promise<ScanResult> {
  const t0 = Date.now();
  const plan = await planScan(deps.db, deps.rulesVer ?? JUDGE_RULES_VER);
  return applyScanPlan(deps, plan, t0);
}

/** 계획 적용 — 머리 표시 · 짓기 보내기 · 바뀐 참조 정리(runJudgeScan의 뒤쪽. 계획과 적용 사이에 끼어든 쓰기를 시험할 수 있게 나눔 — TPG6F16-02) */
export async function applyScanPlan(deps: ScanDeps, plan: ScanPlan, t0: number = Date.now()): Promise<ScanResult> {
  const out: ScanResult = { targets: plan.targets.length, sent: 0, full: 0, items: 0, marked: 0, staled: 0, dirtyDeleted: 0, dirtyLeft: 0, ms: 0 };
  for (let i = 0; i < plan.targets.length; i += 1) {
    const t = plan.targets[i]!;
    const d = plan.decisions[i]!;
    if (d.action === 'none') continue;
    const h = t.head;
    const basis = h ? { srcKind: h.srcKind, srcSeq: h.srcSeq, snapHash: h.snapHash, gens: plan.gens, rulesVer: h.rulesVer } : null;
    try {
      if (d.action === 'mark') {
        if (basis && (await markIfUnchanged(deps.db, t, basis))) out.marked += 1;
        continue;
      }
      // 계획 때 본 머리(상태 · 갱신 시각)가 그대로일 때만 stale(F-571 — 계획 뒤 짓기가 같은 세대 fresh를 커밋했으면 덮지 않는다)
      if (d.markStale && basis && (await markIfUnchanged(deps.db, t, basis, 'stale'))) out.staled += 1;
      if ((await deps.sendBuild({ areaId: t.areaId, ver: t.ver, mode: d.mode })) !== null) out.sent += 1;
      if (d.mode === 'full') out.full += 1;
      else out.items += 1;
    } catch (e) {
      deps.log.warn('판정 훑기 — 대상 처리 실패(다음 훑기가 다시 봅니다)', { areaId: t.areaId, ver: t.ver, err: errText(e) });
    }
  }
  const heads = plan.targets.map((t) => t.head).filter((x): x is ScanHead => !!x);
  for (const kind of ['dict', 'type', 'policy'] as const) {
    const upto = heads.length ? Math.min(...heads.map((x) => (kind === 'dict' ? x.dictGen : kind === 'type' ? x.typeGen : x.policyGen))) : plan.gens[kind];
    const r = await deps.db.execute(sql`delete from model.judge_dirty where kind = ${kind} and gen <= ${upto}`);
    out.dirtyDeleted += r.rowCount ?? 0;
  }
  out.dirtyLeft = Math.max(0, plan.dirtyRows - out.dirtyDeleted);
  out.ms = Date.now() - t0;
  if (out.sent || out.marked || out.staled || out.dirtyDeleted) deps.log.info('판정 훑기', { ...out });
  return out;
}

type MarkBasis = Parameters<typeof markJudgeHead>[3]['basis'];
/**
 * mark 적용(TPG6F16-02) — 계획 때 본 머리(상태 · 갱신 시각 updated_at)가 그대로일 때만 기준을 올리고 fresh로(조건부 갱신).
 * 계획과 적용 사이에 결재 트랜잭션(apps/api judge-stale markDictDocHeadsStale — 사전 문서가 끝날 때)이 머리를 stale로 바꿨으면 건너뛴다:
 * 그 stale은 판정 입력(열린 신청)이 바뀌었다는 뜻이라 세대만 올려 fresh로 덮으면 옛 판정이 다시 최신으로 보인다. 다음 훑기가 stale 머리를 full로 다시 짓는다.
 * 잠금 순서는 결재 쪽과 같다(버전 FOR SHARE → 머리 FOR UPDATE) — 결재가 커밋할 때까지 기다린 뒤 커밋된 머리를 다시 읽는다. 갱신 시각이 없는 계획은 적용하지 않는다.
 * markStale도 같은 조건으로 state 'stale'(F-571 — 계획 뒤 짓기가 같은 세대 fresh를 커밋했으면 갱신 시각이 달라 건너뛴다).
 */
export async function markIfUnchanged(db: Db, t: ScanTarget, basis: MarkBasis, state: 'fresh' | 'stale' = 'fresh'): Promise<boolean> {
  const h = t.head;
  if (!h?.at) return false;
  return db.transaction(async (tx) => {
    if (!rowsOf(await tx.execute(sql`select 1 as ok from model.model_versions where area_id = ${t.areaId} and ver = ${t.ver} for share`)).length) return false;
    const [cur] = rowsOf<{ state: string; at: string }>(await tx.execute(sql`select state, updated_at::text as at from model.judge_heads where area_id = ${t.areaId} and ver = ${t.ver} for update`));
    if (!cur || cur.state !== h.state || cur.at !== h.at) return false;
    return markJudgeHead(tx, t.areaId, t.ver, { basis, state });
  });
}

/** 작업 정의 — 하나만 대기 · 실행(singletonKey scan) · 1분 cron 안전망. 실패해도 다음 깨우기가 다시 훑으므로 재시도 1회 */
export function createJudgeScanJob(getDeps: () => ScanDeps): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: JUDGE_SCAN,
    timeoutSec: 120,
    retry: { limit: 1, delaySec: 5, backoff: false },
    dedupeKey: () => JUDGE_SCAN_KEY,
    cron: JUDGE_SCAN_CRON,
    handler: async () => {
      await runJudgeScan(getDeps());
    },
  });
}
