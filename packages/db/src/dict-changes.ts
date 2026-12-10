import { sql, type SQL } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';

/**
 * 사전 변경 내역(SC-16, dict-history.html) 조회 도우미(T-P2-201b, D-036) — GET /api/v1/dictionary/changes(dictionaryListChanges)가 부른다.
 * 원천 = appr.doc_items(status applied · before/after) + appr.documents(type dict · step done · done_at · req · key). 새 표 없음(dict.changes는 P3).
 *   처리자 = 그 문서의 마지막 승인(doc_history act approve) — 직접 반영(데이터 보완)은 수행자 자신.
 *   반영 구분 = documents.key가 DICT_DIRECT_KEY_PREFIX_DB로 시작하면 direct(데이터 보완), 아니면 approved(사용자 변경 승인).
 * 매개변수 해석(검색어 정규화 · 기간 → since · 쪽)은 @neodb/rules parseDictChangeQuery · dictChangeSince, 칸별 전후는 dictChangeFields(API가 before/after로).
 * 값 목록은 @neodb/domain dict-check.ts와 같다(worktree 접합 때문에 import 없이 — schema.ts와 같은 처리, 같음은 시험이 확인).
 */

/** @neodb/domain DICT_DIRECT_KEY_PREFIX와 같은 값 */
export const DICT_DIRECT_KEY_PREFIX_DB = 'dict-direct:';

export interface DictChangeFilterDb {
  /**
   * 검색 낱말(@neodb/rules parseDictChangeQuery words — 정규화 · 소문자, 빈 목록 = 전체). 목록 표준 L-2(목업 listMatch 'doc'):
   * 낱말마다 한 칸 안에서 부분 일치(칸의 공백을 지운 값도, 대소문자 무시), 모든 낱말 AND. 낱말이 둘 이상이면 붙여 쓴 낱말이 한 칸에 맞아도 일치.
   * 칸 = 표시 이름(반영 뒤 after.name) · 신청 때 이름 · 영문약어(반영 뒤 · 신청 때) · 항목 ID · 신청번호 · 처리자 ID · 처리자 이름.
   */
  words: readonly string[];
  act: 'all' | 'add' | 'change' | 'retire' | 'publish';
  /** 이 시각 이후 반영(null = 제한 없음) */
  since: Date | null;
  offset: number;
  limit: number;
}

export interface DictChangeRowDb {
  /** 반영 시각(ISO) */
  at: string;
  item: string;
  itemId: string | null;
  kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code';
  act: 'add' | 'change' | 'retire' | 'delete';
  origin: 'approved' | 'direct';
  ver: number | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  docId: string;
  itemKey: string;
  req: string;
  reqName: string | null;
  by: string | null;
  byName: string | null;
  /** 공표 차수 — 공표 기록(P3) 전까지 늘 null */
  pub: number | null;
}

const escLike = (s: string) => s.replace(/[\\%_]/gu, (c) => `\\${c}`);

/** 전각 영숫자 · 기호(U+FF01 ~ U+FF5E) + 전각 공백(U+3000) → 반각(U+0021 ~ U+007E) + 공백 — translate 인자 */
const FULL = String.fromCharCode(...Array.from({ length: 94 }, (_, i) => 0xff01 + i), 0x3000);
const HALF = String.fromCharCode(...Array.from({ length: 94 }, (_, i) => 0x21 + i), 0x20);
/**
 * 비교 칸 정규화(TP2201b-R1-01) — 검색어와 같은 규칙(@neodb/rules changeSearchNorm · 목업 listMatch normQ): NFC → 전각 → 반각 → 소문자.
 * 칸에 같은 정규화를 해야 전각으로 저장된 값(예 처리자 이름 ＡＢＣ)을 전각 · 반각 입력 둘 다로 찾는다.
 */
/**
 * 공백 글자 대괄호 식(F-371 · F-400) — @neodb/rules SEARCH_SPACE_CLASS와 같은 값(목업 JS \s 집합: NBSP · U+1680 · U+2000 ~ 200A · U+2028 · 2029 · 202F · 205F · 3000 · FEFF 포함).
 * PostgreSQL `\s`는 로캘에 따라 NBSP를 빼므로 글자를 직접 나열해 매개변수로 넘긴다. 같음은 test/dict-changes.test.ts가 확인한다.
 */
export const SPACE_CLASS_DB = `[${String.fromCharCode(0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, ...Array.from({ length: 11 }, (_, i) => 0x2000 + i), 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff)}]`;
const normCol = (c: SQL): SQL => sql`lower(translate(normalize(${c}, NFC), ${FULL}, ${HALF}))`;

