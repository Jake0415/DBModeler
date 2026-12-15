import { and, asc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { insertAudit, schema, writeNotifications, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, CAND_AUDIT_ACTS, type Actor, type AuditValues, type CandKind, type CandState, type DictItemOp, type DictKind, type NotifyPrefs } from '@neodb/domain';
import { candLinkable, candNameKey, candPlaceView, candRequesters, candState, finishNotices, similarStandard, type CandSimilarEntry, type NotifyDraft, type RulesCtx } from '@neodb/rules';
import { finalNameAbbr } from '../approvals/apply-recheck.js';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import type { Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';

/**
 * 후보 큐 읽기 · 응답 조립(T-P3-202a) — 표 dict.candidates · candidate_places(0029). 상태는 저장하지 않고 @neodb/rules candState로 계산한다.
 * 잠금 순서(후보를 건드리는 모든 경로 — 처리 · 등록 · 신청 candLinks): 후보 행((종류, 이름 키) 순) → 실행자 행 → 영역 → 결재 문서 · 사전 행.
 * 결재 전이 · 사전 반영은 후보 행을 잠그지 않으므로(상태는 계산) 서로 기다리는 고리가 없다.
 */
export type Q = Db | DbTx;
export const C = schema.candidates, PL = schema.candidatePlaces;
const D = schema.documents, I = schema.docItems, A = schema.areas, SYS = schema.systems, P = schema.notifyPrefs;

/** 요청 하나의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }

export type CandRow = typeof C.$inferSelect & { state: CandState };
export const textArr = (xs: readonly string[]): SQL => sql`${sql.param([...xs])}::text[]`;
/** @neodb/rules reserveNorm과 같은 정규화(좁혀 읽기용 — 마지막 판정은 rules) */
const norm = (x: SQL): SQL => sql`upper(regexp_replace(normalize(${x}, NFKC), '\\s+', '', 'g'))`;

/* ---------- 후보 행 ---------- */

/** 조건에 맞는 후보 + 계산한 상태 */
export async function loadCands(db: Q, where: SQL): Promise<CandRow[]> {
  const rows = await db.select({ c: C, step: D.step, itemStatus: I.status }).from(C)
    .leftJoin(D, eq(D.id, C.docId)).leftJoin(I, and(eq(I.docId, C.docId), eq(I.key, C.docItemKey))).where(where);
  return rows.map(({ c, step, itemStatus }) => ({ ...c, state: candState({ closed: c.closed, doc: step ? { step, itemStatus } : null }) }));
}
/**
 * 단어 후보 이름 → 지금 상태 묶음 · 전환 중 후보에 연결된 문서 id(D-129 · MD-42 — 판정 투영을 읽을 때 겹쳐 보이기). 이름 묶음 IN 조회 한 번(D-108 — 요청당 한 번).
 * 같은 이름의 후보가 여럿이면 상태를 모두 모은다(부르는 쪽이 converting > open 순으로 고른다). docs = 전환 중(converting) 후보의 연결 문서(후보 전환 신청이 기록한 docId —
 * 신청 항목 이름은 정규화로 같을 뿐 원문 표기가 다를 수 있어 이름으로 찾지 않는다, TP4002-R11). 열람 검사는 부르는 쪽이
 */
export async function candWordStates(db: Q, names: readonly string[]): Promise<{ states: Map<string, Set<CandState>>; docs: Map<string, string[]> }> {
  const states = new Map<string, Set<CandState>>(), docs = new Map<string, string[]>();
  if (!names.length) return { states, docs };
  for (const c of await loadCands(db, and(eq(C.kind, 'word'), inArray(C.name, [...names]))!)) {
    (states.get(c.name) ?? states.set(c.name, new Set()).get(c.name)!).add(c.state);
    if (c.state === 'converting' && c.docId) (docs.get(c.name) ?? docs.set(c.name, []).get(c.name)!).push(c.docId);
  }
  return { states, docs };
}
export const loadCand = async (db: Q, id: string): Promise<CandRow | undefined> => (await loadCands(db, eq(C.id, id)))[0];

export interface CandHead { id: string; at: string; state: CandState }
/** 목록의 뼈대(등록 순) — 상태별 수와 쪽 나누기에 쓴다 */
export async function loadHeads(db: Q, area: string | null): Promise<CandHead[]> {
  const rows = await db.select({
    id: C.id, at: sql<string>`to_char(${C.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`, closed: C.closed, step: D.step, itemStatus: I.status,
  }).from(C).leftJoin(D, eq(D.id, C.docId)).leftJoin(I, and(eq(I.docId, C.docId), eq(I.key, C.docItemKey)))
    .where(area ? sql`exists (select 1 from ${PL} p where p.cand_id = ${C.id} and p.area_id = ${area})` : undefined)
    .orderBy(asc(C.createdAt), asc(C.id));
  return rows.map((r) => ({ id: r.id, at: r.at, state: candState({ closed: r.closed, doc: r.step ? { step: r.step, itemStatus: r.itemStatus } : null }) }));
}

/** 후보 행 잠금 — (종류, 이름 키) 순(등록의 한 줄씩 넣기와 같은 순서) */
export async function lockCands(tx: DbTx, ids: readonly string[]): Promise<void> {
  if (ids.length) await tx.select({ id: C.id }).from(C).where(inArray(C.id, [...ids])).orderBy(asc(C.kind), sql`${C.nameKey} collate "C"`).for('update');
}

/* ---------- 응답 모양(계약 조각 Candidate · CandidateDetail) ---------- */

export interface PersonDto { id: string; name: string | null }
export interface CandStandardDto { id: string; kind: 'word' | 'term' | 'entity-term'; src: 'common' | 'org'; name: string; abbr: string }
export interface CandidateDto {
  id: string; rev: number; kind: CandKind; name: string; abbr: string; state: CandState; placeCount: number; createdAt: string; createdBy: PersonDto;
  doc: { id: string | null; visible: boolean } | null; similar: CandStandardDto | null;
  here?: Array<{ ver: number; entId: string; entName: string; attrId: string | null; attrName: string | null }>;
  /** 부른 사람이 등록했거나 발생 위치를 하나 이상 남겼다(F-1531 · iam-users 조각 CandidateMine — 목록 행 칸, 상세에는 싣지 않는다) */
  mine?: boolean;
}
export interface CandidateDetailDto extends CandidateDto {
  why: string; places: Array<Record<string, unknown>>; requesters: PersonDto[]; openRequest: { docId: string; itemKey: string } | null;
  closed: { state: 'rejected' | 'guided'; why: string; by: PersonDto; at: string; standard: CandStandardDto | null } | null;
}

const personOf = (ctx: RulesCtx) => {
  const names = new Map(ctx.users.map((u) => [u.id, u.name]));
  return (id: string): PersonDto => ({ id, name: names.get(id) ?? null });
};

type SimRow = { id: string; kind: CandSimilarEntry['kind']; src: 'common' | 'org'; name: string; abbr: string; synonyms: string[]; forbidden: string[] };
/** 유사 표준어(@neodb/rules similarStandard) — 세 조건(동의어 · 금칙어 / 약어 / 한 글자 다른 단어)으로 좁혀 읽어 후보마다 판정한다 */
async function similarOf(db: Q, rows: readonly CandRow[]): Promise<Map<string, CandStandardDto | null>> {
  const out = new Map<string, CandStandardDto | null>();
  for (const kind of ['word', 'term'] as const) {
    const cs = rows.filter((r) => r.kind === kind);
    if (!cs.length) continue;
    const keys = textArr([...new Set(cs.map((c) => c.nameKey))]), abbrs = textArr([...new Set(cs.map((c) => candNameKey(c.abbr)).filter(Boolean))]);
    const hit = (near: SQL) => sql`t.status = 'active' and (upper(t.abbr) = any(${abbrs}) or (cardinality(t.synonyms) + cardinality(t.forbidden) > 0
      and exists (select 1 from unnest(t.synonyms || t.forbidden) s where ${norm(sql`s`)} = any(${keys})))${near})`;
    const cols = sql`t.id, t.src, t.name, t.abbr, t.synonyms, t.forbidden`;
    const heads = [...new Set(cs.map((c) => `${[...c.nameKey].length}:${[...c.nameKey][0]}`))];
    const near = sql` or (char_length(${norm(sql`t.name`)}) || ':' || left(${norm(sql`t.name`)}, 1)) = any(${textArr(heads)})`;
    const found = (await db.execute(kind === 'word'
      ? sql`select 'word' as kind, ${cols} from dict.words t where ${hit(near)}`
      : sql`select 'term' as kind, ${cols} from dict.terms t where ${hit(sql``)} union all select 'entity-term' as kind, ${cols} from dict.entity_terms t where ${hit(sql``)}`)).rows as unknown as SimRow[];
    const prepared = found.map((r) => ({ e: { ...r, status: 'active' as const }, key: [...candNameKey(r.name)], alias: new Set([...r.synonyms, ...r.forbidden].map(candNameKey)), abbr: candNameKey(r.abbr) }));
    for (const c of cs) {
      const key = [...c.nameKey], abbr = candNameKey(c.abbr);
      // 한 번에 모은 항목에서 이 후보에 걸릴 만한 것만 rules에 넘긴다
      const s = similarStandard(c, prepared.filter((x) => x.alias.has(c.nameKey) || (!!abbr && x.abbr === abbr) || (x.key.length === key.length && x.key[0] === key[0])).map((x) => x.e));
      out.set(c.id, s ? { id: s.id, kind: s.kind as CandStandardDto['kind'], src: s.src, name: s.name, abbr: s.abbr } : null);
    }
  }
  return out;
}

/** 후보 → 응답(목록 한 줄). area를 주면 here(그 영역의 발생 위치)를 싣는다 — 볼 수 있는 영역인지는 부르는 쪽이 먼저 본다 */
export async function candDtos(db: Q, ctx: RulesCtx, me: Actor, rows: readonly CandRow[], area: string | null = null): Promise<CandidateDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id), person = personOf(ctx);
  const count = new Map((await db.select({ id: PL.candId, n: sql<string>`count(*)` }).from(PL).where(inArray(PL.candId, ids)).groupBy(PL.candId)).map((r) => [r.id, Number(r.n)]));
  const here = area ? await db.select({ candId: PL.candId, ver: PL.ver, entId: PL.entId, entName: PL.entName, attrId: PL.attrId, attrName: PL.attrName }).from(PL).where(and(inArray(PL.candId, ids), eq(PL.areaId, area))).orderBy(PL.id) : [];
  const visible = await docsVisibleTo(db, me.id, rows.map((r) => r.docId));
  const similar = await similarOf(db, rows);
  // 본인 참여(F-1531) — 발생 위치를 남긴 후보(상세 places by와 같은 기준) — 목록 질의에서 한 번에
  const placedByMe = new Set((await db.selectDistinct({ id: PL.candId }).from(PL).where(and(inArray(PL.candId, ids), eq(PL.by, me.id)))).map((r) => r.id));
  return rows.map((r) => {
    const see = !!r.docId && visible.get(r.docId) === true;
    return {
      id: r.id, rev: r.rev, kind: r.kind, name: r.name, abbr: r.abbr, state: r.state, placeCount: count.get(r.id) ?? 0, createdAt: r.createdAt.toISOString(), createdBy: person(r.createdBy),
      doc: r.docId ? { id: see ? r.docId : null, visible: see } : null, similar: similar.get(r.id) ?? null,
      ...(area ? { here: here.filter((p) => p.candId === r.id).map(({ candId: _, ...p }) => p) } : {}),
      mine: r.createdBy === me.id || placedByMe.has(r.id),
    };
  });
}

