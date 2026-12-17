/**
 * DDL 가져오기 올리기(T-P5-102 할 일 1) — POST /systems/{code}/model-imports/ddl(JSON: sql · fileName · dialect · target · areaId | areaName).
 * 계약 조각 model-imports.openapi.json modelImportsUploadDdl(T-P5-101) 그대로.
 *
 * 읽기는 동기: @neodb/rules parseDdl(화면과 같은 함수) → checkDdl(엑셀과 같은 초안 · 파일 문제, sheet ‘DDL’ · row = 줄 번호) → 첫 계획(planModelDef —
 * worker 엑셀 첫 계획과 같은 함수 · 같은 입력) → 리버스 점검(@neodb/domain ddlReverseCheck — PK 없음 · 타입 없음 · 매핑 없는 타입 · 표준 미매핑).
 * 묶음은 ready(테이블 있음) 또는 failed(DDL_NO_TABLE). 그 뒤 미리보기 · 문제 · 선택 · 적용 · 버리기 · 취소 · 이력은 엑셀과 같은 operation(model-imports.service).
 * 권한: model.edit(+ 새 영역이면 area.create) — 가드(@Can) + 이 서비스(트랜잭션 안 recheckActor) 두 곳. 대상 시스템이 사용 중지 · 삭제(보관)면 409 CONFLICT_STATE(W-6).
 * 입력 근거: sql UTF-8 바이트 sha256 → uploads/<yyyy>/<mm>/<sha256>.sql(불변 키), 방언은 intake.batches.dbms.
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { and, eq, or, sql } from 'drizzle-orm';
import { readJudgeDictRows, schema, type DbTx } from '@neodb/db';
import {
  DDL_DIALECTS, DDL_LIMITS, DEFAULT_IMPORT_CHOICES, ddlLogical, ddlReverseCheck, modelImportFingerprintBody, uploadFileKey,
  type Actor, type DdlDialect, type DdlNote, type DdlParseStats, type DdlReverseCheck, type StdMark,
} from '@neodb/domain';
import { checkDdl, firstIssueRows, judgeDictOf, lookupDenyCode, parseDdl, type CheckCtxInput } from '@neodb/rules';
import { decomposeIndex } from '../common/decompose-index.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import {
  AREA, B, D, I, SYS, areaGate, audit, deny, filesDir, keyPath, openVersion, recheckActor, toDto, uniqueViolation, userName, writePerms,
  type ModelImportDto, type WriteOrigin,
} from './access.js';
import { badFormat, malformed, parseTarget, required, type TargetInput } from './model-imports-input.js';
import { displayName } from './upload.service.js';
import { loadActorRow, loadDoc, loadPlanContext, planModelDefCtx, rulesCtx } from './plan-context.js';

import { DDL_PASTE_NAME } from './ddl-body.js';

export { DDL_PASTE_NAME };
/** 감사 · 오류 문구의 조치 이름 */
export const DDL_ACTION = '모델 DDL 가져오기';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const FIELDS = new Set(['sql', 'fileName', 'dialect', 'target', 'areaId', 'areaName']);

export interface DdlUploadInput { sql: string; bytes: number; sha256: string; fileName: string; dialect: DdlDialect | null; t: TargetInput }

/** 본문 검사 — 모르는 칸 · 꼴 400, sql 없음 400 VALIDATION_REQUIRED_INPUT, UTF-8 5MB 넘음 413 */
export function parseDdlUpload(body: unknown): DdlUploadInput {
  if (!isObj(body)) throw malformed();
  for (const k of Object.keys(body)) if (!FIELDS.has(k)) throw malformed(k);
  if (body.sql === undefined || body.sql === null) throw required('sql');
  if (typeof body.sql !== 'string') throw malformed('sql');
  if (!body.sql.trim()) throw required('sql');
  const buf = Buffer.from(body.sql, 'utf8');
  if (buf.length > DDL_LIMITS.maxBytes) throw fail('VALIDATION_FILE_TOO_LARGE', { file: typeof body.fileName === 'string' ? body.fileName : DDL_PASTE_NAME }, { field: 'sql', detail: { maxBytes: DDL_LIMITS.maxBytes } });
  let fileName = DDL_PASTE_NAME;
  if (body.fileName !== undefined) {
    if (typeof body.fileName !== 'string') throw malformed('fileName');
    if (!body.fileName.trim()) throw badFormat('fileName');
    fileName = displayName(body.fileName);
  }
  let dialect: DdlDialect | null = null;
  if (body.dialect !== undefined && body.dialect !== null && body.dialect !== '') {
    if (typeof body.dialect !== 'string' || !(DDL_DIALECTS as readonly string[]).includes(body.dialect)) throw badFormat('dialect');
    dialect = body.dialect as DdlDialect;
  }
  const t = parseTarget(body);
  return { sql: body.sql, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), fileName, dialect, t };
}

