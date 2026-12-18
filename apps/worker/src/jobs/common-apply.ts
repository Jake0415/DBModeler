// 공통표준 새 판 — 반영(T-P3-602a). 최종 승인 트랜잭션(api)이 apply_state queued · apply_run + 1과 outbox `intake.read`(payload { commonBatchId, run })를 쓴다.
// 한 트랜잭션: 묶음 권고 잠금 → 반영 구역 · 사전 행 잠금 → 재검사 → 사전(추가 · 변경 · 사용 중지) → 새 판 · 판 보관 → 항목 applied · 예약 해제 → 문서 done · 묶음 done.
//   하나라도 실패하면 전부 되돌리고 apply_state failed + 이력 recheck_fail(다시 승인하거나 반려한다).
// 두 번 반영하지 않기: 같은 묶음의 실행은 권고 잠금으로 차례를 서고, 잠금 뒤 apply_run이 다르거나 상태가 queued · running이 아니면 아무것도 하지 않는다.
// 문서 행은 마지막에만 잠근다 — queued · running인 동안 api가 문서 처리를 막으므로(409 applying) 그사이 문서 · 항목은 바뀌지 않는다.
// 공통 신청은 공통 항목만: 고치는 문장마다 src = 'common'과 기대 버전을 조건으로 건다. 지우지 않는다(폐기 = 사용 중지).
import { sql, type SQL } from 'drizzle-orm';
import { insertAudit, writeOutbox, type Db, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, COMMON_ID, DICT_REDIAG_MAX, dictRediagOutbox, SSE_DICT_ID, type CheckClass, type CheckDictEntry, type CheckGroup, type CheckItem, type CheckOpenItem, type CheckType,
  type CommonKind, type DictCodeValueIn,
} from '@neodb/domain';
import { checkCtxNarrower, checkItem, chosungOf, codeValuesFrom, openForKind, reserveNorm, splitWords, type CheckCtxInput } from '@neodb/rules';
import { OUTBOX_WAKE_CHANNEL } from '../intake/wake.js';
import { loadCheckPolicy } from '../judge/policy.js';
import { signalChanged } from '../notify/signal.js';
import { loadEditionBasis } from './common-read.js';
import { defineJob, sendJob, type JobDefinition, type JobSender } from './registry.js';

export const COMMON_APPLY_JOB = 'intake.common_apply';
export const COMMON_WATCH_JOB = 'intake.common_watch';
/** 반영 구역 권고 잠금(apps/api approvals/lock-buckets.ts APPLY_LOCK_CLASS · LOCK_BUCKETS와 같은 값) — 모든 버킷을 잡아 다른 사전 반영과 차례를 선다 */
const APPLY_LOCK_CLASS = 7113, LOCK_BUCKETS = 512;
const CHUNK = 2000;

export interface CommonApplyDeps {
  db: Db;
  /** 진행률 쓰기(반영 트랜잭션과 다른 연결) */
  progressDb?: Db;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
  /** 시험 — 커밋 직전 */
  beforeCommit?: () => Promise<void> | void;
}
export type CommonApplyOutcome = 'skipped' | 'done' | 'failed';

type Json = Record<string, unknown>;
interface Item { key: string; seq: number; kind: CommonKind; op: 'add' | 'change' | 'retire'; item_id: string | null; item_ver: number | null; name: string; abbr: string; after: Json | null }
interface Doc { id: string; title: string; step: string; rev: string; req: string }
interface Batch { ver: string; round: number; file_sha256: string; apply_state: string; apply_run: number; no: string }
interface Approver { who: string; name: string; for_id: string | null }

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const TABLE: Readonly<Record<CommonKind, string>> = { word: 'words', domain: 'domains', term: 'terms', code: 'codes' };
const KINDS: readonly CommonKind[] = ['word', 'domain', 'code', 'term'];
const KIND_NAME: Readonly<Record<CommonKind, string>> = { word: '단어', domain: '도메인', term: '용어', code: '코드' };
const arr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
const table = (k: CommonKind) => sql.raw(`dict.${TABLE[k]}`);
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

/** 신청 값(after) → 사전 칸(DB 이름). 참조(도메인 · 분류 · 그룹 · 코드 · 단어)는 refs에서 */
const COLS: Readonly<Record<CommonKind, Readonly<Record<string, string>>>> = {
  word: { eng: 'eng', description: 'description', isFormat: 'is_format', synonyms: 'synonyms', forbidden: 'forbidden', enactRound: 'enact_round' },
  domain: { description: 'description', dataType: 'data_type', length: 'length', scale: 'scale', storeFmt: 'store_fmt', showFmt: 'show_fmt', unit: 'unit', allowed: 'allowed', enactRound: 'enact_round' },
  term: { description: 'description', allowed: 'allowed', storeFmt: 'store_fmt', showFmt: 'show_fmt', synonyms: 'synonyms', enactRound: 'enact_round' },
  code: { orgName: 'org_name', enactRound: 'enact_round', allowedRaw: 'allowed_raw' },
};
/** 새 행의 나머지 칸 — 표의 기본값과 같다 */
const DEFAULTS: Readonly<Record<CommonKind, Json>> = {
  word: { is_format: false, domain_class_id: null, entity_word: false, scope: 'common' },
  domain: { group_id: null, class_id: null, data_type: '', length: null, scale: null, unit: '', allowed: '', store_fmt: '', show_fmt: '', personal: false, encrypted: false, privacy_kind: 'none', scope: 'common' },
  term: { domain_id: null, word_ids: [], allowed: '', store_fmt: '', show_fmt: '', code_id: null, scope: 'common' },
  code: { scope: 'common', structure: 'flat', code_type: '행정표준', org_name: '', domain_id: null, partial: false, allowed_raw: '' },
};
const BASE_DEFAULTS: Json = { src: 'common', status: 'active', ver: 1, eng: '', description: '', synonyms: [], forbidden: [], enact_round: '' };
const GENERATED = new Set(['search_extra']);