/** 추가 항목이 사전에 반영될 이름 — 결재 반영과 같은 함수(추가는 항목 이름. 신청 값 after.name은 반영하지 않는다). 후보와 견주는 곳은 모두 이것을 쓴다(TP3202a-02) */
export const requestItemName = (x: { op: DictItemOp; name: string; after?: Record<string, unknown> | null }): string => finalNameAbbr({ op: x.op, name: x.name, abbr: '', after: x.after ?? null })?.name ?? x.name;

/** 같은 이름을 추가하는 진행 중 신청 중 호출자가 볼 수 있는 첫 것(먼저 올린 것부터). 볼 수 없는 것만 있으면 null */
async function openRequestOf(db: Q, me: Actor, c: CandRow): Promise<{ docId: string; itemKey: string } | null> {
  const kinds: DictKind[] = c.kind === 'word' ? ['word'] : ['term', 'entity-term'];
  const rows = (await db.select({ docId: D.id, step: D.step, key: I.key, kind: I.kind, op: I.op, name: I.name, after: I.after, status: I.status }).from(I).innerJoin(D, eq(D.id, I.docId))
    .where(and(eq(D.type, 'dict'), inArray(D.step, [...APPR_REVIEW_STEPS]), inArray(I.kind, kinds), eq(I.op, 'add'), eq(I.status, 'pending'), sql`${norm(sql`${I.name}`)} = ${c.nameKey}`))
    .orderBy(D.createdAt, D.id, I.seq)).filter((x) => x.docId !== c.docId && x.kind !== 'class' && candLinkable(c, x.step, { kind: x.kind, op: x.op, name: requestItemName(x), status: x.status }));
  if (!rows.length) return null;
  const visible = await docsVisibleTo(db, me.id, rows.map((x) => x.docId));
  const hit = rows.find((x) => visible.get(x.docId));
  return hit ? { docId: hit.docId, itemKey: hit.key } : null;
}