/**
 * 멱등 지문 본문(계약): 서버가 계산한 sql SHA-256 + dialect + 정규화한 target · areaId · areaName(엑셀 modelImportFingerprintBody와 같은 정규화).
 * fileName은 넣지 않는다. 꼴이 틀린 본문은 원문 그대로(핸들러가 400을 낸다 — 지문이 달라 재생되지 않음)
 */
export function ddlFingerprintBody(body: unknown): unknown {
  if (!isObj(body) || typeof body.sql !== 'string') return body;
  try {
    const sha = createHash('sha256').update(Buffer.from(body.sql, 'utf8')).digest('hex');
    const s = (v: unknown) => (typeof v === 'string' ? v : null);
    return { ...modelImportFingerprintBody({ fileSha256: sha, target: s(body.target), areaId: s(body.areaId), areaName: s(body.areaName) }), dialect: s(body.dialect) || null };
  } catch {
    return body;
  }
}

/** 이름이 같은 ‘사용’ 용어 하나 — id · 물리명(abbr, 빈 값 = 물리명 없음) · 대상 시스템 전용인지(아니면 기관 공통) */
export interface StdTermRef { id: string; abbr: string; system: boolean }
/** 용어 이름 → 같은 이름의 사용 용어들(기관 공통 + 대상 시스템 전용만 — loadStdInput) */
export type StdTerms = ReadonlyMap<string, readonly StdTermRef[]>;
/** 가져온 속성 하나의 판정 — s(목업 stdOf) · term(s = ok일 때 연결할 용어 id, D-181) */
export interface StdPick { s: StdMark; term?: string }

/**
 * 같은 이름 용어 가운데 컬럼에 연결할 것(D-181 · D-182) — 물리명(대소문자 무시)이 같은 용어 > 물리명이 없는 용어, 같은 순위면 대상 시스템 전용 > 기관 공통, 그다음 id 순.
 * 컬럼 물리명이 없으면(목업 stdOf `!p`) 모든 같은 이름 용어가 후보. 후보가 없으면 undefined(= 이름만 같음 → comb).
 * 근거: 목업 import.html 145줄 · import-excel.html 264줄 stdOf — `ph.some(v => !v || v === P)`. 기존 판정(std-align `terms.find` 이름 일치 · rules stdJudge)에는
 * 같은 이름 용어 사이의 순서 규칙이 없다(정렬 없는 조회 순) — 여기서는 늘 같은 용어를 고르도록 위 순서를 정한다.
 */
export function pickStdTerm(cands: readonly StdTermRef[], phys?: string | null): StdTermRef | undefined {
  const p = (phys ?? '').trim().toUpperCase();
  const rank = (t: StdTermRef): number => {
    const a = t.abbr.trim().toUpperCase();
    if (p && a && a !== p) return -1;
    return (p && a === p ? 2 : 0) + (t.system ? 1 : 0);
  };
  let best: StdTermRef | undefined, bestRank = -1;
  for (const t of cands) {
    const r = rank(t);
    if (r < 0) continue;
    if (r > bestRank || (r === bestRank && best && t.id < best.id)) { best = t; bestRank = r; }
  }
  return best;
}

/**
 * 표준 판정(목업 import.html 145줄 stdOf(n, p) — D-182): 같은 이름 사용 용어의 물리명 중 하나가 컬럼 물리명과 같거나(대소문자 무시) 용어에 물리명이 없거나
 * 컬럼 물리명이 없으면 ok(+ 그 용어 id — pickStdTerm), 이름만 같으면 comb(표준 맞추기 ‘사전에 있음’), 단어 분해가 모두 아는 사용 단어면 comb, 아니면 unreg(엑셀 stdEst와 같은 단어 규칙).
 * terms가 Set(이름만)이면 물리명 · 용어 id 없이 이름만 본다(계획 미리 보기 stdEst — 목업 drawStd useTerms.has(c.n)와 같은 입력).
 */
