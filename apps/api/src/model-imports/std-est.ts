/**
 * 사전 기준 표준 예상(T-P2-G6F19 · F-735 ① · BH-import-excel-090) — 계획 응답 plan.summary.stdEst.
 * 목업 import-excel.html 486 ~ 493줄 drawStd: 반영 가능한 테이블(추가 · 되살리기)의 컬럼 이름이 ‘사용’ 용어면 term, 아니면 단어 분해(app.js decompose —
 * 사전 단어 + 결재 중 신규 단어)가 모두 아는 사용 단어면 comb, 아니면 모르는 조각을 미등록 단어로(서로 다른 것만, 처음 나온 순).
 * pend = 호출자가 볼 수 있는(결재 열람 판정 canUserSeeDoc — 설계 §13.2 집계에도 열람 필터) 결재 중 사전 신청 중 단어 · 용어 추가 항목이 있는 문서 수(U-23).
 * 사전은 바뀌므로 저장하지 않고 응답 때마다 계산한다(호출자마다 pend가 다르다).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, IMPORT_STD_EST_WORDS_MAX, type Actor, type ImportStdEst, type ModelDefDraft, type ModelDefPlan, type StdMark } from '@neodb/domain';
import { canUserSeeDoc, type CheckCtxInput } from '@neodb/rules';
import { decomposeIndex } from '../common/decompose-index.js';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, loadRulesCtx, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { loadStdJudgeInput } from '../model-versions/model-check.ctx.js';
import { loadStdMark, stdMarkOf } from './ddl-upload.service.js';

type Q = Db | DbTx;

/**
 * 반영 가능한 테이블(계획 action add · revive)의 컬럼 논리명 — 초안 순서 그대로.
 * 파일 전체가 막히면(summary.blocking > 0 = commitGate blocked) 가져올 컬럼 0개(목업 import-excel.html 488 ‘막힘(가져올 컬럼 0개)’ — TPG6F19-06)
 */
export function stdEstColumns(draft: Pick<ModelDefDraft, 'tables'>, plan: Pick<ModelDefPlan, 'tables'> & { summary?: Pick<ModelDefPlan['summary'], 'blocking'> }): string[] {
  if ((plan.summary?.blocking ?? 0) > 0) return [];
  const take = new Set(plan.tables.filter((t) => t.action === 'add' || t.action === 'revive').map((t) => t.phys));
  return draft.tables.filter((t) => take.has(t.phys)).flatMap((t) => t.columns.map((c) => c.logical));
}

/** 순수 계산 — useTerms = 사전 ‘사용’ 상태 용어 이름, ctx = 단어 분해 입력(사전 단어 + 결재 중 신규 단어) */
export function stdEstOf(names: readonly string[], useTerms: ReadonlySet<string>, ctx: CheckCtxInput, pend: number): ImportStdEst {
  let term = 0, comb = 0;
  const unk = new Set<string>();
  // 단어 맵 · 정렬은 한 번, 같은 논리명은 한 번만 분해(F-749 · 목업 app.js 1618 — 결과는 decomposeName과 같다)
  const decompose = decomposeIndex(ctx);
  for (const n of names) {
    if (useTerms.has(n)) { term++; continue; }
    const parts = decompose(n).parts;
    const unknown = parts.filter((p) => p.unknown);
    // 목업 decompose ok = 모르는 조각 없음 · 신청 중(아직 사용 아님) 단어 없음
    if (!unknown.length && parts.every((p) => p.ok)) comb++;
    else for (const u of unknown) unk.add(u.w);
  }
  return { cols: names.length, term, comb, unreg: unk.size, unregWords: [...unk].slice(0, IMPORT_STD_EST_WORDS_MAX), pend };
}

