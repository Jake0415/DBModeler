// 판정 짓기(judge.build — T-P2-502, 설계 §13.3). 한 영역 · 버전의 투영을 다시 쓴다.
// ① 읽기: 세대(readJudgeGens) · 원본 · 사전 · 정책 · 신청 문서를 **같은 REPEATABLE READ 트랜잭션 하나**에서 읽는다 —
//    세대를 사전보다 늦게(다른 시점에) 읽으면 낡은 사전 결과에 새 세대가 붙어 다시는 고쳐지지 않는다.
// ② 계산: @neodb/rules stdJudge · judgeRefs · judgeCounts(순수).
// ③ 쓰기: 따로 READ COMMITTED 트랜잭션에서 @neodb/db writeJudgeRows · markJudgeHead — 기준 비교로 오래된 결과는 덮지 못한다(skipped는 오류 아님).
import { JUDGE_RULES_VER } from '@neodb/domain';
import { affectedItems, dirtySince, markJudgeHead, readJudgeGens, readTermSigSources, writeJudgeRows, type Db, type DbTx, type JudgeBasisInput, type JudgeGensNow, type JudgeRefInput } from '@neodb/db';
import type { TermSig } from '@neodb/model-doc';
import { judgeCounts, judgeRefs, stdJudge, termSigHash } from '@neodb/rules';
import { sql } from 'drizzle-orm';
import { errText, type Logger } from '../log.js';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { loadJudgeInput, readJudgeSource, type JudgeInput, type JudgeSource } from './context.js';
import { attrCodeRefs } from './code-lookup.js';
import { lockJudgeDictShared } from './lock.js';
import { headDirty, needsFull, type JudgeBuildMode, type ScanHead } from './plan.js';
import { projectRows, type ProjectedRows } from './rows.js';
import { linkSigRefs } from './sig-refs.js';

export const JUDGE_BUILD = 'judge.build';
export interface JudgeBuildData { areaId: string; ver: number; mode: JudgeBuildMode }
export const judgeBuildKey = (d: { areaId: string; ver: number }): string => `${d.areaId}:${d.ver}`;

/** 오류 코드(judge_heads.error_code) — 사전 · 정책을 못 읽음 / 그 밖의 계산 · 쓰기 오류 */
export const JUDGE_ERRORS = Object.freeze({ input: 'JUDGE_INPUT_FAILED', build: 'JUDGE_BUILD_FAILED' });

export interface JudgeDeps { db: Db; log: Logger; /** 판정 규칙 판(기본 JUDGE_RULES_VER — 시험이 올려 규칙 판 올림 경로를 확인) */ rulesVer?: number }

/** 읽기 결과 — 한 스냅샷에서 읽은 원본 · 세대 · 머리 · 사전. items면 영향 항목 id(이 영역 · 버전) */
export interface JudgeRead {
  source: JudgeSource;
  gens: JudgeGensNow;
  head: ScanHead | null;
  mode: JudgeBuildMode;
  items: string[];
  input: JudgeInput;
  /** 이 작업의 판정 규칙 판(기준에 들어간다) */
  rulesVer: number;
  /** 같은 스냅샷에서 읽은 사전 신청 워터마크(dictApprMark) — 쓰기 때 앞섰으면 머리를 stale로 남긴다(TP2502-R1-01) */
  apprMark: number;
  /** 같은 스냅샷에서 읽은 지금 참조 서명(용어 id → 서명 — T-P6-302c · D-188 5항). 없으면 저장 서명 비교 없이 추정(D-112) */
  sigNow?: ReadonlyMap<string, TermSig>;
}

/**
 * 문서에 연결된 용어(속성 · 엔터티 extra term)의 지금 참조 서명 — readTermSigSources 한 번 + termSigHash(T-P6-302c · D-188 5항).
 * 사전에 없는 id(지운 용어 · 엔터티 용어 표의 id)는 맵에 없다 → rows가 기존 처리.
 */
export async function readSigNow(db: Db | DbTx, model: JudgeSource['model']): Promise<Map<string, TermSig>> {
  const ex = model.extra ?? {};
  const ids = [...Object.values(ex.attrs ?? {}), ...Object.values(ex.entities ?? {})].flatMap((x) => (x.term ? [x.term] : []));
  return new Map((await readTermSigSources(db, ids)).map((s) => [s.term.id, termSigHash(s)]));
}