/** 반영 전후 값(doc_items before · after — api apply.sql snap과 같은 모양: camelCase · 검색용 칸과 만든 때를 뺀다) */
const SNAP_DROP = new Set(['chosung', 'search_extra', 'created_at']);
const camel = (s: string) => s.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());
const snap = (row: Json): Json => Object.fromEntries(Object.entries(row).filter(([k]) => !SNAP_DROP.has(k)).map(([k, v]) => [camel(k), v]));

/** 용어 구성 단어 — 약어를 _로 나눈 조각마다 그 약어의 단어를 골라 이름을 이었을 때 용어명과 같은 첫 순서(시드 composeWords와 같다) */
export function composeWordIds(name: string, abbr: string, byAbbr: ReadonlyMap<string, ReadonlyArray<{ id: string; name: string }>>): string[] {
  const parts = abbr.split('_');
  const walk = (i: number, rest: string): string[] | null => {
    if (i === parts.length) return rest === '' ? [] : null;
    for (const w of byAbbr.get(parts[i]!) ?? []) {
      if (!w.name || !rest.startsWith(w.name)) continue;
      const tail = walk(i + 1, rest.slice(w.name.length));
      if (tail) return [w.id, ...tail];
    }
    return null;
  };
  return walk(0, name) ?? [];
}

/** 재검사에서 막힘 — 문구가 이력 · apply_error에 남는다 */
class RecheckFail extends Error {
  constructor(problems: ReadonlyArray<{ key: string; msg: string }>, items: readonly Item[]) {
    const name = new Map(items.map((x) => [x.key, x.name]));
    super(`재검사 실패 ${problems.length}건 — ${problems.slice(0, 20).map((p) => `${p.key}${name.has(p.key) ? `(${name.get(p.key)!})` : ''}: ${p.msg}`).join(' · ')}`.slice(0, 900));
  }
}
class NotMine extends Error {}

/** 실행을 시작한다(다른 연결에 보이게 따로 커밋) — 이 회차가 아니거나 이미 끝났으면 false */
const begin = async (db: Db, id: string, run: number): Promise<boolean> =>
  rowsOf(await db.execute(sql`update intake.common_batches set apply_state = 'running', updated_at = now() where id = ${id} and apply_run = ${run} and apply_state in ('queued', 'running') returning id`)).length > 0;

const lastApprover = async (tx: DbTx, docId: string): Promise<Approver> => {
  const [a] = rowsOf<Approver>(await tx.execute(sql`select h.who, u.name, h.for_id from appr.doc_history h join iam.users u on u.id = h.who where h.doc_id = ${docId} and h.act = 'approve' order by h.id desc limit 1`));
  if (!a) throw new Error('최종 승인 이력이 없습니다');
  return a;
};

async function markFailed(db: Db, id: string, run: number, msg: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [b] = rowsOf<{ id: string }>(await tx.execute(sql`update intake.common_batches set apply_state = 'failed', apply_error = ${msg}, apply_done = 0, updated_at = now()
      where id = ${id} and apply_run = ${run} and apply_state in ('queued', 'running') returning id`));
    if (!b) return false;
    const [d] = rowsOf<Doc>(await tx.execute(sql`select id, title, step, rev, req from appr.documents where common_batch_id = ${id} and step = any(${arr(APPR_REVIEW_STEPS)})`));
    if (d) {
      const who = await lastApprover(tx, d.id);
      await tx.execute(sql`insert into appr.doc_history (doc_id, step, act, who, for_id, why) values (${d.id}, ${d.step}, 'recheck_fail', ${who.who}, ${who.for_id}, ${msg})`);
      await insertAudit(tx, { actor: { id: who.who, name: who.name }, for: who.for_id, kind: 'work', act: '재검사 실패', target: `${d.title}(${d.id})`, why: msg });
    }
    return true;
  });
}