export function stdPickOf(terms: StdTerms | ReadonlySet<string>, ctx: CheckCtxInput): (logical: string, phys?: string | null) => StdPick {
  // 사전 단어 맵 · 정렬을 이름마다 다시 만들지 않는다(F-1728 — 분해 색인, 결과는 decomposeName과 같다)
  const decompose = decomposeIndex(ctx);
  return (n, phys) => {
    if (terms instanceof Set) {
      if (terms.has(n)) return { s: 'ok' };
    } else {
      const cands = (terms as StdTerms).get(n);
      if (cands?.length) {
        const t = pickStdTerm(cands, phys);
        return t ? { s: 'ok', term: t.id } : { s: 'comb' };
      }
    }
    const parts = decompose(n).parts;
    return { s: !parts.some((p) => p.unknown) && parts.every((p) => p.ok) ? 'comb' : 'unreg' };
  };
}

/** 표준 판정 표시만(DDL 리버스 점검 · 시험) — stdPickOf의 s */
export function stdMarkOf(terms: StdTerms | ReadonlySet<string>, ctx: CheckCtxInput): (logical: string, phys?: string | null) => StdMark {
  const pick = stdPickOf(terms, ctx);
  return (n, p) => pick(n, p).s;
}

/**
 * 표준 판정 준비 — 논리명 가운데 사용 용어인 것 · 단어 분해 입력(사전 단어 + 결재 중 신규 단어). DDL 리버스 점검과 가져온 속성의 표준 상태(std-est loadImportStd)가 함께 쓴다.
 * 사전은 ‘기관 공통 + system 전용’만(TP5G6F6-02 · 사전 목업 dictionary.html 241줄 scopeOk) — 다른 시스템 전용 용어 · 단어 · 신청으로 ok · comb가 되지 않는다
 */
export async function loadStdPick(db: Db | DbTx, names: readonly string[], system: string): Promise<(logical: string, phys?: string | null) => StdPick> {
  const uniq = [...new Set(names)];
  if (!uniq.length) return () => ({ s: 'ok' });
  const { terms, ctx } = await loadStdInput(db, uniq, system);
  return stdPickOf(terms, ctx);
}
export async function loadStdMark(db: Db | DbTx, names: readonly string[], system: string): Promise<(logical: string, phys?: string | null) => StdMark> {
  const pick = await loadStdPick(db, names, system);
  return (n, p) => pick(n, p).s;
}

/**
 * 표준 판정 입력 — 논리명 가운데 ‘사용’ 용어(이름 · id · 물리명 · 범위) · 단어 분해 입력(사전 단어 + 결재 중 신규 단어). 사전 범위 = 기관 공통 + system 전용(TP5G6F6-02).
 * 반영 · DDL 리버스 점검(loadStdMark)과 계획 응답 미리 보기(std-est loadStdEst — F-1732, useTerms = 이름만)가 같은 입력을 쓴다
 */
export async function loadStdInput(db: Db | DbTx, names: readonly string[], system: string): Promise<{ useTerms: Set<string>; terms: Map<string, StdTermRef[]>; ctx: CheckCtxInput }> {
  const uniq = [...new Set(names)];
  const T = schema.terms;
  // 이름 배열은 매개변수 하나(text[]) — 고유명마다 바인드하면 65,535개 한도를 넘는다(TPG6F19-02)
  const used = uniq.length ? await db.select({ id: T.id, name: T.name, abbr: T.abbr, scope: T.scope }).from(T)
    .where(and(sql`${T.name} = any(${sql.param(uniq)}::text[])`, eq(T.status, 'active'), or(eq(T.scope, 'common'), eq(T.targetSystem, system)))) : [];
  const terms = new Map<string, StdTermRef[]>();
  for (const u of used) terms.set(u.name, [...(terms.get(u.name) ?? []), { id: u.id, abbr: u.abbr ?? '', system: u.scope === 'system' }]);
  const j = judgeDictOf(await readJudgeDictRows(db, { attrs: [], entities: [], docs: [], termIds: [], system }));
  return { useTerms: new Set(terms.keys()), terms, ctx: { dict: j.dict.entries, open: j.dict.open ?? [] } };
}

