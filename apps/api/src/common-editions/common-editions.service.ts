/**
 * 공통표준 새 판(T-P3-602a · SC-18) — 올리기 · 조회 · 고르기 · 코드값 보완 · 신청 · 취소 · 충돌 보고서.
 * 읽기 · 비교 · 반영은 worker(intake.common_read · intake.common_apply), 결재 문서는 approvals 공개 명령(createCommon — 같은 트랜잭션)이 한다.
 * 권한은 가드(@Can) + 여기서 지금 DB의 계정으로 다시. 고치기 · 신청 · 취소는 올린 사람만(남의 것은 404).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt, or, sql, type SQL } from 'drizzle-orm';
import { insertAudit, type DbTx } from '@neodb/db';
import { commonBatchNo, commonDocTitle, type Actor, type AuditValues, type CommonChange, type CommonCounts, type CommonDiffRow, type CommonIssue, type CommonKind, type CommonValue, type DictCodeValueIn } from '@neodb/domain';
import { codeSpecOf, codeSupplementProblems, commonCounts, commonReportCsv, commonRoundProblem, commonSeen, commonSubmitDeny, commonUploadDeny } from '@neodb/rules';
import type { ApprovalCreateInput } from '../approvals/approvals-input.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { currentBasis } from '../dict-batch/dict-batch-ctx.js';
import { dictUploadKey } from '../dict-batch/dict-batch-files.js';
import { freshMe, freshWriter, type WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { attachment } from '../dict-batch/xlsx-write.js';
import { filesDir, keyPath } from '../model-imports/access.js';
import type { ReceivedEdition } from './common-editions-files.js';
import { badFormat, encodeCursor, isUuid, parseList, parsePick, parseRows, parseSubmit, parseSupplement } from './common-editions-input.js';
import { refProblems } from './common-editions-submit-check.js';
import {
  CB, CR, LATEST, ORIGIN_KEY, batchDtos, commonToken, loadBasis, openCommonDoc, publicValues, rowDto, rowsOf, tarr, useCounts, usedRetired, usesPartial,
  type BatchRow, type CommonBatchDto, type CommonRowDto, type Q, type RowOrigin, type RowRow, type Viewer,
} from './common-editions.sql.js';

const notFound = () => fail('NOT_FOUND');
const state = (action: string, detail: Record<string, unknown>) => fail('CONFLICT_STATE', { action }, { detail });
type Fields = CommonDiffRow['fields'];

@Injectable()
export class CommonEditionsService {
  constructor(@InjectDb() private readonly db: Db, private readonly approvals: ApprovalsService) {}

  /* ---------- 공통 ---------- */

  private async viewer(q: Q, actor: Actor): Promise<Viewer> {
    return freshMe(q, actor, ['dict.view']);
  }
  private async writer(tx: DbTx, actor: Actor, origin: WriteOrigin, perm: 'dict.view' | 'dict.common'): Promise<Viewer> {
    const { rctx, me } = await freshWriter(tx, actor, origin, [perm]);
    return { rctx, me, names: new Map(rctx.users.map((u) => [u.id, u.name])) };
  }
  private async visible(q: Q, me: Actor, id: string): Promise<BatchRow> {
    if (!isUuid(id)) throw notFound();
    const [b] = await q.select().from(CB).where(eq(CB.id, id));
    if (!b || (b.status !== 'submitted' && b.by !== me.id)) throw notFound();
    return b;
  }
  /** 자기 묶음을 잠근다 — 신청했거나 취소한 것은 409 */
  private async own(tx: DbTx, me: Actor, id: string, ok: readonly BatchRow['status'][], rev: number): Promise<BatchRow> {
    if (!isUuid(id)) throw notFound();
    const [b] = await tx.select().from(CB).where(eq(CB.id, id)).for('no key update');
    if (!b || b.by !== me.id) throw notFound();
    if (!ok.includes(b.status)) throw state('처리', { status: b.status });
    if (Number(b.rev) !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(b.rev) } });
    return b;
  }
  private async dto(q: Q, v: Viewer, b: BatchRow): Promise<CommonBatchDto> {
    return (await batchDtos(q, v, [b]))[0]!;
  }
  private async bump(tx: DbTx, b: BatchRow, set: Partial<typeof CB.$inferInsert> = {}): Promise<BatchRow> {
    return (await tx.update(CB).set({ ...set, rev: Number(b.rev) + 1, updatedAt: new Date() }).where(eq(CB.id, b.id)).returning())[0]!;
  }
  private async audit(tx: Q, me: Actor, origin: WriteOrigin, act: string, target: string, why: string, after?: AuditValues): Promise<void> {
    await insertAudit(tx as DbTx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act, target, why, sysCode: null, before: null, after: after ?? null });
  }
  /** 409의 이유 — 진행 중 신청의 번호는 볼 수 있을 때만 */
  private async denied(q: Q, me: Actor, action: string, reason: string, docId: string | null) {
    const seen = reason === 'open' && docId !== null && (await docsVisibleTo(q, me.id, [docId])).get(docId);
    return state(action, { reason, ...(seen ? { docId } : {}) });
  }

  /** 멱등 키 차지 · 재생 전 검사 — 권한을 지금 DB의 계정으로. id가 있으면 그 묶음을 올린 사람인지도(저장된 응답을 권한 잃은 사람에게 다시 주지 않는다) */
  async assertScope(actor: Actor, perm: 'dict.view' | 'dict.common', id?: string): Promise<void> {
    const { me } = await freshMe(this.db, actor, [perm]);
    if (id !== undefined && (await this.visible(this.db, me, id)).by !== me.id) throw notFound();
  }
  /** 신청 응답 다시 주기 — 그 문서를 지금도 볼 수 있을 때만 */
  async replaySubmitted(actor: Actor, body: unknown): Promise<unknown> {
    const id = (body as { docId?: string } | null)?.docId;
    if (!id || !(await docsVisibleTo(this.db, actor.id, [id])).get(id)) throw notFound();
    return body;
  }

  /* ---------- 올리기 ---------- */

  async upload(actor: Actor, up: ReceivedEdition, origin: WriteOrigin, now = new Date()): Promise<CommonBatchDto> {
    const fileKey = dictUploadKey(up.sha256, 'xlsx', now), final = keyPath(filesDir(), fileKey);
    return this.db.transaction(async (tx) => {
      const v = await this.writer(tx, actor, origin, 'dict.view');
      const { current } = await loadBasis(tx);
      const open = await openCommonDoc(tx);
      const deny = commonUploadDeny({ ver: up.ver, current, open: open !== null });
      if (deny) throw await this.denied(tx, v.me, '업로드', deny, open);
      const [seq] = rowsOf<{ n: string }>(await tx.execute(sql`select nextval('intake.common_batch_no_seq') as n`));
      const id = randomUUID(), no = commonBatchNo(new Date(now.getTime() + 9 * 3_600_000).getUTCFullYear(), Number(seq!.n));
      const [b] = await tx.insert(CB).values({
        id, no, status: 'reading', ver: up.ver, baseVer: current?.ver ?? null, by: v.me.id, fileName: up.fileName, fileKey, fileSha256: up.sha256, fileBytes: up.bytes, createdAt: now, updatedAt: now,
      }).returning();
      await this.audit(tx, v.me, origin, '공통표준 원본 올리기', `${no}(${up.fileName})`, `${up.ver} · ${up.bytes}바이트 · sha256 ${up.sha256.slice(0, 12)}`, { no, ver: up.ver, fileName: up.fileName, fileSha256: up.sha256, fileBytes: up.bytes });
      await putOutbox(tx, { bizKey: `commonbatch:${id}:read:1`, topic: 'intake.read', payload: { commonBatchId: id, rev: 1 } });
      await fs.promises.mkdir(path.dirname(final), { recursive: true });
      if (!fs.existsSync(final)) await fs.promises.rename(up.tmpPath, final).catch(async () => { await fs.promises.copyFile(up.tmpPath, final); });
      return this.dto(tx, v, b!);
    });
  }

  /* ---------- 조회 ---------- */

  async list(actor: Actor, raw: Record<string, unknown>): Promise<{ items: CommonBatchDto[]; nextCursor: string | null }> {
    const q = parseList(raw);
    const v = await this.viewer(this.db, actor);
    const us = sql<string>`to_char(${CB.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const where: SQL[] = [sql`(${CB.status} = 'submitted' or (${CB.by} = ${v.me.id} and ${CB.status} <> 'discarded'))`];
    if (q.cursor) where.push(sql`(${CB.createdAt}, ${CB.id}) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::uuid)`);
    const rows = await this.db.select({ b: CB, us }).from(CB).where(and(...where)).orderBy(...LATEST).limit(q.limit + 1);
    const page = rows.slice(0, q.limit), last = page[page.length - 1];
    return { items: await batchDtos(this.db, v, page.map((r) => r.b)), nextCursor: rows.length > q.limit && last ? encodeCursor([last.us, last.b.id]) : null };
  }

  async get(actor: Actor, id: string): Promise<CommonBatchDto> {
    const v = await this.viewer(this.db, actor);
    return this.dto(this.db, v, await this.visible(this.db, v.me, id));
  }

  async listRows(actor: Actor, id: string, raw: Record<string, unknown>): Promise<{ items: CommonRowDto[]; nextCursor: string | null }> {
    const q = parseRows(raw);
    const v = await this.viewer(this.db, actor);
    const b = await this.visible(this.db, v.me, id);
    const where: SQL[] = [eq(CR.batchId, b.id), gt(CR.n, q.after)];
    if (q.change) where.push(eq(CR.change, q.change));
    if (q.kind) where.push(eq(CR.kind, q.kind));
    if (q.picked !== undefined) where.push(eq(CR.picked, q.picked));
    if (q.level === 'block') where.push(eq(CR.level, 'block'));
    if (q.level === 'warn') {
      const used = q.change && q.change !== 'retire' ? [] : await usedRetired(this.db, v, b.id);
      where.push(or(eq(CR.level, 'warn'), sql`(${CR.change} = 'retire' and ${CR.level} is null and ${CR.itemId} = any(${tarr(used)}))`)!);
    }
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(or(sql`${CR.name} ilike ${like}`, sql`${CR.abbr} ilike ${like}`)!);
    }
    const rows = await this.db.select().from(CR).where(and(...where)).orderBy(asc(CR.n)).limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const uses = await useCounts(this.db, v, page), partial = usesPartial(v);
    return { items: page.map((r) => rowDto(r, uses, partial)), nextCursor: rows.length > q.limit ? String(page[page.length - 1]!.n) : null };
  }

  async exportConflicts(actor: Actor, id: string, origin: WriteOrigin): Promise<{ body: Buffer; disposition: string }> {
    const v = await this.viewer(this.db, actor);
    const b = await this.visible(this.db, v.me, id);
    const rows = await this.db.select().from(CR).where(and(eq(CR.batchId, b.id), or(sql`${CR.issues} <> '[]'::jsonb`, eq(CR.change, 'retire')))).orderBy(asc(CR.n));
    const uses = await useCounts(this.db, v, rows);
    const csv = commonReportCsv(rows.map((r) => ({ change: r.change, kind: r.kind, name: r.name, itemId: r.itemId, issues: commonSeen({ change: r.change, issues: r.issues as CommonIssue[] }, uses.get(`${r.kind}:${r.itemId}`) ?? 0).issues })));
    const { baseRound } = await this.dto(this.db, v, b);
    const file = `충돌검토_공통표준_${b.round ?? (baseRound ?? 0) + 1}차_${b.ver}.csv`;
    try {
      await this.audit(this.db, v.me, origin, '공통표준 충돌 검토 내려받기', `${b.no}(${b.fileName})`, file);
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내려받기' });
    }
    return { body: Buffer.from(csv, 'utf8'), disposition: attachment(file) };
  }

  /* ---------- 고르기 · 보완 · 취소 ---------- */

  async pick(actor: Actor, id: string, rev: number, raw: unknown, origin: WriteOrigin): Promise<CommonBatchDto> {
    const p = parsePick(raw);
    return this.db.transaction(async (tx) => {
      const v = await this.writer(tx, actor, origin, 'dict.common');
      const b = await this.own(tx, v.me, id, ['ready'], rev);
      const where: SQL[] = [eq(CR.batchId, b.id)];
      if ('keys' in p) where.push(sql`${CR.key} = any(${tarr(p.keys)})`);
      else {
        if (p.all.change) where.push(eq(CR.change, p.all.change));
        if (p.all.kind) where.push(eq(CR.kind, p.all.kind));
      }
      if (p.picked) where.push(sql`${CR.level} is distinct from 'block'`);
      await tx.update(CR).set({ picked: p.picked }).where(and(...where));
      return this.dto(tx, v, await this.bump(tx, b));
    });
  }

  async setSupplement(actor: Actor, id: string, codeId: string, rev: number, raw: unknown, origin: WriteOrigin): Promise<CommonBatchDto> {
    const vals = parseSupplement(raw);
    return this.db.transaction(async (tx) => {
      const v = await this.writer(tx, actor, origin, 'dict.common');
      const b = await this.own(tx, v.me, id, ['ready'], rev);
      const [code] = rowsOf<{ id: string; ver: number; name: string; abbr: string; dom: string | null; dataType: string | null; length: number | null; allowed: string | null; ownType: string | null; ownLength: number | null }>(await tx.execute(sql`
        select c.id, c.ver, c.name, c.abbr, d.name as dom, d.data_type as "dataType", d.length, d.allowed, c.own_type as "ownType", c.own_length as "ownLength"
        from dict.codes c left join dict.domains d on d.id = c.domain_id where c.id = ${codeId} and c.src = 'common' and c.code_type = '행정표준' and c.status = 'active'`));
      if (!code) throw notFound();
      const [row] = await tx.select().from(CR).where(and(eq(CR.batchId, b.id), eq(CR.itemId, codeId), eq(CR.kind, 'code')));
      if (vals.length) {
        const base = rowsOf<DictCodeValueIn>(await tx.execute(sql`select value, meaning, sort, parent_value as "parentValue", status, valid_from::text as "validFrom", valid_to::text as "validTo" from dict.code_values where code_id = ${codeId} order by sort, value`));
        const spec = codeSpecOf({ ...(code.dom ? { dom: code.dom, domain: { dataType: code.dataType ?? '', length: code.length, allowed: code.allowed ?? '' } } : {}), ownType: code.ownType, ownLength: code.ownLength });
        const problems = codeSupplementProblems(base, vals, spec);
        if (problems.length) throw badFormat('values', { problems });
        await this.putSupplement(tx, b.id, code, row, base, vals);
      } else if (row?.supplement) await this.dropSupplement(tx, b.id, row);
      const all = await tx.select({ change: CR.change, kind: CR.kind, issues: CR.issues }).from(CR).where(eq(CR.batchId, b.id));
      const counts = commonCounts(all as Array<{ change: CommonChange; kind: CommonKind; issues: CommonIssue[] }>, (b.counts as unknown as CommonCounts | null)?.satisfied ?? 0);
      const nb = await this.bump(tx, b, { counts: counts as unknown as Record<string, number> });
      await this.audit(tx, v.me, origin, '공통표준 코드값 보완', `${b.no} · ${code.name}(${code.id})`, vals.length ? `코드값 ${vals.length}건` : '보완 뺌');
      return this.dto(tx, v, nb);
    });
  }
  /** 그 코드의 행을 보완 값으로 — 원본에서 온 행이면 되돌릴 값을 함께 둔다 */
  private async putSupplement(tx: DbTx, batchId: string, code: { id: string; ver: number; name: string; abbr: string }, row: RowRow | undefined, base: readonly DictCodeValueIn[], vals: readonly DictCodeValueIn[]): Promise<void> {
    const kept = (row?.values as Record<string, unknown> | undefined)?.[ORIGIN_KEY];
    const origin = row && !row.supplement ? { change: row.change, key: row.key, missing: row.missing, issues: row.issues, level: row.level, picked: row.picked, fields: row.fields, values: row.values } : kept;
    const set = {
      key: `change:${code.id}`, change: 'change' as const, missing: false, supplement: true, picked: true, issues: [], level: null,
      fields: { ...(row?.fields as Fields | undefined), values: { before: base, after: vals } },
      values: { ...publicValues(row?.values), values: vals, ...(origin ? { [ORIGIN_KEY]: origin } : {}) },
    };
    if (row) await tx.update(CR).set(set as never).where(and(eq(CR.batchId, batchId), eq(CR.n, row.n)));
    else {
      const [last] = rowsOf<{ n: number }>(await tx.execute(sql`select coalesce(max(n), 0)::int as n from intake.common_batch_rows where batch_id = ${batchId}`));
      await tx.insert(CR).values({ batchId, n: last!.n + 1, kind: 'code', name: code.name, abbr: code.abbr, itemId: code.id, itemVer: Number(code.ver), ...set } as never);
    }
  }
  private async dropSupplement(tx: DbTx, batchId: string, row: RowRow): Promise<void> {
    const at = and(eq(CR.batchId, batchId), eq(CR.n, row.n));
    const origin = (row.values as Record<string, unknown>)[ORIGIN_KEY] as RowOrigin | undefined;
    if (origin) await tx.update(CR).set({ ...origin, supplement: false } as never).where(at);
    else await tx.delete(CR).where(at);
  }

  async discard(actor: Actor, id: string, rev: number, origin: WriteOrigin): Promise<CommonBatchDto> {
    return this.db.transaction(async (tx) => {
      const v = await this.writer(tx, actor, origin, 'dict.view');
      const b = await this.own(tx, v.me, id, ['reading', 'ready', 'failed'], rev);
      const nb = await this.bump(tx, b, { status: 'discarded' });
      await this.audit(tx, v.me, origin, '공통표준 올리기 취소', `${b.no}(${b.fileName})`, b.ver);
      return this.dto(tx, v, nb);
    });
  }

  /* ---------- 신청 ---------- */

  async submit(actor: Actor, id: string, rev: number, raw: unknown, origin: WriteOrigin): Promise<{ docId: string; title: string; n: number }> {
    const { round, why } = parseSubmit(raw);
    return this.db.transaction(async (tx) => {
      const v = await this.writer(tx, actor, origin, 'dict.common');
      const b = await this.own(tx, v.me, id, ['ready'], rev);
      const basis = await loadBasis(tx);
      const open = await openCommonDoc(tx);
      const rows = await tx.select().from(CR).where(and(eq(CR.batchId, b.id), eq(CR.picked, true))).orderBy(asc(CR.n));
      const deny = commonSubmitDeny({ role: true, ver: b.ver, round, current: basis.current, open: open !== null, picked: rows.length, blocked: rows.filter((r) => r.level === 'block').length });
      if (deny === 'round') throw badFormat('round', { reason: commonRoundProblem(round, basis.current?.round ?? 0) });
      if (deny) throw await this.denied(tx, v.me, '신청', deny, open);
      if (b.token !== commonToken({ fileSha256: b.fileSha256, dictRev: basis.dictRev, baseVer: basis.current?.ver ?? null })) {
        throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: basis.dictRev, rows: [] } });
      }
      const bad = await refProblems(tx, rows);
      if (bad.length) throw badFormat('keys', { reason: 'refs', n: bad.length, items: bad.slice(0, 20) });
      const items = toItems(rows), title = commonDocTitle({ round, ver: b.ver }, items.length);
      const doc = await this.approvals.createCommon(actor, { type: 'dict', basket: b.no, title, why, cc: [], area: null, items } as ApprovalCreateInput, origin, {
        batchId: b.id, before: new Map(rows.flatMap((r) => (r.change === 'change' ? [[r.key, sideOf(r.kind, r.fields as Fields, 'before')] as const] : []))), tx,
        // 수정 대상 사전 행을 잡은 뒤 세대를 다시 본다 — 그사이 다른 반영이 커밋됐으면 비교가 낡았다(dict-batch 신청과 같은 순서)
        afterRowLock: async (t) => {
          const now = await currentBasis(t, { lock: true });
          if (now.dictRev !== basis.dictRev) throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: now.dictRev, rows: [] } });
        },
      });
      await this.bump(tx, b, { status: 'submitted', round, submittedAt: new Date() });
      try {
        await this.audit(tx, v.me, origin, '공통표준 새 판 신청', `${title}(${doc.id})`, why, { docId: doc.id, batch: b.no, ver: b.ver, round, items: items.length });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '신청' });
      }
      return { docId: doc.id, title, n: items.length };
    });
  }
}

/** 결재 항목의 열쇠 — 용어 · 코드의 도메인은 dom(도메인 이름) */
const itemKey = (kind: CommonKind, k: string) => (k === 'domain' && (kind === 'term' || kind === 'code') ? 'dom' : k);
const sideOf = (kind: CommonKind, fields: Fields, side: 'before' | 'after'): Record<string, CommonValue> => Object.fromEntries(Object.entries(fields).map(([k, f]) => [itemKey(kind, k), f[side]]));

/** 처리 순서 — 신규(단어 → 도메인 → 코드 → 용어) → 변경 → 폐기 */
const ORDER: Readonly<Record<CommonKind, number>> = { word: 0, domain: 1, code: 2, term: 3 };
const PHASE: Readonly<Record<CommonChange, number>> = { add: 0, change: 10, retire: 20 };
/** 고른 행 → 결재 항목(worker common-apply가 읽는 after 모양) */
export function toItems(rows: readonly RowRow[]): ApprovalCreateInput['items'] {
  const at = (r: RowRow) => PHASE[r.change] + (r.change === 'retire' ? 3 - ORDER[r.kind] : ORDER[r.kind]);
  return [...rows].sort((a, b) => at(a) - at(b) || a.n - b.n).map((r) => {
    const head = { key: r.key, kind: r.kind, op: r.change, name: r.name, abbr: r.abbr, ...(r.itemId ? { itemId: r.itemId, itemVer: r.itemVer! } : {}) };
    if (r.change === 'retire') return head;
    const after = r.change === 'change' ? sideOf(r.kind, r.fields as Fields, 'after') : Object.fromEntries(Object.entries(publicValues(r.values)).map(([k, v]) => [itemKey(r.kind, k), v]));
    return { ...head, after };
  });
}