/** 사전 항목 하나(단어 · 용어 · 엔터티 용어) — share면 행을 FOR SHARE로 잡는다 */
export async function standardOf(db: Q, kind: CandKind, id: string, share = false): Promise<(CandStandardDto & { status: string }) | null> {
  for (const [k, t] of kind === 'word' ? [['word', schema.words] as const] : [['term', schema.terms] as const, ['entity-term', schema.entityTerms] as const]) {
    const sel = db.select({ id: t.id, src: t.src, name: t.name, abbr: t.abbr, status: t.status }).from(t).where(eq(t.id, id));
    const [r] = share ? await sel.for('share') : await sel;
    if (r) return { ...r, kind: k };
  }
  return null;
}
/** 같은 이름의 표준이 지금 사전에서 사용 중인가 */
export async function liveStandard(db: Q, kind: CandKind, nameKey: string): Promise<boolean> {
  const one = (t: 'words' | 'terms' | 'entity_terms') => sql`exists (select 1 from dict.${sql.raw(t)} t where t.status = 'active' and ${norm(sql`t.name`)} = ${nameKey})`;
  const [r] = (await db.execute(sql`select ${kind === 'word' ? one('words') : sql`${one('terms')} or ${one('entity_terms')}`} as live`)).rows as Array<{ live: boolean }>;
  return r?.live === true;
}