/** 읽는 도중 실패해도 실패 표시를 할 수 있게 원본 · 세대를 먼저 담는다 */
interface Partial { source?: JudgeSource; gens?: JudgeGensNow; stage: 'source' | 'input' | 'build' }

export class JudgeInputError extends Error {
  override name = 'JudgeInputError';
}

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

export async function readHead(db: Db | DbTx, areaId: string, ver: number): Promise<ScanHead | null> {
  const [h] = rowsOf<{ src_kind: 'work' | 'snap'; src_seq: string | null; snap_hash: string | null; dict_gen: string; type_gen: string; policy_gen: string; rules_ver: number; state: ScanHead['state'] }>(
    await db.execute(sql`select src_kind, src_seq, snap_hash, dict_gen, type_gen, policy_gen, rules_ver, state from model.judge_heads where area_id = ${areaId} and ver = ${ver}`));
  if (!h) return null;
  return { srcKind: h.src_kind, srcSeq: h.src_seq === null ? null : Number(h.src_seq), snapHash: h.snap_hash, dictGen: Number(h.dict_gen), typeGen: Number(h.type_gen), policyGen: Number(h.policy_gen), rulesVer: h.rules_ver, state: h.state };
}

/** items로 지을 수 있나 — 머리 원본(종류 · 순번 · 해시) · 규칙 판이 지금과 같고 실패 · 첫 구축 중이 아닐 때만(다르면 full) */
const itemsOk = (h: ScanHead | null, s: JudgeSource, rulesVer: number): h is ScanHead =>
  !!h && h.rulesVer === rulesVer && h.state !== 'failed' && h.state !== 'building' && h.srcKind === s.srcKind && h.srcSeq === s.srcSeq && h.snapHash === s.snapHash;

/**
 * ① 읽기 — REPEATABLE READ · 읽기 전용 트랜잭션 하나(첫 문장이 세대 — 이 시점 스냅샷으로 원본 · 사전을 모두 본다).
 * items 요청은 이 스냅샷에서 영향 항목을 다시 찾는다(훑기 때보다 세대가 더 올랐으면 그 참조까지) — 원본 · 규칙 판이 머리와 다르거나 policy · * 가 있으면 full로 바꾼다.
 * 버전 · 영역이 없거나(지움) 확정본 스냅샷이 없으면 null.
 */
