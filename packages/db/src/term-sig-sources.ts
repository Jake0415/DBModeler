import { sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';

/**
 * 참조 서명 근거(T-P6-302b · D-188 3항 — F-696 · MD-50) — @neodb/rules TermSigHashSource와 같은 구조(db는 rules를 import하지 않는다).
 * 판 = 각 행의 ver. 그룹은 id만(domain_groups.rev는 이름 · 설명 수정에도 오르는 잠금 값이라 싣지 않는다 — D-188 1항).
 */
export interface TermSigSourceRow {
  term: { id: string; ver: number };
  /** 용어 word_ids 순서 — 사전에 없는 단어 id는 빠진다 */
  words: Array<{ id: string; ver: number }>;
  dom: { id: string; ver: number } | null;
  /** 도메인의 분류(domains.class_id) */
  cls: { id: string; ver: number } | null;
  /** 도메인의 그룹(domains.group_id, 없으면 분류의 group_id) */
  grp: { id: string } | null;
}

interface Row {
  id: string; ver: number | string; words: Array<{ id: string; ver: number | string }> | null;
  did: string | null; dver: number | string | null; cid: string | null; cver: number | string | null; gid: string | null;
}

/**
 * 용어 id 목록 → 서명 근거(용어 · 단어 · 도메인 · 분류 · 그룹을 한 질의로). 요청 순서대로 · 같은 id는 한 번 · 없는 용어 id는 빠진다.
 * 적용 범위 · 상태(폐기)는 거르지 않는다 — 이미 연결한 용어의 지금 판을 보는 것이라 폐기 용어도 서명은 만든다(폐기 판정은 따로).
 * 읽기 오류는 그대로 던진다.
 */
export async function readTermSigSources(db: Db | DbTx, termIds: readonly string[]): Promise<TermSigSourceRow[]> {
  const ids = [...new Set(termIds)];
  if (!ids.length) return [];
  const rows = (await db.execute(sql`
    select t.id, t.ver,
      (select json_agg(json_build_object('id', w.id, 'ver', w.ver) order by x.ord)
         from unnest(t.word_ids) with ordinality as x(id, ord) join dict.words w on w.id = x.id) as words,
      d.id as did, d.ver as dver, c.id as cid, c.ver as cver, coalesce(d.group_id, c.group_id) as gid
    from dict.terms t
      left join dict.domains d on d.id = t.domain_id
      left join dict.domain_classes c on c.id = d.class_id
    where t.id = any(array[${sql.join(ids.map((x) => sql`${x}`), sql`, `)}]::text[])`)).rows as unknown as Row[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: TermSigSourceRow[] = [];
  for (const id of ids) {
    const r = byId.get(id);
    if (!r) continue;
    out.push({
      term: { id: r.id, ver: Number(r.ver) },
      words: (r.words ?? []).map((w) => ({ id: w.id, ver: Number(w.ver) })),
      dom: r.did !== null ? { id: r.did, ver: Number(r.dver) } : null,
      cls: r.cid !== null ? { id: r.cid, ver: Number(r.cver) } : null,
      grp: r.gid !== null ? { id: r.gid } : null,
    });
  }
  return out;
}