export async function candDetail(db: Q, ctx: RulesCtx, me: Actor, c: CandRow): Promise<CandidateDetailDto> {
  const person = personOf(ctx);
  // 상세(CandidateDetail)는 mine 칸이 없다 — 목록 행 칸(F-1531)만
  const { mine: _mine, ...dto } = (await candDtos(db, ctx, me, [c]))[0]!;
  // 지워진 영역은 위치를 열 수 없으므로 범위 밖과 같게 가린다
  const places = await db.select({
    areaId: A.id, areaName: A.name, systemCode: A.systemCode, systemName: SYS.name, ver: PL.ver, entId: PL.entId, entName: PL.entName, attrId: PL.attrId, attrName: PL.attrName, by: PL.by, at: PL.at,
  }).from(PL).leftJoin(A, and(eq(A.id, PL.areaId), isNull(A.deletedAt))).leftJoin(SYS, eq(SYS.code, A.systemCode)).where(eq(PL.candId, c.id)).orderBy(PL.id);
  const std = c.guideItemId ? await standardOf(db, c.kind, c.guideItemId) : null;
  return {
    ...dto,
    why: c.why,
    places: places.map((p) => ({ ...candPlaceView(ctx, me, p), by: person(p.by), at: p.at.toISOString() })),
    requesters: candRequesters(c.createdBy, places).map(person),
    openRequest: await openRequestOf(db, me, c),
    closed: c.closed ? {
      state: c.closed, why: c.closedWhy!, by: person(c.closedBy!), at: c.closedAt!.toISOString(),
      standard: std ? { id: std.id, kind: std.kind, src: std.src, name: c.guideName!, abbr: c.guideAbbr! } : null,
    } : null,
  };
}

/* ---------- 쓰기 도우미(업무 트랜잭션 안) ---------- */

/** 발생 위치를 등록한 사람들(오래된 것부터) */
export const placeBys = (db: Q, candId: string): Promise<Array<{ by: string }>> => db.select({ by: PL.by }).from(PL).where(eq(PL.candId, candId)).orderBy(PL.id);

/** 알림 — 업무 키 `cand:<id>:<rev>`. 돌려주는 값 = 받는 사람 수 */
export async function notifyCand(tx: DbTx, ctx: RulesCtx, c: { id: string; rev: number }, drafts: readonly NotifyDraft[]): Promise<number> {
  const ids = [...new Set(drafts.flatMap((d) => d.to))];
  if (!ids.length) return 0;
  const prefs = new Map((await tx.select({ id: P.userId, appOff: P.appOff, mailOff: P.mailOff }).from(P).where(inArray(P.userId, ids)))
    .map((r) => [r.id, { appOff: r.appOff as NotifyPrefs['appOff'], mailOff: r.mailOff as NotifyPrefs['mailOff'] }]));
  const rows = finishNotices(ctx, drafts, `cand:${c.id}:${c.rev}`, prefs);
  await writeNotifications(tx, rows);
  return new Set(rows.map((r) => r.userId)).size;
}

/** 감사 한 줄(대상 = 후보 이름) — 남기지 못하면 업무도 되돌린다 */
export async function auditCand(tx: DbTx, me: Actor, origin: WriteOrigin, a: { act: keyof typeof CAND_AUDIT_ACTS; name: string; why: string; before?: AuditValues | null; after?: AuditValues | null }): Promise<void> {
  try {
    await insertAudit(tx, { actor: { id: me.id, name: me.name }, for: null, ip: origin.ip, kind: 'work', act: CAND_AUDIT_ACTS[a.act], target: a.name, why: a.why, sysCode: null, before: a.before ?? null, after: a.after ?? null });
  } catch (e) {
    throw e instanceof AppError ? e : fail('SERVER_AUDIT_FAILED', { verb: '바꾸' });
  }
}
