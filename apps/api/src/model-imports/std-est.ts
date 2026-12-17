/**
 * 사전 기준 표준 예상(T-P2-G6F19 · F-735 ① · BH-import-excel-090) — 계획 응답 plan.summary.stdEst.
 * 목업 import-excel.html 486 ~ 493줄 drawStd: 반영 가능한 테이블(추가 · 되살리기)의 컬럼 이름이 ‘사용’ 용어면 term, 아니면 단어 분해(app.js decompose —
 * 사전 단어 + 결재 중 신규 단어)가 모두 아는 사용 단어면 comb, 아니면 모르는 조각을 미등록 단어로(서로 다른 것만, 처음 나온 순).
 * pend = 호출자가 볼 수 있는(결재 열람 판정 canUserSeeDoc — 설계 §13.2 집계에도 열람 필터) 결재 중 사전 신청 중 단어 · 용어 추가 항목이 있는 문서 수(U-23).
 * 사전은 바뀌므로 저장하지 않고 응답 때마다 계산한다(호출자마다 pend가 다르다).
 *
 * 두 경로 맞춤 규칙(F-1727 · D-180 — 가져온 속성 이름 기준 · 목업 우선):
 *  - 가져오기(importStdOf · stdMarkOf)는 속성의 저장 표시 s만 정한다 — 목업 import.html 253 · import-excel stdOf 그대로: 사용 용어 이름 = ok, 사전 단어(결재 중 신규 단어 제외)로
 *    모두 나뉨 = comb, 아니면 unreg. 비대상 규칙 · 결재 중 용어 · 결재 중 단어 · 후보 단어는 보지 않는다(목업 stdOf에 없다).
 *  - 화면 상태(판정 행 st · code)는 api · worker 모두 @neodb/rules stdJudge가 그 s를 입력으로 다시 정한다(같은 함수): ok는 살아 있는 같은 이름 용어가 확인될 때만 OK,
 *    comb는 사전에 있음(T-HAVE) → 신청 중(T-WAIT, 같은 이름 용어 신청) → 조합(T-COMB) 순, unreg는 비대상 규칙(X-NA-RULE — 예 REG_DT · 등록일시)이 먼저,
 *    아니면 결재 중 단어(W-PEND) · 후보(W-CAND) · 미등록(W-UNREG).
 *  - 그래서 가져오기 s와 다시 판정한 s가 다를 수 있다(예 REG_DT unreg → na, 결재 중 용어 comb → req) — 의도한 차이다. 저장 s를 판정에 맞춰 바꾸지 않는다
 *    (판정은 사전 · 신청이 바뀌면 달라지고, 저장 s는 가져온 때의 이름 기준 표시다). 같은 입력 비교 시험: apps/api/test/model-imports/std-est.test.ts [F-1727].
 */
import { and, eq, inArray } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, IMPORT_STD_EST_WORDS_MAX, type Actor, type ImportStdEst, type ModelDefDraft, type ModelDefPlan, type StdMark } from '@neodb/domain';
import { canUserSeeDoc, type CheckCtxInput } from '@neodb/rules';
import { decomposeIndex } from '../common/decompose-index.js';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, loadRulesCtx, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { loadStdInput, loadStdMark, stdMarkOf } from './ddl-upload.service.js';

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

/**
 * 계획 응답의 stdEst — 사전(단어 · 결재 중 신규 단어 · 이름이 같은 사용 용어)을 지금 읽어 계산.
 * 사전 범위는 반영(loadImportStd)과 같은 로더 · 같은 대상 시스템(system — 묶음의 시스템): 기관 공통 + 그 시스템 전용(F-1732)
 */
export async function loadStdEst(db: Q, actor: Actor, draft: Pick<ModelDefDraft, 'tables'>, plan: Pick<ModelDefPlan, 'tables' | 'summary'>, system: string): Promise<ImportStdEst> {
  const names = stdEstColumns(draft, plan);
  const pend = await visiblePendDocs(db, actor);
  if (!names.length) return stdEstOf([], new Set(), { dict: [], open: [] }, pend);
  const { useTerms, ctx } = await loadStdInput(db, names, system);
  return stdEstOf(names, useTerms, ctx, pend);
}