export async function runCommonApply(deps: CommonApplyDeps, id: string, o: { run: number; signal?: AbortSignal; lastTry?: boolean }): Promise<CommonApplyOutcome> {
  const { db } = deps;
  if (!(await begin(db, id, o.run))) return 'skipped';
  const t0 = Date.now();
  let done = 0;
  const progress = async (n: number) => {
    done += n;
    if (deps.progressDb) await deps.progressDb.execute(sql`update intake.common_batches set apply_done = ${done} where id = ${id} and apply_run = ${o.run} and apply_state = 'running'`);
  };
  // F-1249 — 구간별 시간(ms): 잠금 · 재검사 · 종류별 쓰기 · 결재 마감. 반영 로그에 남긴다
  const phases: Record<string, number> = {};
  let tp = Date.now();
  const mark = (name: string) => { const now = Date.now(); phases[name] = (phases[name] ?? 0) + now - tp; tp = now; };
  try {
    const n = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`common.apply:${id}`}, 0))`);
      const [b] = rowsOf<Batch>(await tx.execute(sql`select ver, round, file_sha256, apply_state, apply_run, no from intake.common_batches where id = ${id}`));
      if (!b || Number(b.apply_run) !== o.run || !['queued', 'running'].includes(b.apply_state)) throw new NotMine();
      tp = Date.now();
      const total = await applyAll(tx, id, b, o.signal, progress, mark);
      // 사전 바뀜 신호(F-1159 · TP6G7A1-01) — api 사전 반영과 같다: 커밋될 때만 나가고 되돌리면 함께 사라진다. 내용 없이 종류만(id 고정 *)
      await signalChanged(tx, 'dict', SSE_DICT_ID);
      await deps.beforeCommit?.();
      const ended = await tx.execute(sql`update intake.common_batches set apply_state = 'done', applied_at = now(), apply_done = ${total}, apply_error = null, updated_at = now()
        where id = ${id} and apply_run = ${o.run} and apply_state in ('queued', 'running') returning id`);
      if (!ended.rows.length) throw new NotMine();
      return total;
    });
    mark('commit');
    deps.log?.info('공통표준 새 판 반영', { batchId: id, run: o.run, items: n, ms: Date.now() - t0, phases });
    return 'done';
  } catch (e) {
    if (e instanceof NotMine) return 'skipped';
    if (!(e instanceof RecheckFail) && !o.lastTry) throw e;
    const msg = e instanceof RecheckFail ? e.message : '반영하는 중 오류가 났습니다 — 다시 승인하거나 반려하세요';
    deps.log?.warn('공통표준 새 판 반영 실패', { batchId: id, run: o.run, err: e instanceof Error ? e.message : String(e) });
    return (await markFailed(db, id, o.run, msg)) ? 'failed' : 'skipped';
  }
}

/* ---------- 반영 트랜잭션 ---------- */

async function applyAll(tx: DbTx, batchId: string, b: Batch, signal: AbortSignal | undefined, progress: (n: number) => Promise<void>, mark: (phase: string) => void = () => {}): Promise<number> {
  const [doc] = rowsOf<Doc>(await tx.execute(sql`select id, title, step, rev, req from appr.documents where common_batch_id = ${batchId} and step = any(${arr(APPR_REVIEW_STEPS)})`));
  if (!doc) throw new NotMine();
  const items = rowsOf<Item>(await tx.execute(sql`select key, seq, kind, op, item_id, item_ver, name, abbr, after from appr.doc_items where doc_id = ${doc.id} and status = 'pending' order by seq`));
  const of = (k: CommonKind) => items.filter((x) => x.kind === k);

  // ① 잠금 — 반영 구역 전부(버킷 오름차순) → 사전 행(종류 · id 순): 고칠 행 FOR UPDATE, 참조할 도메인 FOR KEY SHARE
  await tx.execute(sql`select count(pg_advisory_xact_lock(${APPLY_LOCK_CLASS}::int, s.b)) from (select generate_series(0, ${LOCK_BUCKETS - 1}::int) as b order by 1) s`);
  const current = new Map<string, Json>();
  for (const k of KINDS) {
    const ids = of(k).flatMap((x) => (x.item_id ? [x.item_id] : []));
    if (!ids.length) continue;
    for (const r of rowsOf<{ j: Json }>(await tx.execute(sql`select to_jsonb(t) as j from ${table(k)} t where t.id = any(${arr(ids)}) order by t.id for update`))) current.set(`${k}:${str(r.j.id)}`, r.j);
  }
  const domNames = [...new Set(items.flatMap((x) => (typeof x.after?.dom === 'string' && x.after.dom ? [x.after.dom] : [])))];
  if (domNames.length) await tx.execute(sql`select id from dict.domains where name = any(${arr(domNames)}) order by id for key share`);
  signal?.throwIfAborted();
  mark('lock');

  // ② 재검사
  const basis = await loadEditionBasis(tx);
  const problems: Array<{ key: string; msg: string }> = [];
  if ((basis.ver !== null && b.ver <= basis.ver) || Number(b.round) <= basis.round) problems.push({ key: b.no, msg: `지금 판(${basis.round}차 ${basis.ver ?? ''})보다 앞서거나 같은 판` });
  for (const it of items) {
    if (it.op === 'add') continue;
    const cur = current.get(`${it.kind}:${it.item_id}`);
    if (!cur || cur.src !== 'common') problems.push({ key: it.key, msg: `공통 ${KIND_NAME[it.kind]} ${it.item_id}이 사전에 없음` });
    else if (Number(cur.ver) !== it.item_ver) problems.push({ key: it.key, msg: `다른 변경이 먼저 반영됨 — 신청 때 V${it.item_ver} · 지금 V${Number(cur.ver)}` });
    else if (it.op === 'retire' && cur.status === 'retired') problems.push({ key: it.key, msg: '이미 사용 중지된 항목' });
  }
  problems.push(...(await checkItems(tx, doc.id, items, current)));
  if (problems.length) throw new RecheckFail(problems, items);
  signal?.throwIfAborted();
  mark('recheck');

  // ③ 새 판(항목의 edition_ver가 가리킨다 — 수는 ④에서) → 사전: 단어 → 도메인 → 코드 → 용어
  await tx.execute(sql`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash, doc_id)
    values (${b.ver}, ${Number(b.round)}::int, ${`${b.ver.replace('.', '-')}-01`}::date, 0, 0, 0, 0, 0, ${b.file_sha256}, ${doc.id})`);
  const applied: Applied[] = [];
  for (const k of KINDS) {
    const xs = of(k);
    if (!xs.length) continue;
    applied.push(...(await writeKind(tx, k, xs, current, b.ver)));
    await progress(xs.length);
    signal?.throwIfAborted();
    mark(`write.${k}`);
  }

  // ④ 판의 수 · 판 보관
  await tx.execute(sql`update dict.common_editions set words = (select count(*) from dict.words where src = 'common'), terms = (select count(*) from dict.terms where src = 'common'),
    entity_terms = (select count(*) from dict.entity_terms where src = 'common'), domains = (select count(*) from dict.domains where src = 'common'), codes = (select count(*) from dict.codes where src = 'common') where ver = ${b.ver}`);
  await tx.execute(sql`select dict.archive_edition(${b.ver})`);
  mark('edition');

  // ⑤ 결재 — 항목 · 예약 · 문서 · 감사 · outbox
  for (let i = 0; i < applied.length; i += CHUNK) {
    await tx.execute(sql`update appr.doc_items i set status = 'applied', before = v.before,
        after = v.after || case when i.after ? 'warnAtSubmit' then jsonb_build_object('warnAtSubmit', i.after -> 'warnAtSubmit') else '{}'::jsonb end, item_ver = case when i.op = 'add' then null else v.ver end
      from jsonb_to_recordset(${JSON.stringify(applied.slice(i, i + CHUNK))}::jsonb) as v(key text, before jsonb, after jsonb, ver int) where i.doc_id = ${doc.id} and i.key = v.key`);
  }
  await tx.execute(sql`delete from dict.item_reservations where doc_id = ${doc.id}`);
  const upd = await tx.execute(sql`update appr.documents set step = 'done', done_at = now(), updated_at = now() where id = ${doc.id} and step = ${doc.step} and rev = ${Number(doc.rev)} returning id`);
  if (!upd.rows.length) throw new NotMine();
  const who = await lastApprover(tx, doc.id);
  const count = (op: string) => items.filter((x) => x.op === op).length;
  await insertAudit(tx, {
    actor: { id: who.who, name: who.name }, for: who.for_id, kind: 'work', act: '사전 반영', target: `${doc.title}(${doc.id})`, why: '',
    after: { applied: applied.length, add: count('add'), change: count('change'), retire: count('retire'), edition: b.ver, round: Number(b.round) },
  });
  const refs = applied.map((x) => ({ kind: x.kind, id: x.id }));
  const key = `dict.applied:${doc.id}`;
  await writeOutbox(tx, dictRediagOutbox(key, refs.slice(0, DICT_REDIAG_MAX), { docId: doc.id, rev: Number(doc.rev), by: who.who, edition: b.ver }));
  for (let i = DICT_REDIAG_MAX, c = 2; i < refs.length; i += DICT_REDIAG_MAX, c++) await writeOutbox(tx, dictRediagOutbox(`${key}:${c}`, refs.slice(i, i + DICT_REDIAG_MAX)));
  await writeOutbox(tx, { bizKey: `appr:${doc.id}:${Number(doc.rev)}:notify`, topic: 'appr.notify', payload: { docId: doc.id, act: 'approve', from: doc.step, to: 'done', rev: Number(doc.rev), req: doc.req } });
  await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, '')`);
  mark('approval');
  return applied.length;
}

