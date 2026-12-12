// 판정 입력 읽기(T-P2-502 — 설계 §13.3 · §13.8 ‘입력을 명시적으로’). 모델(작업본 · 확정본/제출본)과 사전 · 정책 · 신청 문서를 읽어
// @neodb/rules stdJudge 입력으로 만든다. 사전 읽기는 api model-check.ctx loadStdJudgeInput과 같은 공용 함수(@neodb/db readJudgeDictRows + @neodb/rules judgeDictOf — F-558).
import { sql } from 'drizzle-orm';
import type { Dbms } from '@neodb/domain';
import { readCandWords, readJudgeDictRows, type Db, type DbTx } from '@neodb/db';
import { toDdlExtra, toSnapshot, type Snapshot } from '@neodb/model-doc';
import { judgeDictNames, judgeDictOf, mergeDdlExtra, type DdlExtra, type ModelCheckModel, type StdAlignTerm, type StdJudgeDict, type StdJudgeOptions } from '@neodb/rules';
import { loadDoc } from '../intake/plan-context.js';
import { loadCheckPolicy } from './policy.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/**
 * 스냅샷(model-doc toSnapshot 결과 · model.snapshots.body) → rules ModelCheckModel. 모델 만들기는 이 함수 한 곳.
 * - 스냅샷은 이미 살아 있는 항목만(liveItems — 지운 항목 없음, §13.1 304줄).
 * - extra(표준 표시 속성 s · reqDoc · exReason · term, 엔터티 reqDoc · term · uks, 관계 noFk): model-doc toDdlExtra(F-572 · T-P2-602s) —
 *   api 확정 신청 검증(model-check.ctx checkModelOf)과 같은 변환이라 투영 code · reason이 신청 판정과 같다.
 *   본문에 이미 extra가 있으면(이전 판 · 직접 만든 사본) 그 위에 문서 표시를 항목 · 칸 단위로 덮는다. 표시가 없는 속성은 이름으로 판정한다.
 */
export function modelOfSnapshot(snap: Snapshot | Record<string, unknown> | null | undefined): ModelCheckModel {
  const b = (snap ?? {}) as Record<string, unknown>;
  const entities = (Array.isArray(b.entities) ? b.entities : []) as Array<Record<string, unknown>>;
  const relations = Array.isArray(b.relations) ? b.relations : [];
  const base = b.extra && typeof b.extra === 'object' ? (b.extra as DdlExtra) : undefined;
  const norm = entities.filter((e) => e && typeof e === 'object').map((e) => ({ ...e, attrs: Array.isArray(e.attrs) ? e.attrs : [] }));
  // DocDdlExtra → DdlExtra 대입 — 두 모양이 어긋나면 여기서 타입 오류(구조 고정)
  const fromDoc: DdlExtra = toDdlExtra({ entities: norm, relations } as unknown as Parameters<typeof toDdlExtra>[0]);
  const extra = mergeExtra(base, fromDoc);
  return { entities, relations, ...(extra ? { extra } : {}) } as unknown as ModelCheckModel;
}

/** 본문 extra 위에 문서 표시를 항목 · 칸 단위로 덮는다 — @neodb/rules mergeDdlExtra(화면 표 보기 지문과 같은 함수, TPG6F26-03) */
export const mergeExtra = mergeDdlExtra;

/** 판정 원본 — 작업본(edit: 문서 재생 · 마지막 순번) 또는 확정본/제출본(review · confirmed: 그 버전 스냅샷 본문 · 해시) */
export interface JudgeSource {
  areaId: string;
  ver: number;
  systemCode: string;
  srcKind: 'work' | 'snap';
  srcSeq: number | null;
  snapHash: string | null;
  model: ModelCheckModel;
}

/**
 * 그 버전의 원본을 읽는다 — 버전 · 영역(삭제 보관 제외)이 없으면 null.
 * 작업본은 apps/worker intake plan-context.ts loadDoc(체크포인트 + 뒤 갱신 — F-419로 고치지 않고 가져다 씀) → toSnapshot. 문서가 아직 없으면 빈 모델 · 순번 0.
 * 확정본 · 제출본은 snapshots.body 그대로(제출 때 toSnapshot으로 만든 본문).
 */
