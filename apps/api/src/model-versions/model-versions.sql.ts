import { and, asc, desc, eq, inArray, lte, notInArray, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema, type DbTx, type WorkRow } from '@neodb/db';
import {
  APPR_DONE_STEPS, MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice, snapHashLabel,
  type ModelSnapshotMeta, type ModelVersionState, type ModelVersionStateEvent,
} from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, type DocRow } from '../approvals/approvals.sql.js';
import type { DocWithHist } from './visible-doc.js';

/**
 * model-versions 읽기 · 알림(T-P2-602) — 버전 행 · 사본 행 · 사본에 연결된 결재 문서 · 고정 순번 문서 재구성 · NOTIFY model_version_state.
 * 표 주인 = modeling(설계 §13.5) — model.model_versions · model.snapshots는 이 모듈과 결재 부수 효과 포트(approvals model-effects)만 쓴다.
 */
type Q = Db | DbTx;
const MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, CP = schema.ydocCheckpoints, UP = schema.ydocUpdates;

export interface VersionRow extends WorkRow {
  areaId: string; ver: number; state: ModelVersionState; baseVer: number | null; rev: number; snapshotId: string | null;
  frozenSeq: number | null; frozenHash: string | null; frozenAt: Date | null; frozenBy: string | null; freezeKey: string | null; freezeExpiresAt: Date | null;
}
const V_COLS = {
  areaId: MV.areaId, ver: MV.ver, state: MV.state, baseVer: MV.baseVer, rev: MV.rev, snapshotId: MV.snapshotId,
  frozenSeq: MV.frozenSeq, frozenHash: MV.frozenHash, frozenAt: MV.frozenAt, frozenBy: MV.frozenBy, freezeKey: MV.freezeKey, freezeExpiresAt: MV.freezeExpiresAt,
  // 작성 상태(0017 — @neodb/db WorkRow, 응답은 workOfRow)
  workSt: MV.workSt, workRev: MV.workRev, workStartAt: MV.workStartAt, workDoneAt: MV.workDoneAt, workDoneBy: MV.workDoneBy,
};

export async function versionRow(db: Q, areaId: string, ver: number, lock: 'update' | 'share' | null = null): Promise<VersionRow | null> {
  const q = db.select(V_COLS).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  const [r] = lock ? await q.for(lock) : await q;
  return (r as VersionRow | undefined) ?? null;
}

export async function versionRows(db: Q, areaId: string): Promise<VersionRow[]> {
  return (await db.select(V_COLS).from(MV).where(eq(MV.areaId, areaId)).orderBy(desc(MV.ver))) as VersionRow[];
}

/** 그 영역 · 버전의 진행 중(끝나지 않은) 모델 확정 신청 문서 번호 — 없으면 null(BH-model-358 중복 신청 안내) */
export async function openModelDocId(db: Q, areaId: string, ver: number): Promise<string | null> {
  const [r] = await db.select({ id: D.id }).from(D)
    .where(and(eq(D.type, 'model'), eq(D.area, areaId), eq(D.modelVer, ver), notInArray(D.step, [...APPR_DONE_STEPS])))
    .orderBy(desc(D.createdAt)).limit(1);
  return r?.id ?? null;
}

export interface SnapRow {
  id: string; areaId: string; ver: number; hash: string; body: Record<string, unknown>; seq: number; typeRulesVer: number;
  namingTemplateId: string | null; namingTemplateVer: number | null; baseVer: number | null; baseHash: string | null;
  origin: 'submit' | 'legacy'; checkVer: number | null; by: string; at: Date;
}
const S_COLS = {
  id: SNAP.id, areaId: SNAP.areaId, ver: SNAP.ver, hash: SNAP.hash, body: SNAP.body, seq: SNAP.seq, typeRulesVer: SNAP.typeRulesVer,
  namingTemplateId: SNAP.namingTemplateId, namingTemplateVer: SNAP.namingTemplateVer, baseVer: SNAP.baseVer, baseHash: SNAP.baseHash,
  origin: SNAP.origin, checkVer: SNAP.checkVer, by: SNAP.by, at: SNAP.at,
};