export interface DdlReadDto { dialect: DdlDialect; notes: DdlNote[]; stats: DdlParseStats; reverse: DdlReverseCheck }
export interface DdlCreatedDto { batch: ModelImportDto; ddl: DdlReadDto }

@Injectable()
export class DdlUploadService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 대상 판정(트랜잭션 전 · 멱등 키 차지 전) — 범위 밖 403 · 권한 403 · 없음 404 · 사용 중지 · 삭제(보관) 409 */
  async gate(actor: Actor, code: string, t: TargetInput): Promise<void> {
    const [s] = await this.db.select({ code: SYS.code, off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, code));
    for (const pid of writePerms(t.target)) {
      const d = lookupDenyCode(rulesCtx(), actor, pid, { system: code }, !!s);
      if (d) throw deny(d, DDL_ACTION, pid, code);
    }
    if (s && (s.off || s.deletedAt)) throw systemOff(s.deletedAt ? 'deleted' : 'off');
    if (t.target === 'existing_area' && t.areaId) {
      const a = await areaGate(this.db, actor, 'model.edit', t.areaId, DDL_ACTION);
      if (a.systemCode !== code) throw fail('NOT_FOUND');
    }
  }

  /** 멱등 범위 검사(@IdempotencyScope) — 꼴이 틀린 대상은 기본값으로 범위만 본다(엑셀 assertScope와 같다) */
  async assertScope(actor: Actor, code: string, body: unknown): Promise<void> {
    let t: TargetInput;
    try { t = parseTarget(isObj(body) ? body : {}); } catch { t = { target: isObj(body) && body.target === 'existing_area' ? 'existing_area' : 'new_area', areaId: null, areaName: null }; }
    await this.gate(actor, code, t);
  }

  async upload(actor: Actor, code: string, body: unknown, origin: WriteOrigin, now = new Date()): Promise<DdlCreatedDto> {
    const inp = parseDdlUpload(body);
    const { t } = inp;
    await this.gate(actor, code, t);
    const [s0] = await this.db.select({ dbms: SYS.dbms }).from(SYS).where(eq(SYS.code, code));
    if (!s0) throw fail('NOT_FOUND');
    const dialect = inp.dialect ?? s0.dbms;
    // 읽기(순수 · 무거움)는 트랜잭션 밖에서 — 같은 입력 = 같은 결과
    const parsed = parseDdl(inp.sql, dialect);
    const check = checkDdl(parsed);
    const key = uploadFileKey(inp.sha256, now).replace(/\.xlsx$/, '.sql');
    const final = keyPath(filesDir(), key);
    try {
      const out = await this.db.transaction(async (tx) => {
        // 업무 잠금 — 시스템 행(새 영역 이름 · 영역 만들기와 직렬화) · 잠근 뒤 상태 재검사(W-6)
        const [s] = await tx.select({ off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, code)).for('no key update');
        if (!s) throw fail('NOT_FOUND');
        if (s.off || s.deletedAt) throw systemOff(s.deletedAt ? 'deleted' : 'off');
        let base: { ver: number; seq: number } | null = null;
        if (t.target === 'existing_area') {
          const [a] = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.id, t.areaId!), eq(AREA.systemCode, code), sql`${AREA.deletedAt} is null`)).for('share');
          if (!a) throw fail('NOT_FOUND');
          const v = await openVersion(tx, a.id, '가져오기', true);
          base = { ver: v.ver, seq: (await loadDoc(tx, a.id, v.ver))?.seq ?? 0 };
        }
        await recheckActor(tx, actor, origin, writePerms(t.target).map((pid) => ({ pid, system: code })));
        if (t.target === 'new_area') {
          const dup = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, code), eq(AREA.name, t.areaName!)));
          if (dup.length) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
        }
        const viewer = await loadActorRow(tx, actor.id);
        const ctx = await loadPlanContext(tx, { systemCode: code, targetAreaId: t.target === 'existing_area' ? t.areaId : null, viewer });
        if (!ctx) throw fail('NOT_FOUND');
        const ok = parsed.tables.length > 0;
        const choices = { ...DEFAULT_IMPORT_CHOICES };
        const fileIssues = check.issues.map((i, k) => ({ n: k + 1, code: i.code, lv: i.lv, whole: i.whole, tables: i.tables }));
        const res = ok ? planModelDefCtx({ draft: check.draft, fileIssues, target: t.target, areaId: t.areaId, dbms: ctx.dbms, dbmsLabel: ctx.dbmsLabel, typeNames: ctx.typeNames, choices }, ctx) : null;
        // 테이블 없음(failed) = 파일 문제(DDL_NO_TABLE 전체 막음)만 — 계획은 세우지 않는다(엑셀 읽기 실패와 같은 모양)
        const rows = firstIssueRows(check.issues, res ?? ({ fileLevels: [], issues: [] } as unknown as Parameters<typeof firstIssueRows>[1]));
        const id = randomUUID();
        const [row] = await tx.insert(B).values({
          id, kind: 'ddl', dbms: dialect, systemCode: code, target: t.target, areaId: t.areaId, areaName: t.areaName,
          status: ok ? 'ready' : 'failed', progress: 100, errorCode: ok ? null : 'DDL_NO_TABLE', by: actor.id,
          fileName: inp.fileName, fileKey: key, fileSha256: inp.sha256, fileBytes: inp.bytes, baseVer: base?.ver ?? null, baseSeq: base?.seq ?? null,
          basis: ctx.basis as unknown as Record<string, unknown>, choices,
        }).returning();
        for (let i = 0; i < rows.length; i += 500) {
          await tx.insert(I).values(rows.slice(i, i + 500).map((r) => ({ batchId: id, n: r.n, lv: r.lv, whole: r.whole, sheet: r.sheet, row: r.row, col: r.col, code: r.code, msg: r.msg, params: r.params, tablePhys: r.tablePhys })));
        }
        if (res) {
          await tx.insert(D).values({ batchId: id, draftVer: check.draft.ver, draft: { ...check.draft, sheets: [] } as unknown as Record<string, unknown>, plan: res.plan as unknown as Record<string, unknown>, planSeq: ctx.target?.seq ?? 0 });
        }
        const reverse = ddlReverseCheck(parsed.tables, { typeNames: ctx.typeNames, std: await loadStdMark(tx, parsed.tables.flatMap((x) => x.columns.map(ddlLogical)), code) }); // 컬럼 물리명도 함께 본다(D-182)
        await audit(tx, actor, origin, {
          act: '모델 DDL 올리기', target: `${inp.fileName} (${id})`, sysCode: code,
          why: `${t.target === 'new_area' ? `새 업무 영역 ‘${t.areaName}’` : `기존 업무 영역 ${t.areaId} · 추가만`} · ${dialect} · ${inp.bytes}바이트 · 테이블 ${parsed.stats.tables} · 경고 ${parsed.stats.warnings} · 오류 ${parsed.stats.errors} · sha256 ${inp.sha256.slice(0, 12)}`,
          after: { fileName: inp.fileName, fileSha256: inp.sha256, fileBytes: inp.bytes, dialect, target: t.target, areaId: t.areaId, areaName: t.areaName, status: ok ? 'ready' : 'failed' },
        }, '올리');
        // 입력 근거를 불변 키로 — 같은 해시 · 같은 달이면 이미 있는 파일을 쓴다. 트랜잭션 안에서 써서 실패하면 묶음도 남지 않는다
        await fs.promises.mkdir(path.dirname(final), { recursive: true });
        if (!fs.existsSync(final)) await fs.promises.writeFile(final, inp.sql, 'utf8');
        return { row: row!, reverse };
      });
      return {
        batch: toDto(out.row, await userName(this.db, actor.id)),
        ddl: { dialect, notes: parsed.notes, stats: parsed.stats, reverse: out.reverse },
      };
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (uniqueViolation(e) !== null) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
      throw e;
    }
  }

}

/** 대상 시스템 사용 중지 · 삭제(보관) — 409 CONFLICT_STATE(목업 import.html SYS_OFF 배너, W-6) */
export const systemOff = (reason: 'off' | 'deleted', action = 'DDL 가져오기') => fail('CONFLICT_STATE', { action }, { detail: { reason: `system_${reason}` } });