export async function readJudge(db: Db, d: JudgeBuildData, part: Partial = { stage: 'source' }, rulesVer: number = JUDGE_RULES_VER): Promise<JudgeRead | null> {
  return db.transaction(async (tx) => {
    const gens = await readJudgeGens(tx);
    part.gens = gens;
    const source = await readJudgeSource(tx, d.areaId, d.ver);
    if (!source) return null;
    part.source = source;
    const head = await readHead(tx, d.areaId, d.ver);
    let mode: JudgeBuildMode = d.mode;
    let items: string[] = [];
    if (mode === 'items') {
      if (!itemsOk(head, source, rulesVer)) mode = 'full';
      else {
        const refs = headDirty(head, await dirtySince(tx, { dict: head.dictGen, type: head.typeGen, policy: head.policyGen }));
        if (needsFull(refs)) mode = 'full';
        else if (refs.length) items = (await affectedItems(tx, refs)).filter((x) => x.areaId === d.areaId && x.ver === d.ver).map((x) => x.itemId);
      }
    }
    part.stage = 'input';
    let input: JudgeInput;
    let sigNow: Map<string, TermSig>;
    try {
      input = await loadJudgeInput(tx, source.model, source.systemCode);
      sigNow = await readSigNow(tx, source.model);
    } catch (e) {
      throw new JudgeInputError(`판정 입력(사전 · 정책)을 읽지 못했습니다: ${errText(e)}`);
    }
    const apprMark = await dictApprMark(tx);
    part.stage = 'build';
    return { source, gens, head, mode, items, input, rulesVer, apprMark, sigNow };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export interface JudgeComputed { rows: ProjectedRows; refs: JudgeRefInput[]; counts: Record<string, number> }

/** ② 계산 — 모델 전체를 판정한다(items여도 — 중복 이름 · 엔터티 접미처럼 모델 전체를 보는 판정이 있어서) */
export function computeJudge(r: JudgeRead): JudgeComputed {
  const { model } = r.source;
  const rows = stdJudge(model, r.input.dict, r.input.opts);
  const projected = projectRows(rows, model, r.input.terms, r.source.systemCode, r.sigNow);
  // 건수 = 판정 행 — 테이블명 있는 엔터티 행(MD-54)도 stdJudge가 낸다(F-711)
  const refs = judgeRefs(rows, model, r.input.dict, r.input.terms);
  // 속성에 직접 연결한 코드 그룹(T-P3-902) — 용어를 거치지 않아 rules judgeRefs에는 없다
  const base = [...refs, ...attrCodeRefs(model, refs)];
  // 연결 용어의 구성 단어 · 도메인(지금 서명 ∪ 저장 서명 — TP6302c-01): 이름 분해에 없는 단어가 바뀌어도 그 항목을 다시 판정한다
  return { rows: projected, refs: [...base, ...linkSigRefs(projected, model, r.sigNow, base)], counts: { ...judgeCounts(rows) } };
}

export const basisOf = (s: Pick<JudgeSource, 'srcKind' | 'srcSeq' | 'snapHash'>, gens: JudgeGensNow, rulesVer: number = JUDGE_RULES_VER): JudgeBasisInput => ({ srcKind: s.srcKind, srcSeq: s.srcSeq, snapHash: s.snapHash, gens, rulesVer });

/**
 * 사전 신청 워터마크 — 사전 문서 rev 합 + 문서 수. 사전 신청 전이(등록 = 새 문서 rev 1 · 승인 · 반려 · 항목 반려 · 회수 = rev + 1 — apps/api approvals.service)마다
 * 반드시 커지고(줄지 않음), 커밋 순서와 상관없이 읽은 스냅샷 뒤에 커밋된 전이가 하나라도 있으면 지금 값이 더 크다.
 * 열린 신청 · 연결 신청 문서 단계는 세대 트리거(0013)가 보지 않으므로, 짓기가 입력을 읽은 뒤 들어온 전이를 이 값으로 알아챈다(TP2502-R1-01).
 */
export async function dictApprMark(db: Db | DbTx): Promise<number> {
  const [r] = rowsOf<{ w: string }>(await db.execute(sql`select coalesce(sum(rev), 0) + count(*) as w from appr.documents where type = 'dict'`));
  return Number(r?.w ?? 0);
}

/** staleAfter = 썼지만 입력을 읽은 뒤 사전 신청 전이가 있어 머리를 stale로 남김(다음 훑기가 full로 다시 짓는다) */
export interface JudgeWriteOutcome { mode: JudgeBuildMode; written: number; skipped: number; headMoved: boolean; staleAfter: boolean }

/**
 * ③ 쓰기 — READ COMMITTED 트랜잭션 하나.
 * full: writeJudgeRows full(머리 fresh · counts · 행 · 색인 · 묘비 갈아 끼움). 더 새 결과가 있거나 유효 원본이 아니면 skipped.
 * items: 영향 항목만 넘기고, 모델에 더는 없는 항목은 removeItemIds → 다 쓴 뒤 markJudgeHead(fresh · 전체 행 counts · built).
 * 사전 신청 전이 확인(TP2502-R1-01): 머리를 쓴 뒤(머리 행 FOR UPDATE를 쥔 채) 워터마크를 다시 읽어 읽기 때보다 크면 같은 기준으로 markJudgeHead(stale) —
 * 결과는 남기되 fresh로 두지 않는다. 확인 뒤 커밋 전에 들어온 전이는 appr.notify 처리기가 잡는다 — 트랜잭션 첫 문장의 공유 권고 잠금(lock.ts)을
 * 커밋까지 쥐므로, 알림은 배타 잠금에서 이 커밋을 기다린 뒤 새 역참조 · 머리(첫 구축 포함)를 보고 stale로 표시한다(TP2502-R2-01 · notify.ts).
 */
/** 시험 갈고리(주입) — 워터마크 재조회 직후 · 커밋 전에 부른다(경합 순서를 sleep 없이 고정하는 시험용 — 제품 경로는 넘기지 않음) */
export interface JudgeWriteHooks { afterApprCheck?: () => Promise<void> }

export async function writeJudge(db: Db, r: JudgeRead, c: JudgeComputed, hooks: JudgeWriteHooks = {}): Promise<JudgeWriteOutcome> {
  const basis = basisOf(r.source, r.gens, r.rulesVer);
  const head = { ...basis, areaId: r.source.areaId, ver: r.source.ver, counts: c.counts };
  return db.transaction(async (tx) => {
    // 잠금 순서: 권고 잠금(공유) → 버전 FOR SHARE → 머리 FOR UPDATE(writeJudgeRows · markJudgeHead) — 알림과 같은 순서
    await lockJudgeDictShared(tx);
    if (r.mode === 'full') {
      // 첫 묶음 = full(머리 fresh · 그 영역 · 버전 행 · 색인 · 묘비 갈아 끼움), 나머지 묶음 = 같은 트랜잭션 · 같은 기준의 items(새 항목 id — 비교할 행 없음 → 씀).
      // full이 건너뛰어졌으면(오래된 작업) 나머지도 쓰지 않는다.
      const [first, ...rest] = chunkRows(c.rows, c.refs);
      const w = await writeJudgeRows(tx, head, first!.rows, first!.refs, 'full');
      if (!w.headMoved) return { mode: 'full' as const, written: 0, skipped: c.rows.attrs.length + c.rows.entities.length, headMoved: false, staleAfter: false };
      let written = w.written, skipped = w.skipped;
      for (const ch of rest) {
        const x = await writeJudgeRows(tx, head, ch.rows, ch.refs, 'items');
        written += x.written;
        skipped += x.skipped;
      }
      return { mode: 'full' as const, written, skipped, headMoved: true, staleAfter: await staleIfApprMoved(tx, r, basis, hooks) };
    }
    const ids = new Set(r.items);
    const sel: ProjectedRows = { attrs: c.rows.attrs.filter((x) => ids.has(x.itemId)), entities: c.rows.entities.filter((x) => ids.has(x.itemId)) };
    const present = new Set([...c.rows.attrs, ...c.rows.entities].map((x) => x.itemId));
    const removeItemIds = r.items.filter((id) => !present.has(id));
    let written = 0, skipped = 0;
    const chunks = chunkRows(sel, c.refs.filter((x) => ids.has(x.itemId)));
    for (let i = 0; i < chunks.length; i += 1) {
      const x = await writeJudgeRows(tx, head, chunks[i]!.rows, chunks[i]!.refs, 'items', i === 0 ? { removeItemIds } : {});
      written += x.written;
      skipped += x.skipped;
    }
    const moved = await markJudgeHead(tx, r.source.areaId, r.source.ver, { basis, state: 'fresh', counts: c.counts, built: true });
    return { mode: 'items' as const, written, skipped, headMoved: moved, staleAfter: moved ? await staleIfApprMoved(tx, r, basis, hooks) : false };
  });
}

/** 머리를 잡은 쓰기 트랜잭션 안에서 워터마크가 앞섰으면 같은 기준으로 stale(상태만) — 표시했으면 true */
async function staleIfApprMoved(tx: DbTx, r: JudgeRead, basis: JudgeBasisInput, hooks: JudgeWriteHooks): Promise<boolean> {
  const moved = (await dictApprMark(tx)) > r.apprMark;
  await hooks.afterApprCheck?.();
  return moved ? markJudgeHead(tx, r.source.areaId, r.source.ver, { basis, state: 'stale' }) : false;
}

/**
 * 한 번에 넣는 행 수 — writeJudgeRows는 받은 행 · 역참조를 INSERT 한 문장으로 넣는다(@neodb/db judge-store). 속성 6 000개를 한 문장에 넣으면
 * Postgres 바인드 변수 한도(65 535 — attr_idx 21칸)를 넘고 drizzle SQL 조립이 호출 스택을 넘친다 → 항목 500개씩(역참조는 그 항목 것만) 나눈다.
 * (판정 도우미가 안에서 나눠 넣게 되면 이 나눔은 없애도 된다 — 계약 followup.)
 */
export const JUDGE_WRITE_CHUNK = 500;
export function chunkRows(rows: ProjectedRows, refs: readonly JudgeRefInput[], size = JUDGE_WRITE_CHUNK): Array<{ rows: ProjectedRows; refs: JudgeRefInput[] }> {
  const items: Array<{ kind: 'a' | 'e'; id: string; i: number }> = [
    ...rows.entities.map((x, i) => ({ kind: 'e' as const, id: x.itemId, i })),
    ...rows.attrs.map((x, i) => ({ kind: 'a' as const, id: x.itemId, i })),
  ];
  const byItem = new Map<string, JudgeRefInput[]>();
  for (const r of refs) byItem.set(r.itemId, [...(byItem.get(r.itemId) ?? []), r]);
  const out: Array<{ rows: ProjectedRows; refs: JudgeRefInput[] }> = [];
  for (let s = 0; s < Math.max(1, items.length); s += size) {
    const part = items.slice(s, s + size);
    out.push({
      rows: { attrs: part.filter((p) => p.kind === 'a').map((p) => rows.attrs[p.i]!), entities: part.filter((p) => p.kind === 'e').map((p) => rows.entities[p.i]!) },
      refs: part.flatMap((p) => byItem.get(p.id) ?? []),
    });
  }
  return out;
}

/**
 * 실패를 표시할 기준 — 보통 이 작업의 기준. 머리가 **옛 규칙 판**으로 지어졌으면(규칙 판을 올린 뒤 첫 재구축 — F-775) 그 머리 자신의 기준:
 * markJudgeHead는 규칙 판이 다른 머리를 고치지 않아 실패가 남지 않는다. 표시는 상태만이라 기준 · 투영 행은 그대로이고, 더 새 판 머리는 건드리지 않는다.
 */
async function failedBasis(db: Db, d: JudgeBuildData, mine: JudgeBasisInput): Promise<JudgeBasisInput> {
  const h = await readHead(db, d.areaId, d.ver);
  if (!h || h.rulesVer >= mine.rulesVer) return mine;
  return { srcKind: h.srcKind, srcSeq: h.srcSeq, snapHash: h.snapHash, gens: { dict: h.dictGen, type: h.typeGen, policy: h.policyGen }, rulesVer: h.rulesVer };
}

/**
 * 짓기 한 번 — 읽기 · 계산 · 쓰기. 오류면 머리를 failed(그 작업 기준 — 상태만, 투영 행은 그대로)로 표시하고 다시 던진다(pg-boss 재시도).
 * 사전을 못 읽으면 투영을 쓰지 않는다(빈 사전으로 판정해 전부 미등록으로 덮지 않음 — 할 일 6).
 */
export async function runJudgeBuild(deps: JudgeDeps, d: JudgeBuildData): Promise<JudgeWriteOutcome | null> {
  const part: Partial = { stage: 'source' };
  const t0 = Date.now();
  try {
    const r = await readJudge(deps.db, d, part, deps.rulesVer ?? JUDGE_RULES_VER);
    if (!r) {
      deps.log.info('판정 투영 짓기 대상 없음 — 버전 · 영역이 없거나 확정본 스냅샷이 없습니다', { areaId: d.areaId, ver: d.ver });
      return null;
    }
    const out = await writeJudge(deps.db, r, computeJudge(r));
    const f = { areaId: d.areaId, ver: d.ver, asked: d.mode, mode: out.mode, written: out.written, skipped: out.skipped, ms: Date.now() - t0 };
    if (out.mode === 'full' && !out.headMoved) deps.log.info('판정 투영 건너뜀 — 더 새 결과가 이미 있거나 원본이 바뀌었습니다(다음 훑기가 다시 짓습니다)', f);
    else deps.log.info('판정 투영 지음', f);
    return out;
  } catch (e) {
    if (part.source && part.gens) {
      const errorCode = e instanceof JudgeInputError ? JUDGE_ERRORS.input : JUDGE_ERRORS.build;
      await failedBasis(deps.db, d, basisOf(part.source, part.gens, deps.rulesVer ?? JUDGE_RULES_VER))
        .then((basis) => markJudgeHead(deps.db, d.areaId, d.ver, { basis, state: 'failed', errorCode }))
        .catch((m: unknown) => deps.log.warn('판정 투영 실패 표시 실패', { areaId: d.areaId, ver: d.ver, err: errText(m) }));
    }
    deps.log.warn('판정 투영 짓기 실패 — 재시도', { areaId: d.areaId, ver: d.ver, stage: part.stage, err: errText(e) });
    throw e;
  }
}

/** 작업 정의 — 같은 영역 · 버전은 하나만 대기 · 실행(singletonKey = <areaId>:<ver>). 재시도 3회(10초부터 지수) */
export function createJudgeBuildJob(getDeps: () => JudgeDeps): JobDefinition<JudgeBuildData> {
  return defineJob<JudgeBuildData>({
    name: JUDGE_BUILD,
    timeoutSec: 600,
    retry: { limit: 3, delaySec: 10, backoff: true },
    dedupeKey: judgeBuildKey,
    handler: async (data) => {
      await runJudgeBuild(getDeps(), data);
    },
  });
}
