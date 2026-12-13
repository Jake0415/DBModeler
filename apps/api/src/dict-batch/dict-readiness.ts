/**
 * 사전 준비도(T-P4-002b · F-1324 — 조각 dictReadinessGet, BH-import-excel-089) — 엑셀 정의서 가져오기 ① 띠.
 * words · terms = 사용 중(status active — 공통표준 + 기관), *Org = 그중 기관(src org).
 * pendAdds = 결재 진행 중(da · biz · final) 사전 문서 중 단어 · 용어 추가 항목이 있는 문서 수 — 부른 사람이 볼 수 있는 문서만
 * (rules docVisibility — canUserSeeDoc과 같은 답, 열람 범위 밖 문서는 수에도 넣지 않는다). 읽기만 — 감사 없음.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { APPR_REVIEW_STEPS, type Actor, type DictReadiness } from '@neodb/domain';
import { canUser, docVisibility } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import type { Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadRulesCtx, visibilitySql } from '../approvals/approvals.sql.js';

const D = schema.documents, I = schema.docItems;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;

export async function dictReadiness(db: Db, actor: Actor): Promise<DictReadiness> {
  // 서비스 재검사 — 지금 DB의 계정(중지 · 기한 지남 · 권한 회수면 가드와 같은 403 FORBIDDEN, 조각 x-errors 안)
  const { ctx, users } = await loadRulesCtx(db);
  const me = users.get(actor.id);
  if (!me || !canUser(baseCtx(), me, 'dict.view')) throw fail('FORBIDDEN', { roles: '사전 조회 권한이 있는 사람', action: '사전 준비도 보기' }, { detail: { perm: 'dict.view' } });
  const [c] = rowsOf<{ words: number; words_org: number; terms: number; terms_org: number }>(await db.execute(sql`select
    (select count(*)::int from dict.words where status = 'active') as words,
    (select count(*)::int from dict.words where status = 'active' and src = 'org') as words_org,
    (select count(*)::int from dict.terms where status = 'active') as terms,
    (select count(*)::int from dict.terms where status = 'active' and src = 'org') as terms_org`));
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(D).where(and(
    eq(D.type, 'dict'),
    inArray(D.step, [...APPR_REVIEW_STEPS]),
    visibilitySql(docVisibility(ctx, me)),
    sql`exists (select 1 from ${I} i where i.doc_id = ${D.id} and i.kind in ('word', 'term') and i.op = 'add')`,
  ));
  return { words: c?.words ?? 0, wordsOrg: c?.words_org ?? 0, terms: c?.terms ?? 0, termsOrg: c?.terms_org ?? 0, pendAdds: p?.n ?? 0 };
}