interface Applied { key: string; kind: CommonKind; id: string; ver: number; before: Json | null; after: Json }

/* ---------- 재검사 ---------- */

/** 신규 · 변경의 최종값 = 신청 검사(rules checkItem, ctx.common)와 같은 판정. 사전은 이 묶음의 변경 · 폐기를 얹은 모습으로 보고, 변경은 원본에도 있던 막음을 뺀다.
 *  이름으로 가리키는 참조(분류 · 그룹 · 도메인 · 코드)와 용어의 구성 단어는 쓸 때 본다(writeKind — 반영 뒤의 사용 중인 것) */
async function checkItems(tx: DbTx, docId: string, items: readonly Item[], current: ReadonlyMap<string, Json>): Promise<Array<{ key: string; msg: string }>> {
  const live = items.filter((x) => x.op !== 'retire');
  if (!live.length) return [];
  const names = [...new Set(live.map((x) => x.name))];
  const words = rowsOf<Json & { id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null }>(await tx.execute(sql`
    select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id order by w.id`));
  const domains = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; data_type: string; length: number | null; allowed: string; moved: boolean }>(await tx.execute(sql`
    select id, name, abbr, ver, status, data_type, length, allowed, updated_at > (select created_at from appr.documents where id = ${docId}) as moved from dict.domains order by id`));
  const same = rowsOf<{ id: string; kind: 'term' | 'entity-term' | 'code'; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(await tx.execute(sql`
    select id, 'term' as kind, name, abbr, ver, status from dict.terms where name = any(${arr(names)})
    union all select id, 'entity-term', name, abbr, ver, status from dict.entity_terms where name = any(${arr(names)})
    union all select id, 'code', name, abbr, ver, status from dict.codes where name = any(${arr(names)})`));
  const classes = rowsOf<CheckClass & { id: string }>(await tx.execute(sql`select c.id, c.name, coalesce(c.format_word, '') as fw, c.group_id as "group", c.status = 'active' as active from dict.domain_classes c order by c.name, c.id`));
  const groups = rowsOf<CheckGroup>(await tx.execute(sql`select id, name, status = 'active' as active from dict.domain_groups order by id`));
  const types = rowsOf<CheckType>(await tx.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`));
  const open = rowsOf<{ kind: CheckItem['kind']; name: string; abbr: string }>(await tx.execute(sql`select i.kind, i.name, i.abbr from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where d.type = 'dict' and d.id <> ${docId} and d.step = any(${arr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and (i.name = any(${arr(names)}) or i.kind = 'word')`))
    .map((x): CheckOpenItem => ({ doc: null, item: { kind: x.kind, op: 'add', name: x.name, abbr: x.abbr } }));
  /* 반영 뒤의 단어 · 도메인 · 용어 · 코드 */
  const opOf = new Map<string, Item>(items.flatMap((x) => (x.item_id ? [[`${x.kind}:${x.item_id}`, x] as const] : [])));
  const next = <T extends { id: string; abbr: string; status: 'active' | 'retired' }>(kind: string, x: T): T => {
    const it = opOf.get(`${kind}:${x.id}`);
    if (!it) return x;
    if (it.op === 'retire') return { ...x, status: 'retired' };
    const a = it.after ?? {};
    return {
      ...x, ...(typeof a.abbr === 'string' ? { abbr: a.abbr } : {}), ...(a.status === 'active' ? { status: 'active' } : {}),
      ...(kind === 'word' ? { ...(a.synonyms ? { syn: strs(a.synonyms) } : {}), ...(a.forbidden ? { forbid: strs(a.forbidden) } : {}), ...('isFormat' in a ? { is_format: a.isFormat === true } : {}), ...('domainClass' in a ? { cls: str(a.domainClass) || null } : {}) } : {}),
    };
  };
  const dictOf = (ws: typeof words, ds: typeof domains, ss: typeof same): CheckDictEntry[] => [
    ...ws.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: w.ver, status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    ...ds.map((d) => ({ id: d.id, kind: 'domain' as const, name: d.name, abbr: d.abbr, ver: d.ver, status: d.status })), ...ss,
  ];
  const before = dictOf(words, domains, same);
  const words2 = words.map((w) => next('word', w));
  const dict = dictOf(words2, domains.map((d) => next('domain', d)), same.map((x) => next(x.kind, x)));
  const adds = live.filter((x) => x.op === 'add');
  const checks = adds.map(toCheck);
  const narrow = checkCtxNarrower({ dict, open, batch: checks });
  const base: Omit<CheckCtxInput, 'dict' | 'open' | 'batch'> = { policy: await loadCheckPolicy(tx), classes, groups, types, common: true };
  const out: Array<{ key: string; msg: string }> = [];
  adds.forEach((it, i) => {
    const c = checks[i]!;
    const nc = narrow(c);
    const bad = checkItem(c, { ...base, dict: nc.dict, open: openForKind(nc.open, c.kind), batch: nc.batch }).filter((p) => p.lvl === 'block');
    if (bad.length) out.push({ key: it.key, msg: bad.map((p) => p.msg).join(', ') });
  });
  // 변경 — 최종값(지금 행 + 신청 값)
  const className = new Map(classes.map((c) => [c.id, c.name])), groupName = new Map(groups.map((g) => [g.id, g.name])), domName = new Map(domains.map((d) => [d.id, d.name]));
  const sideOf = (kind: CommonKind, row: Json): Json => ({
    ...Object.fromEntries(Object.entries(COLS[kind]).map(([k, col]) => [k, row[col]])),
    ...(kind === 'word' ? { domainClass: className.get(str(row.domain_class_id)) ?? '' } : {}),
    ...(kind === 'domain' ? { domainClass: className.get(str(row.class_id)) ?? '', group: groupName.get(str(row.group_id)) ?? '' } : {}),
    ...(kind === 'term' || kind === 'code' ? { dom: domName.get(str(row.domain_id)) ?? '' } : {}),
  });
  // 변경 코드 — 지금 코드값과 도메인 규격(타입 · 길이 · 허용값): 전 = 지금 사전, 후 = 이 묶음의 변경 · 신규를 얹은 것
  const codeIds = live.flatMap((x) => (x.kind === 'code' && x.op === 'change' ? [x.item_id!] : []));
  const valuesNow = new Map<string, Array<{ value: string; meaning: string }>>();
  if (codeIds.length) {
    for (const v of rowsOf<{ code_id: string; value: string; meaning: string }>(await tx.execute(sql`select code_id, value, meaning from dict.code_values where status = 'active' and code_id = any(${arr(codeIds)}) order by code_id, sort, value`))) {
      valuesNow.set(v.code_id, [...(valuesNow.get(v.code_id) ?? []), { value: v.value, meaning: v.meaning }]);
    }
  }
  type Spec = Pick<CheckDictEntry, 'dataType' | 'length' | 'allowed'>;
  const specOf = (d: (typeof domains)[number]): Spec => ({ dataType: d.data_type, length: d.length, allowed: d.allowed });
  const specAfter = (a: Json): Spec => ({ ...('dataType' in a ? { dataType: str(a.dataType) } : {}), ...('length' in a ? { length: intOrNull(a.length) } : {}), ...('allowed' in a ? { allowed: str(a.allowed) } : {}) });
  const specNow = new Map(domains.map((d) => [d.id, specOf(d)]));
  const specNext = new Map(domains.map((d) => [d.id, { ...specOf(d), ...specAfter(opOf.get(`domain:${d.id}`)?.after ?? {}) }]));
  const newDomains: CheckDictEntry[] = adds.filter((x) => x.kind === 'domain').map((x) => ({ id: x.key, kind: 'domain', name: x.name, abbr: x.abbr, ver: 1, status: 'active', ...specAfter(x.after ?? {}) }));
  const withSpec = (xs: readonly CheckDictEntry[], spec: ReadonlyMap<string, Spec>): CheckDictEntry[] => xs.map((x) => (x.kind === 'domain' ? { ...x, ...spec.get(x.id) } : x));
  // 신청 뒤에 바뀐 도메인 — 규격 위반이 지금 사전에서도 나오므로 ‘원본에도 있던 막음’으로 빼지 않는다
  const moved = new Set(domains.filter((d) => d.moved && d.status === 'active').map((d) => d.name));
  const narrowBefore = checkCtxNarrower({ dict: before, open, batch: [] as CheckItem[] });
  for (const it of live) {
    const cur = it.op === 'change' ? current.get(`${it.kind}:${it.item_id}`) : undefined;
    if (!cur) continue;
    const isCode = it.kind === 'code';
    const side: Json = { ...sideOf(it.kind, cur), ...(isCode ? { values: valuesNow.get(it.item_id!) ?? [] } : {}) };
    const asCheck = (abbr: string, after: Json): CheckItem => ({ ...toCheck({ ...it, name: str(cur.name), abbr, after }), op: 'change' });
    const orig = asCheck(str(cur.abbr), side), fin = asCheck(typeof it.after?.abbr === 'string' ? it.after.abbr : str(cur.abbr), { ...side, ...it.after });
    const blocks = (c: CheckItem, n: ReturnType<typeof narrow>) => checkItem(c, { ...base, dict: n.dict, open: openForKind(n.open, c.kind), batch: n.batch, self: it.item_id! }).filter((p) => p.lvl === 'block');
    const n0 = narrowBefore(orig), n1 = narrow(fin);
    const had = new Set(blocks(orig, isCode ? { ...n0, dict: withSpec(n0.dict, specNow) } : n0).map((p) => `${p.f}:${p.msg}`));
    const kept = isCode && fin.dom && moved.has(fin.dom) && fin.vals?.length;
    const bad = blocks(fin, isCode ? { ...n1, dict: [...withSpec(n1.dict, specNext), ...newDomains.filter((d) => d.name === fin.dom)] } : n1).filter((p) => (kept && p.f === 'vals') || !had.has(`${p.f}:${p.msg}`));
    if (bad.length) out.push({ key: it.key, msg: bad.map((p) => p.msg).join(', ') });
  }
  // 약어는 대소문자 · 구분자를 맞춘 꼴로도 본다
  const abbrOf = new Map<string, Array<{ id: string; name: string }>>();
  for (const w of words2) if (w.status === 'active') abbrOf.set(reserveNorm(w.abbr), [...(abbrOf.get(reserveNorm(w.abbr)) ?? []), w]);
  for (const it of live) {
    if (it.op !== 'change') continue;
    if (it.kind === 'word' && typeof it.after?.abbr === 'string' && it.after.abbr !== current.get(`word:${it.item_id}`)?.abbr) {
      const hit = (abbrOf.get(reserveNorm(it.after.abbr)) ?? []).find((w) => w.id !== it.item_id && w.name !== it.name);
      if (hit) out.push({ key: it.key, msg: `약어 ${it.after.abbr}을(를) '${hit.name}'이(가) 씀` });
    }
  }
  return out;
}

const toCheck = (it: Item): CheckItem => {
  const a = it.after ?? {};
  return {
    key: it.key, kind: it.kind, op: 'add', name: it.name, abbr: it.abbr,
    ...(typeof a.dom === 'string' && a.dom ? { dom: a.dom } : {}), eng: str(a.eng), desc: str(a.description),
    ...(it.kind === 'word' ? { syn: strs(a.synonyms), forbid: strs(a.forbidden), isFormat: a.isFormat === true } : {}),
    ...(it.kind === 'domain' ? { ...(a.domainClass ? { cls: str(a.domainClass) } : {}), ...(a.group ? { dg: str(a.group) } : {}) } : {}),
    ...(Array.isArray(a.parts) ? { parts: strs(a.parts) } : {}),
    ...(it.kind === 'code' ? { vals: valuesOf(a.values).map((v) => ({ v: v.value, nm: v.meaning, parent: v.parentValue })) } : {}),
  };
};
const valuesOf = (v: unknown): DictCodeValueIn[] => {
  const r = codeValuesFrom(v ?? []);
  return r.ok ? r.values : [];
};

/* ---------- 쓰기 ---------- */

/** 이름 → id(살아 있는 것, 공통 먼저 · 작은 id) */
const nameIds = async (tx: DbTx, from: SQL): Promise<Map<string, string>> => {
  const out = new Map<string, string>();
  for (const r of rowsOf<{ name: string; id: string }>(await tx.execute(sql`select name, id from ${from} where status = 'active' order by src <> 'common', id`))) if (!out.has(r.name)) out.set(r.name, r.id);
  return out;
};

/** 새 공통 번호 — 사전 + 영구 삭제 로그의 가장 큰 번호 + 1 */
async function allocIds(tx: DbTx, kind: CommonKind, n: number): Promise<string[]> {
  if (!n) return [];
  const { prefix, width } = COMMON_ID[kind];
  const [r] = rowsOf<{ n: number }>(await tx.execute(sql`select coalesce(max(substring(id from ${prefix.length + 1}::int)::int), 0)::int as n
    from (select id from ${table(kind)} union all select item_id from dict.purge_log where kind = ${kind}) x where id ~ ${`^${prefix}[0-9]+$`}`));
  return Array.from({ length: n }, (_, i) => `${prefix}${String(Number(r!.n) + 1 + i).padStart(width, '0')}`);
}

async function putRows(tx: DbTx, kind: CommonKind, rows: readonly Json[], mode: 'insert' | 'update'): Promise<void> {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]!).filter((c) => !GENERATED.has(c) && (mode === 'insert' || c !== 'id'));
  const list = sql.raw(cols.join(', '));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    const src = sql`jsonb_populate_recordset(null::${table(kind)}, ${JSON.stringify(part)}::jsonb)`;
    if (mode === 'insert') await tx.execute(sql`insert into ${table(kind)} (${list}) select ${list} from ${src}`);
    else {
      const r = await tx.execute(sql`update ${table(kind)} t set ${sql.raw(cols.map((c) => `${c} = v.${c}`).join(', '))} from ${src} v where t.id = v.id and t.src = 'common' and t.ver = v.ver - 1`);
      if (Number(r.rowCount ?? 0) !== part.length) throw new Error(`${KIND_NAME[kind]} ${part.length}건 중 ${r.rowCount}건만 고쳐졌습니다`);
    }
  }
}

async function writeKind(tx: DbTx, kind: CommonKind, items: readonly Item[], current: ReadonlyMap<string, Json>, ver: string): Promise<Applied[]> {
  const domainIds = kind === 'term' || kind === 'code' ? await nameIds(tx, sql`dict.domains`) : null;
  const codeIds = kind === 'term' ? await nameIds(tx, sql`dict.codes`) : null;
  const wordIds = kind === 'term' ? await nameIds(tx, sql`dict.words`) : null;
  const classIds = kind === 'word' || kind === 'domain' ? await nameIds(tx, sql`dict.domain_classes`) : null;
  const groupIds = kind === 'domain' ? await nameIds(tx, sql`dict.domain_groups`) : null;
  const byAbbr = new Map<string, Array<{ id: string; name: string }>>();
  if (kind === 'term') {
    for (const w of rowsOf<{ id: string; name: string; abbr: string }>(await tx.execute(sql`select id, name, abbr from dict.words where src = 'common' and status = 'active' order by id`))) {
      const l = byAbbr.get(w.abbr);
      if (l) l.push(w);
      else byAbbr.set(w.abbr, [w]);
    }
  }
  const problems: Array<{ key: string; msg: string }> = [];
  /** 이름 → id. 비어 있으면 없음(null), 이름이 있는데 사용 중인 것이 없으면 반영하지 않는다(빈 참조로 바꾸지 않는다) */
  const refId = (it: Item, what: string, v: unknown, map: ReadonlyMap<string, string>): string | null => {
    const name = str(v), id = name ? map.get(name) ?? null : null;
    if (name && !id) problems.push({ key: it.key, msg: `${what} '${name}'이(가) 사전에 없거나 사용 중지됨` });
    return id;
  };
  /** 용어의 구성 단어 — 약어 조각으로 찾고, 안 맞으면 이름을 사용 중인 단어로 나눈다. 그래도 없으면 반영하지 않는다 */
  const wordIdsOf = (it: Item, name: string, abbr: string): string[] => {
    const byParts = composeWordIds(name, abbr, byAbbr);
    if (byParts.length) return byParts;
    const split = splitWords(name, (w) => wordIds!.has(w));
    if (!split) problems.push({ key: it.key, msg: `구성 단어가 사전에 없거나 사용 중지됨 — '${name}'을(를) 사용 중인 단어로 나눌 수 없음` });
    return (split ?? []).map((w) => wordIds!.get(w)!);
  };
  /** 신청 값 → 칸(있는 칸만) */
  const setOf = (it: Item): Json => {
    const a = it.after ?? {}, out: Json = {};
    for (const [k, col] of Object.entries(COLS[kind])) {
      if (!(k in a)) continue;
      const v = a[k];
      out[col] = col === 'length' || col === 'scale' ? intOrNull(v) : col === 'is_format' ? v === true : col === 'synonyms' || col === 'forbidden' ? strs(v) : str(v);
    }
    if (classIds && 'domainClass' in a) out[kind === 'word' ? 'domain_class_id' : 'class_id'] = refId(it, '도메인분류', a.domainClass, classIds);
    if (groupIds && 'group' in a) out.group_id = refId(it, '도메인그룹', a.group, groupIds);
    if (codeIds && 'code' in a) out.code_id = refId(it, '행정표준코드', a.code, codeIds);
    if (domainIds && 'dom' in a) {
      if (kind === 'term' && !a.dom) problems.push({ key: it.key, msg: '도메인이 없음' });
      out.domain_id = refId(it, '도메인', a.dom, domainIds);
    }
    if (kind === 'code' && 'allowedRaw' in a) out.partial = /…|\.{3}/u.test(str(a.allowedRaw));
    if (typeof a.abbr === 'string') out.abbr = a.abbr;
    if (a.status === 'active') out.status = 'active';
    return out;
  };
  const now = new Date().toISOString();
  const adds = items.filter((x) => x.op === 'add');
  const ids = await allocIds(tx, kind, adds.length);
  const inserts: Json[] = adds.map((it, i) => {
    const row: Json = {
      id: ids[i]!, ...BASE_DEFAULTS, ...DEFAULTS[kind], edition_ver: ver, name: it.name, abbr: it.abbr, chosung: chosungOf(it.name), created_at: now, updated_at: now, ...setOf(it),
    };
    if (kind === 'term') {
      row.word_ids = wordIdsOf(it, it.name, it.abbr);
      if (!row.domain_id && !('dom' in (it.after ?? {}))) problems.push({ key: it.key, msg: '도메인이 없음' });
    }
    return row;
  });
  const updates: Json[] = [];
  for (const it of items) {
    if (it.op === 'add') continue;
    const cur = current.get(`${kind}:${it.item_id}`)!;
    const set: Json = it.op === 'retire' ? { status: 'retired' } : setOf(it);
    if (kind === 'term' && typeof set.abbr === 'string') set.word_ids = wordIdsOf(it, str(cur.name), set.abbr);
    updates.push({ ...cur, ...set, ver: Number(cur.ver) + 1, edition_ver: ver, updated_at: now });
  }
  if (problems.length) throw new RecheckFail(problems, items);
  await putRows(tx, kind, inserts, 'insert');
  await putRows(tx, kind, updates, 'update');

  const nextOf = new Map<string, Json>([...adds.map((it, i): [string, Json] => [it.key, inserts[i]!]), ...items.filter((x) => x.op !== 'add').map((it, i): [string, Json] => [it.key, updates[i]!])]);
  const withValues = kind === 'code' ? items.filter((x) => x.op !== 'retire' && Array.isArray(x.after?.values)) : [];
  const codeRows = async () => {
    const out = new Map<string, Json[]>();
    const list = withValues.map((x) => str(nextOf.get(x.key)!.id));
    if (list.length) for (const r of rowsOf<{ code_id: string; j: Json }>(await tx.execute(sql`select code_id, to_jsonb(v) as j from dict.code_values v where code_id = any(${arr(list)}) order by code_id, sort, value`))) out.set(r.code_id, [...(out.get(r.code_id) ?? []), snap(r.j)]);
    return out;
  };
  const before = await codeRows();
  if (withValues.length) await writeCodeValues(tx, withValues.map((x) => ({ id: str(nextOf.get(x.key)!.id), values: valuesOf(x.after!.values) })));
  const after = await codeRows();
  const vals = new Set(withValues.map((x) => x.key));
  return items.map((it): Applied => {
    const next = nextOf.get(it.key)!, rid = str(next.id), has = vals.has(it.key);
    const cur = it.op === 'add' ? null : current.get(`${kind}:${it.item_id}`)!;
    return {
      key: it.key, kind, id: rid, ver: Number(next.ver),
      before: cur ? { ...snap(cur), ...(has ? { values: before.get(rid) ?? [] } : {}) } : null,
      after: { ...snap(next), ...(has ? { values: after.get(rid) ?? [] } : {}) },
    };
  });
}

/** 코드값 — 신청 목록 그대로(사용 여부 · 상위 값 · 유효기간), 목록에 없는 값은 사용 중지. 유효기간 칸이 없으면 지금 값을 지킨다 */
export async function writeCodeValues(tx: DbTx, codes: ReadonlyArray<{ id: string; values: readonly DictCodeValueIn[] }>): Promise<void> {
  const rows = codes.flatMap((c) => c.values.map((v) => ({
    code_id: c.id, value: v.value, meaning: v.meaning, sort: v.sort, parent_value: v.parentValue, status: v.status,
    valid_from: v.validFrom ?? null, valid_to: v.validTo ?? null, has_from: v.validFrom !== undefined, has_to: v.validTo !== undefined,
  })));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const src = sql`jsonb_to_recordset(${JSON.stringify(rows.slice(i, i + CHUNK))}::jsonb) as v(code_id text, value text, meaning text, sort int, parent_value text, status text, valid_from date, valid_to date, has_from boolean, has_to boolean)`;
    await tx.execute(sql`update dict.code_values t set meaning = v.meaning, sort = v.sort, parent_value = v.parent_value, status = v.status,
        valid_from = case when v.has_from then v.valid_from else t.valid_from end, valid_to = case when v.has_to then v.valid_to else t.valid_to end
      from ${src} where t.code_id = v.code_id and t.value = v.value`);
    await tx.execute(sql`insert into dict.code_values (code_id, value, meaning, sort, parent_value, status, valid_from, valid_to)
      select v.code_id, v.value, v.meaning, v.sort, v.parent_value, v.status, v.valid_from, v.valid_to from ${src} on conflict (code_id, value) do nothing`);
  }
  // 목록에 없는 값 — 코드 묶음마다 한 문장(F-1220). 값이 하나도 없는 코드는 그 코드값 전부
  for (let i = 0; i < codes.length; i += CHUNK) {
    const kept = codes.slice(i, i + CHUNK).map((c) => ({ id: c.id, vals: c.values.map((v) => v.value) }));
    await tx.execute(sql`update dict.code_values t set status = 'retired' from jsonb_to_recordset(${JSON.stringify(kept)}::jsonb) as k(id text, vals text[])
      where t.code_id = k.id and t.status = 'active' and t.value <> all(k.vals)`);
  }
}

/* ---------- 작업 ---------- */

export interface CommonApplyData { batchId: string; run: number }
export function createCommonApplyJob(getDeps: () => CommonApplyDeps): JobDefinition<CommonApplyData> {
  return defineJob<CommonApplyData>({
    name: COMMON_APPLY_JOB,
    timeoutSec: 1800,
    retry: { limit: 2, delaySec: 10, backoff: false },
    dedupeKey: (d) => `${d.batchId}:${d.run}`,
    handler: async (d, ctx) => { await runCommonApply(getDeps(), d.batchId, { run: d.run, signal: ctx.signal, lastTry: ctx.retryCount >= 2 }); },
  });
}

/** 멈춘 반영 되살리기 — worker가 죽어 작업이 사라졌으면 다시 넣는다(같은 회차가 살아 있으면 업무 키가 억제한다). 문서가 409 applying에 갇히지 않게 */
export function createCommonWatchJob(getDb: () => Db, getSender: () => JobSender, apply: JobDefinition<CommonApplyData>): JobDefinition<object> {
  return defineJob<object>({
    name: COMMON_WATCH_JOB, timeoutSec: 60, retry: { limit: 0, delaySec: 0, backoff: false }, cron: '*/5 * * * *',
    handler: async () => {
      for (const b of rowsOf<{ id: string; apply_run: number }>(await getDb().execute(sql`select id, apply_run from intake.common_batches where apply_state in ('queued', 'running') and updated_at < now() - interval '5 minutes'`))) {
        await sendJob(getSender(), apply, { batchId: b.id, run: Number(b.apply_run) });
      }
    },
  });
}