/** 호출자가 볼 수 있는 결재 중 단어 · 용어 추가 신청 문서 수(목업 dictDocs — LIVE_STEPS · 항목 word/term 추가) */
export async function visiblePendDocs(db: Q, actor: Actor): Promise<number> {
  const D = schema.documents, I = schema.docItems;
  const rows = (await db.selectDistinct(DOC_COLS).from(D).innerJoin(I, eq(I.docId, D.id))
    .where(and(eq(D.type, 'dict'), inArray(D.step, [...APPR_REVIEW_STEPS]), eq(I.op, 'add'), inArray(I.kind, ['word', 'term'])))) as DocRow[];
  if (!rows.length) return 0;
  const { ctx, users } = await loadRulesCtx(db);
  // 지금 DB의 계정으로만 판정(결재 상세 get과 같음) — 행이 사라졌으면 아무것도 세지 않는다
  const me = users.get(actor.id);
  if (!me) return 0;
  const hist = await loadHist(db, rows.map((r) => r.id));
  return rows.filter((r) => canUserSeeDoc(ctx, me, toApprovalDoc(r, hist.get(r.id) ?? []))).length;
}

/**
 * 가져온 속성의 표준 상태(T-P5-G6F6 · D-178 · 목업 import.html 253줄 attrOf s: stdOf) — 논리명 → ok(사용 용어) · comb(사용 단어로 모두 나뉨) · unreg.
 * 규칙은 DDL 리버스 점검의 stdMarkOf 그대로(같은 함수를 쓴다) — 빌더(@neodb/model-doc buildImport std)가 속성 s에 쓴다
 */
export function importStdOf(names: readonly string[], useTerms: ReadonlySet<string>, ctx: CheckCtxInput): Record<string, StdMark> {
  const mark = stdMarkOf(useTerms, ctx);
  const out: Record<string, StdMark> = {};
  for (const n of names) if (!Object.prototype.hasOwnProperty.call(out, n)) out[n] = mark(n);
  return out;
}

/**
 * 적용 때 표준 상태 — 반영 가능한 테이블의 컬럼 논리명을 지금 사전(사용 용어 · 단어 · 결재 중 신규 단어)으로 판정.
 * 사전은 ‘기관 공통 + 대상 시스템(system — 묶음의 시스템) 전용’만(TP5G6F6-02) — DDL 리버스 점검과 같은 로더(loadStdMark)
 */
export async function loadImportStd(db: Q, draft: Pick<ModelDefDraft, 'tables'>, plan: Pick<ModelDefPlan, 'tables' | 'summary'>, system: string): Promise<Record<string, StdMark>> {
  const uniq = [...new Set(stdEstColumns(draft, plan))];
  if (!uniq.length) return {};
  const mark = await loadStdMark(db, uniq, system);
  const out: Record<string, StdMark> = {};
  for (const n of uniq) out[n] = mark(n);
  return out;
}

/** 계획 응답의 stdEst — 사전(단어 전체 · 결재 중 신규 단어 · 이름이 같은 사용 용어)을 지금 읽어 계산 */
export async function loadStdEst(db: Q, actor: Actor, draft: Pick<ModelDefDraft, 'tables'>, plan: Pick<ModelDefPlan, 'tables' | 'summary'>): Promise<ImportStdEst> {
  const names = stdEstColumns(draft, plan);
  const pend = await visiblePendDocs(db, actor);
  if (!names.length) return stdEstOf([], new Set(), { dict: [], open: [] }, pend);
  const uniq = [...new Set(names)];
  const T = schema.terms;
  // 이름 배열은 매개변수 하나(text[]) — 고유명마다 바인드하면 65,535개 한도를 넘는다(TPG6F19-02 · 엑셀 100,000행 한도 안)
  const used = await db.select({ name: T.name }).from(T).where(and(sql`${T.name} = any(${sql.param(uniq)}::text[])`, eq(T.status, 'active')));
  const j = await loadStdJudgeInput(db, { entities: [], relations: [] } as never);
  return stdEstOf(names, new Set(used.map((u) => u.name)), { dict: j.dict.entries, open: j.dict.open ?? [] }, pend);
}