export async function snapRowsByIds(db: Q, ids: readonly string[]): Promise<SnapRow[]> {
  if (!ids.length) return [];
  return (await db.select(S_COLS).from(SNAP).where(inArray(SNAP.id, [...ids]))) as SnapRow[];
}
export async function snapRow(db: Q, id: string): Promise<SnapRow | null> {
  return (await snapRowsByIds(db, [id]))[0] ?? null;
}
/** 그 버전 · 그 해시 사본 전부(가장 최근 먼저 — at · id 내림차순) */
export async function snapRowsByHash(db: Q, areaId: string, ver: number, hash: string): Promise<SnapRow[]> {
  return (await db.select(S_COLS).from(SNAP).where(and(eq(SNAP.areaId, areaId), eq(SNAP.ver, ver), eq(SNAP.hash, hash))).orderBy(desc(SNAP.at), desc(SNAP.id))) as SnapRow[];
}
/** 비교 기준 확정본 본문 — 그 버전 · 그 해시 사본(가장 최근) */
export async function baseBody(db: Q, areaId: string, base: { ver: number | null; hash: string | null }): Promise<Record<string, unknown> | null> {
  if (base.ver === null || !base.hash) return null;
  const [r] = await db.select({ body: SNAP.body }).from(SNAP).where(and(eq(SNAP.areaId, areaId), eq(SNAP.ver, base.ver), eq(SNAP.hash, base.hash))).orderBy(desc(SNAP.at), desc(SNAP.id)).limit(1);
  return r?.body ?? null;
}

const iso = (d: Date | string) => (d instanceof Date ? d : new Date(d)).toISOString();

/** 사본 행 → 계약 ModelSnapshotMeta(해시는 sha256: 접두 꼴) */
export function metaOf(s: SnapRow): ModelSnapshotMeta {
  return {
    id: s.id, areaId: s.areaId, ver: s.ver, hash: snapHashLabel(s.hash), seq: Number(s.seq), typeRulesVer: s.typeRulesVer,
    namingTemplateId: s.namingTemplateId, namingTemplateVer: s.namingTemplateVer, baseVer: s.baseVer, baseHash: s.baseHash ? snapHashLabel(s.baseHash) : null,
    origin: s.origin, checkVer: s.checkVer, by: s.by, at: iso(s.at),
  };
}

/** 사본마다 연결된 모델 결재 문서(+ 이력) — 0009 연결 규칙상 한 사본에 여럿일 수 있다 */
export async function docsOfSnapshots(db: Q, ids: readonly string[]): Promise<Map<string, DocWithHist[]>> {
  const out = new Map<string, DocWithHist[]>(ids.map((i) => [i, []]));
  if (!ids.length) return out;
  const rows = (await db.select(DOC_COLS).from(D).where(and(inArray(D.snapshotId, [...ids]), eq(D.type, 'model'))).orderBy(desc(D.createdAt), desc(D.id))) as DocRow[];
  const hist = await loadHist(db, rows.map((r) => r.id));
  for (const r of rows) out.get(r.snapshotId!)?.push({ row: r, hist: hist.get(r.id) ?? [] });
  return out;
}

/**
 * 고정 순번 문서 — 602c가 남긴 submit 체크포인트(label = 멱등 키, 순번 = 고정 순번)가 있으면 그것에서, 없으면 순번 ≤ seq인 마지막 체크포인트 + 그 뒤 (cp, seq] 갱신 재생.
 * 아무것도 없으면 빈 문서(아직 열지 않은 버전).
 */
export async function docAtSeq(db: Q, areaId: string, ver: number, seq: number, key: string): Promise<Y.Doc> {
  const where = and(eq(CP.areaId, areaId), eq(CP.ver, ver), lte(CP.seq, seq));
  const [submit] = await db.select({ seq: CP.seq, state: CP.state }).from(CP).where(and(where, eq(CP.kind, 'submit'), eq(CP.label, key), eq(CP.seq, seq))).limit(1);
  const [cp] = submit ? [submit] : await db.select({ seq: CP.seq, state: CP.state }).from(CP).where(where).orderBy(desc(CP.seq), asc(CP.kind)).limit(1);
  const from = cp ? Number(cp.seq) : 0;
  const ups = from < seq
    ? await db.select({ update: UP.update }).from(UP).where(and(eq(UP.areaId, areaId), eq(UP.ver, ver), sql`${UP.seq} > ${from}`, lte(UP.seq, seq))).orderBy(asc(UP.seq))
    : [];
  const parts = [...(cp ? [new Uint8Array(cp.state)] : []), ...ups.map((u) => new Uint8Array(u.update))];
  const doc = new Y.Doc();
  if (parts.length) Y.applyUpdate(doc, parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts));
  return doc;
}

/** NOTIFY model_version_state — 신호일 뿐(collab은 받으면 DB를 다시 읽는다). 같은 트랜잭션이면 커밋 때 나간다 */
export async function notifyVersion(tx: Q, n: { areaId: string; ver: number; event: ModelVersionStateEvent; state: ModelVersionState; seq: number | null; hash: string | null; docId: string | null }) {
  const payload = encodeModelVersionStateNotice({ ...n, at: new Date().toISOString() });
  await tx.execute(sql`select pg_notify(${MODEL_VERSION_STATE_CHANNEL}, ${payload})`);
}
