/**
 * outputs 공용(T-P2-702) — 산출물 행 넣기(F-440 대조) · 행 → 응답 · 개인정보 컬럼 · 파일 이름 · Content-Disposition · 감사 문구 · 물리 줄(F-413).
 */
import { and, eq, inArray } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import { exportKindSpec, snapHashLabel, type Actor, type DdlBasisKind, type ErdRenderMeta, type ExportFormat, type ExportKind, type ExportStatus } from '@neodb/domain';

/** 감사 before · after 칸 모양(@neodb/db AuditRowInput) */
export type AuditJsonObject = NonNullable<Parameters<typeof insertAudit>[1]['after']>;
import type { DdlLine } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { REVIEW_STEPS, type Basis, type BasisModel, type SystemInfo } from './basis.js';

type Q = Db | DbTx;
const X = schema.outputExports, SNAP = schema.snapshots, D = schema.documents, MV = schema.modelVersions, DOM = schema.domains, U = schema.users;
export type ExportRow = typeof X.$inferSelect;

/* ---------- 물리 줄(F-413) ---------- */

/** 응답 sql을 \n으로 나눈 물리 줄 수 — rules lineCount(DdlLine 수)와 다를 수 있다(한 줄에 개행이 든 문장) */
export const physLineCount = (sql: string): number => sql.split('\n').length;

/** 물리 줄마다 그 줄이 속한 엔터티 id(rules DdlLine.entityId) — 길이 = physLineCount(lines.map(text).join('\n')) */
export const physLineEntities = (lines: readonly DdlLine[]): (string | null)[] => lines.flatMap((l) => l.text.split('\n').map(() => l.entityId ?? null));

/* ---------- 파일 이름 · 머리 ---------- */

/** 파일 이름 조각 — 경로 · 예약 글자(/ \ : * ? " < > |)와 제어 글자는 _ 로(파일 이름은 저장 경로에 쓰지 않는다 — 키 = exports id) */
/** 파일 이름에 못 쓰는 글자 — 역슬래시 / : * ? " < > | */
const BAD_FILE_CHARS = String.fromCharCode(92) + '/:*?"<>|';
export const safeFilePart = (s: string): string =>
  [...s.normalize('NFC')].map((c) => (c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f || BAD_FILE_CHARS.includes(c) ? '_' : c)).join('').replace(/_+/g, '_').trim() || '_';

/** 테이블 정의서 파일 이름 — 목업 outputs.html 205줄 `${모델 이름}_${산출물}_${v<n> | v<n>_검토용}.xlsx` */
export const tableDefFileName = (o: { area: string; ver: number; basis: DdlBasisKind }): string =>
  `${safeFilePart(o.area)}_테이블 정의서_v${o.ver}${o.basis === 'review' ? '_검토용' : ''}.xlsx`;