export async function readJudgeSource(db: Q, areaId: string, ver: number): Promise<JudgeSource | null> {
  const [v] = rowsOf<{ state: 'edit' | 'review' | 'confirmed'; system_code: string; hash: string | null; body: Record<string, unknown> | null }>(await db.execute(sql`
    select v.state, a.system_code, s.hash, s.body from model.model_versions v join catalog.areas a on a.id = v.area_id and a.deleted_at is null
    left join model.snapshots s on s.id = v.snapshot_id where v.area_id = ${areaId} and v.ver = ${ver}`));
  if (!v) return null;
  if (v.state === 'edit') {
    const d = await loadDoc(db, areaId, ver);
    return { areaId, ver, systemCode: v.system_code, srcKind: 'work', srcSeq: d?.seq ?? 0, snapHash: null, model: modelOfSnapshot(d ? toSnapshot(d.doc) : null) };
  }
  if (!v.hash) return null;
  return { areaId, ver, systemCode: v.system_code, srcKind: 'snap', srcSeq: null, snapHash: v.hash, model: modelOfSnapshot(v.body) };
}

export interface JudgeInput {
  dict: StdJudgeDict;
  opts: StdJudgeOptions;
  /** judgeRefs · 투영 term_id · domain_id에 쓰는 용어(속성 = 용어, 엔터티 = 엔터티 용어) */
  terms: StdAlignTerm[];
}

/**
 * 열린 신청 중 다른 시스템 전용 엔터티 용어는 판정에서 뺀다(R-28 · T-P3-G6F4 수정 1 · G6F4-01) — api model-check.ctx scopeOpenEntityTerms ·
 * std-align context waitItems(foreignItem)와 같은 규칙: 적용 범위(after.scope)가 system이고 대상 시스템(after.targetSystem)이 이 시스템이 아니면 다른 시스템 전용.
 * 속성 용어(term) 판정은 그대로(예전과 같음).
 */
export function scopeOpenEntityTerms<T extends { kind: string; after: Record<string, unknown> | null }>(open: readonly T[], system: string): T[] {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return open.filter((r) => r.kind !== 'entity-term' || !(s(r.after?.scope) === 'system' && s(r.after?.targetSystem) !== system));
}

/**
 * 사전 · 정책 읽기 — 사전은 api(확정 신청 검증 · 표준 맞추기)와 같은 공용 함수(행 읽기 readJudgeDictRows · 조립 judgeDictOf): 삭제가 승인된 용어 = 사라진 용어(T-GONE — F-809).
 * - 엔터티 용어(entityTerms)를 주어 테이블명이 있는 엔터티 행도 stdJudge가 낸다(MD-54 · F-711).
 * - 검수 기준: 지금 판(policy.ts) — 부르는 쪽의 스냅샷(판정 세대와 같은 트랜잭션)에서 읽는다. dbms = 시스템 DBMS. 비대상 규칙 = 기본(STD_NA_RULES).
 * 읽기 오류는 그대로 던진다 — 빈 사전으로 판정해 전부 미등록으로 덮지 않는다.
 */
export async function loadJudgeInput(db: Q, model: ModelCheckModel, systemCode: string): Promise<JudgeInput> {
  const [sys] = rowsOf<{ dbms: Dbms }>(await db.execute(sql`select dbms from catalog.systems where code = ${systemCode}`));
  const rows = await readJudgeDictRows(db, judgeDictNames(model));
  const { dict, docs, terms } = judgeDictOf({ ...rows, open: scopeOpenEntityTerms(rows.open, systemCode), cands: await readCandWords(db) });
  return { dict, opts: { policy: await loadCheckPolicy(db), ...(sys ? { dbms: sys.dbms } : {}), docs, entityTerms: terms }, terms };
}