/** 목록 한 쪽 + total(필터 뒤 건수) + base(기간만 적용한 건수 — 목업 ‘base건 중 R건’). 정렬 = 반영 시각 · 신청번호 · 항목 순서 내림차순(최근 순) */
export async function listDictChanges(db: Db | DbTx, f: DictChangeFilterDb): Promise<{ items: DictChangeRowDb[]; total: number; base: number }> {
  const period: SQL = f.since ? sql`and d.done_at >= ${f.since.toISOString()}::timestamptz` : sql``;
  const from = sql`from appr.doc_items di
    join appr.documents d on d.id = di.doc_id
    left join lateral (select h.who from appr.doc_history h where h.doc_id = d.id and h.act = 'approve' order by h.at desc, h.id desc limit 1) h on true
    left join iam.users ub on ub.id = h.who
    left join iam.users ur on ur.id = d.req
    where d.type = 'dict' and d.step = 'done' and di.status = 'applied' ${period}`;
  const fields = [
    sql`coalesce(di.after->>'name', di.name)`,
    sql`di.name`,
    sql`coalesce(di.after->>'abbr', di.abbr)`,
    sql`di.abbr`,
    sql`coalesce(di.item_id, di.after->>'id', '')`,
    sql`d.id`,
    sql`coalesce(h.who, '')`,
    sql`coalesce(ub.name, '')`,
  ];
  /** 낱말 하나 — 어느 한 칸에(정규화한 칸 그대로 또는 그 값에서 공백을 지운 값) 부분 일치. 낱말은 이미 같은 정규화를 거쳤다(@neodb/rules changeSearchNorm) */
  const one = (w: string): SQL => {
    const pat = `%${escLike(w)}%`;
    return sql`(${sql.join(
      fields.map((c) => {
        const n = normCol(c);
        return sql`${n} like ${pat} or regexp_replace(${n}, ${SPACE_CLASS_DB}, '', 'g') like ${pat}`;
      }),
      sql` or `,
    )})`;
  };
  const words = f.words.filter(Boolean);
  const every = words.length ? sql`(${sql.join(words.map(one), sql` and `)})` : null;
  const search: SQL = !every ? sql`` : words.length > 1 ? sql`and (${one(words.join(''))} or ${every})` : sql`and ${every}`;
  const act: SQL = f.act === 'all' ? sql`` : f.act === 'publish' ? sql`and false` : sql`and di.op = ${f.act}`;
  const where = sql`${from} ${act} ${search}`;

  const counted = await db.execute<{ total: string; base: string }>(
    sql`select (select count(*) ${where}) as total, (select count(*) ${from}) as base`,
  );
  const rows = await db.execute<{
    at: Date | string;
    item: string;
    item_id: string | null;
    kind: DictChangeRowDb['kind'];
    op: DictChangeRowDb['act'];
    doc_key: string;
    item_ver: number | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    doc_id: string;
    item_key: string;
    req: string;
    req_name: string | null;
    by: string | null;
    by_name: string | null;
  }>(sql`select d.done_at as at, coalesce(di.after->>'name', di.name) as item, coalesce(di.item_id, di.after->>'id') as item_id, di.kind, di.op,
      d.key as doc_key, di.item_ver, di.before, di.after, di.doc_id, di.key as item_key, d.req, ur.name as req_name, h.who as by, ub.name as by_name
    ${where}
    order by d.done_at desc, di.doc_id desc, di.seq desc
    limit ${f.limit} offset ${f.offset}`);

  const items = rows.rows.map((r): DictChangeRowDb => {
    const afterVer = r.after && typeof r.after.ver === 'number' ? r.after.ver : null;
    return {
      at: new Date(r.at).toISOString(),
      item: r.item,
      itemId: r.item_id,
      kind: r.kind,
      act: r.op,
      origin: r.doc_key.startsWith(DICT_DIRECT_KEY_PREFIX_DB) ? 'direct' : 'approved',
      ver: afterVer ?? (r.op === 'add' ? 1 : r.item_ver == null ? null : r.item_ver + 1),
      before: r.before,
      after: r.after,
      docId: r.doc_id,
      itemKey: r.item_key,
      req: r.req,
      reqName: r.req_name,
      by: r.by,
      byName: r.by_name,
      pub: null,
    };
  });
  const c = counted.rows[0]!;
  return { items, total: Number(c.total), base: Number(c.base) };
}