/** Content-Disposition — RFC 6266 · 5987: ASCII 대체 filename + UTF-8 filename* */
export function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const enc = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${enc}`;
}

/* ---------- 개인정보 컬럼(29 R-14) ---------- */

/** 범위 안 엔터티(참조 사본 · 지운 항목 제외) — scope pick이면 고른 것만 */
export function scopedEntities(model: BasisModel, scope: 'area' | 'pick' | 'sys', tables: readonly string[]): BasisModel['entities'][number][] {
  const live = model.entities.filter((e) => !e.ref && !e.del);
  return scope === 'pick' ? live.filter((e) => tables.includes(e.id)) : live;
}

/** 개인정보 도메인(사전 도메인 보안 속성 personal) — 속성 dom은 도메인 id 또는 이름 */
export async function personalDomains(db: Q): Promise<Set<string>> {
  const rows = await db.select({ id: DOM.id, name: DOM.name }).from(DOM).where(eq(DOM.personal, true));
  return new Set(rows.flatMap((r) => [r.id, r.name]));
}

/**
 * 개인정보 출처 판정(TP3502-02 — 목업 app.js secL: 도메인 상속 / 직접 지정) — 'dom' = 개인정보 도메인(id · 이름) 상속,
 * 'direct' = 속성 자체 지정(자기 키 sec가 비지 않은 글자 또는 true), 아니면 null. 도메인 상속이 먼저.
 * worker 개인정보 컬럼 목록(apps/worker/src/outputs/generators.ts piiSourceOf)과 같은 규칙 — 두 쪽 시험이 같은 고정 입력으로 같은 결과를 단언한다.
 */
export function piiSourceOf(a: object, personal: ReadonlySet<string>): 'dom' | 'direct' | null {
  const own = (k: string) => (Object.hasOwn(a, k) ? (a as Record<string, unknown>)[k] : undefined);
  const dom = own('dom');
  if (typeof dom === 'string' && dom && personal.has(dom)) return 'dom';
  const sec = own('sec');
  return sec === true || (typeof sec === 'string' && sec.trim() !== '') ? 'direct' : null;
}

/** 개인정보 컬럼 — `<테이블 물리명>.<컬럼 물리명>`(물리명이 없으면 논리명) 목록, 테이블 · 컬럼 순 */
export function piiColumns(entities: readonly BasisModel['entities'][number][], personal: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const e of entities) for (const a of e.attrs) {
    if (a.del) continue;
    if (piiSourceOf(a, personal)) out.push(`${e.phys || e.name}.${a.phys || a.name}`);
  }
  return out;
}

/* ---------- 감사 문구(R-14 · 목업 ddl.html 337줄 · outputs.html 205줄) ---------- */

export function exportAct(kind: ExportKind, basis: 'confirmed' | 'review'): string {
  return `내려받기 — ${kind === 'ddl' ? 'DDL' : '테이블 정의서'}${basis === 'review' ? ' (검토용)' : ''}`;
}

/** why — ‘<시스템> · <n>줄 · 결재 <문서> · 스냅숏 <해시>’, 결재 문서 없는 확정본은 ‘v<n> 확정본 · 결재 문서 기록 없음’, 개인정보면 ‘ · 개인정보 <n>개 · 사유 <사유>’ */
export function exportWhy(o: { system: string; lines?: number | null; ver: number; basis: 'confirmed' | 'review'; docId: string | null; hash: string; pii: number; reason: string | null }): string {
  const src = o.basis === 'review'
    ? `v${o.ver} 제출 사본 · 결재 ${o.docId ?? '—'} — 검토용`
    : o.docId ? `결재 ${o.docId}` : `v${o.ver} 확정본 · 결재 문서 기록 없음`;
  const parts = [o.system, ...(o.lines != null ? [`${o.lines}줄`] : []), src, `스냅숏 ${o.hash}`];
  // F-1015 — 사유는 why에 한 번(개인정보 열이 없어도 받은 사유는 남긴다 — 감사 after에는 싣지 않는다)
  return parts.join(' · ') + (o.pii > 0 ? ` · 개인정보 ${o.pii}개` : '') + (o.pii > 0 || o.reason ? ` · 사유 ${o.reason ?? ''}` : '');
}

export async function writeAudit(tx: DbTx, actor: Actor, ip: string | null, a: { act: string; target: string; why: string; sysCode: string; after?: AuditJsonObject | null; result?: 'ok' | 'denied' }): Promise<void> {
  // 감사 실패는 업무 변경(산출물 행)과 함께 되돌린다 — x-errors에 SERVER_AUDIT_FAILED가 없어 500 SERVER_INTERNAL
  await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip, kind: 'work', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: null, after: a.after ?? null, ...(a.result ? { result: a.result } : {}) });
}

/* ---------- 산출물 행 ---------- */

export interface ExportInsert {
  kind: ExportKind; system: SystemInfo; areaId: string; basis: Basis; preset: 'create' | 'alter' | null; options: Record<string, unknown>;
  fileName: string; fileSha256: string | null; bytes: number | null; lineCount: number | null; piiCols: string[]; reason: string | null;
  by: string; status: ExportStatus; rendererVer: number;
  /** T-P3-501 — 파일 형식(없으면 비움 = 그 종류의 첫 형식, 옛 종류만) · 선택한 테이블(빈 배열 = 업무 영역 전체) */
  format?: ExportFormat | null; entityIds?: readonly string[];
}

/** 대조 실패(버그) — 500 */
export class ExportMismatchError extends Error { override name = 'ExportMismatchError'; }

/**
 * 산출물 행을 넣는 한 함수(F-440) — 같은 트랜잭션에서 영역 · 버전 = 그 스냅샷 행의 값, review면 문서의 snapshot_id = 이 행 snapshot_id(진행 중),
 * confirmed면 model_versions(area, ver).snapshot_id = 이 행 snapshot_id(confirmed)를 대조한다. 다르면 ExportMismatchError(500 — 행 없음).
 */
export async function insertExport(tx: DbTx, x: ExportInsert): Promise<ExportRow> {
  const b = x.basis;
  if (b.kind !== 'confirmed' && b.kind !== 'review') throw new ExportMismatchError(`내려받을 수 없는 기준(${b.kind})으로 산출물 행을 넣으려 했습니다`);
  if (!b.snapshotId || !b.snapshotHex) throw new ExportMismatchError('스냅샷 행이 없는 기준으로 산출물 행을 넣으려 했습니다');
  const [s] = await tx.select({ areaId: SNAP.areaId, ver: SNAP.ver, hash: SNAP.hash }).from(SNAP).where(eq(SNAP.id, b.snapshotId));
  if (!s || s.areaId !== x.areaId || s.ver !== b.ver || s.hash !== b.snapshotHex) throw new ExportMismatchError('산출물의 영역 · 버전 · 해시가 스냅샷 행과 다릅니다');
  if (b.kind === 'review') {
    const [d] = b.docId ? await tx.select({ snapshotId: D.snapshotId, area: D.area }).from(D).where(and(eq(D.id, b.docId), inArray(D.step, [...REVIEW_STEPS]))) : [];
    if (!d || d.snapshotId !== b.snapshotId || d.area !== x.areaId) throw new ExportMismatchError('결재 문서의 제출 사본이 산출물 스냅샷과 다릅니다');
  } else {
    const [v] = await tx.select({ state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, x.areaId), eq(MV.ver, b.ver)));
    if (!v || v.state !== 'confirmed' || v.snapshotId !== b.snapshotId) throw new ExportMismatchError('확정 버전의 스냅샷이 산출물 스냅샷과 다릅니다');
  }
  const [row] = await tx.insert(X).values({
    kind: x.kind, systemCode: x.system.code, areaId: x.areaId, ver: b.ver, basisKind: b.kind, docId: b.kind === 'review' ? b.docId : b.docId,
    snapshotId: b.snapshotId, snapshotHash: b.snapshotHex, dbms: x.system.dbms, preset: x.preset, options: x.options,
    typeRulesVer: b.typeRulesVer, namingTemplateId: b.namingTemplate.id, namingTemplateVer: b.namingTemplate.ver, rendererVer: x.rendererVer,
    fileName: x.fileName, fileSha256: x.fileSha256, bytes: x.bytes, lineCount: x.lineCount, piiCols: x.piiCols, reason: x.reason, by: x.by, status: x.status,
    format: x.format ?? null, entityIds: [...(x.entityIds ?? [])],
  }).returning();
  return row!;
}

export interface ExportDto {
  id: string; kind: ExportKind; systemCode: string; areaId: string; ver: number; basisKind: 'confirmed' | 'review'; docId: string | null; snapshotHash: string;
  dbms: ExportRow['dbms']; preset: ExportRow['preset']; options: Record<string, unknown>; typeRulesVer: number; namingTemplate: { id: string; ver: number }; rendererVer: number;
  fileName: string; fileSha256: string | null; bytes: number | null; lineCount: number | null; piiCols: number; reason: string | null; by: string; at: string; status: ExportStatus; byName?: string;
  format: ExportFormat; entityIds: string[] | null; renderMeta: ErdRenderMeta | null;
}

/** 행 → 응답(EXPORT_API_COLUMNS 대응 표) — docId는 호출 쪽이 열람 판정으로 가린다 */
export function toExport(r: ExportRow, byName: string | undefined, docId: string | null = r.docId): ExportDto {
  return {
    id: r.id, kind: r.kind, systemCode: r.systemCode, areaId: r.areaId, ver: r.ver, basisKind: r.basisKind, docId, snapshotHash: snapHashLabel(r.snapshotHash),
    dbms: r.dbms, preset: r.preset, options: r.options ?? {}, typeRulesVer: r.typeRulesVer, namingTemplate: { id: r.namingTemplateId, ver: r.namingTemplateVer },
    rendererVer: r.rendererVer, fileName: r.fileName, fileSha256: r.fileSha256, bytes: r.bytes, lineCount: r.lineCount, piiCols: r.piiCols.length, reason: r.reason,
    by: r.by, at: r.at.toISOString(), status: r.status, ...(byName !== undefined ? { byName } : {}),
    // T-P3-501 칸 — render_nonce · file_key · snapshot_id는 내보내지 않는다(EXPORT_INTERNAL_COLUMNS)
    format: r.format ?? exportKindSpec(r.kind).formats[0]!, entityIds: r.entityIds.length ? [...r.entityIds] : null,
    renderMeta: r.kind === 'erd' && r.status === 'done' && r.renderMeta ? (r.renderMeta as unknown as ErdRenderMeta) : null,
  };
}

/** 사용자 이름(지워진 계정은 없음 → byName 생략) */
export async function userNames(db: Q, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}
