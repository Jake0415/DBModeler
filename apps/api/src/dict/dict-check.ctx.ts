import { sql } from 'drizzle-orm';
import { inArray } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, defaultCheckPolicy, type Actor, type CheckClass, type CheckDictEntry, type CheckGroup, type CheckItem, type CheckKind, type CheckOpenItem,
  type CheckProblem, type CheckType, type DictItemOp,
} from '@neodb/domain';
import { canUserSeeDoc, checkItem, type CheckCtxInput, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { KIND_TABLE } from './dict.sql.js';

/**
 * 사전 신청 검사 ctx 조립 · 판정(T-P2-202b, D-036) — 미리 검사(dictionaryCheckItems) · 신청 재검사(approvalsCreate) · 반영 직전 재검사(203)가 같이 쓴다.
 * 판정 규칙은 @neodb/rules checkItem 하나(여기서 규칙을 다시 만들지 않는다). 여기는 DB에서 ctx를 채우는 일과 ctx 조립 기준만:
 *   dict = 단어 전부 · 도메인 전부 · 검사할 이름과 같은 이름의 용어 · 엔터티 용어 · 코드(rules CheckCtxInput.dict 주석 — 이 범위만 읽어도 결과가 같다)
 *   open = 결재 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 중 검사할 이름과 같은 것 — 검사하는 사람이 볼 수 있는 문서만 번호(doc), 못 보면 null(TP2201b-01).
 *          docId 문서는 뺀다 — 단 그 문서를 볼 수 있을 때만(볼 수 없는 문서면 무시 — 정보 노출 없음, 계약 DictCheckRequest.docId).
 *   F-362: 항목마다 open을 그 항목의 종류로 거른다 — 충돌 확인(rules: kind 같음)과 문서 선택(rules: 이름만)이 같은 항목을 보게.
 *   F-365: 변경 · 미사용 · 삭제 대상이 공통 표준(src common)이면 막음 — 목업 app.js 1318줄 문구 그대로.
 */
type Q = Db | DbTx;
const I = schema.docItems, D = schema.documents;
/** 글자 배열 매개변수 — drizzle은 JS 배열을 ($1, $2) 목록으로 펼치므로 array[...]::text[]로 만든다(approvals.sql textArr와 같음) */
const tarr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;

/** 목업 app.js 1318 · 1308줄 문구(F-365) */
export const COMMON_LOCKED_MSG = '공통 표준은 기관에서 바꿀 수 없음(공통표준 새 판은 공통표준 관리에서 신청)';
export const COMMON_CLASS_LOCKED_MSG = '공통 분류는 기관에서 바꿀 수 없음';


const opOf = (it: Pick<CheckItem, 'op' | 'id'>): DictItemOp => it.op ?? (it.id ? 'change' : 'add');
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
const s = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/**
 * 결재 문서 항목 · 신청 입력 → 검사 항목. after(신청 값)에서 CheckItem 칸을 읽는다(같은 이름 — eng · desc · syn · forbid · isFormat · cls · scope · dg · fw · group · vals · codeScope · sys,
 * 사전 표 칸 이름 description · synonyms · forbidden도 받는다).
 */
export function toCheckItem(r: { key: string; kind: CheckKind; op: DictItemOp; itemId?: string | null; name: string; abbr?: string; dom?: string; after?: Record<string, unknown> | null }): CheckItem {
  const a = r.after ?? {};
  const out: CheckItem = { key: r.key, kind: r.kind, op: r.op, name: r.name, abbr: r.abbr ?? '' };
  if (r.itemId) out.id = r.itemId;
  const dom = r.dom ?? s(a.dom);
  if (dom) out.dom = dom;
  const eng = s(a.eng); if (eng !== undefined) out.eng = eng;
  const desc = s(a.desc) ?? s(a.description); if (desc !== undefined) out.desc = desc;
  const syn = strs(a.syn) ?? strs(a.synonyms); if (syn) out.syn = syn;
  const forbid = strs(a.forbid) ?? strs(a.forbidden); if (forbid) out.forbid = forbid;
  if (typeof a.isFormat === 'boolean') out.isFormat = a.isFormat;
  for (const k of ['cls', 'scope', 'dg', 'fw', 'group', 'sys'] as const) { const v = s(a[k]); if (v !== undefined) out[k] = v; }
  if (a.codeScope === 'common' || a.codeScope === 'system') out.codeScope = a.codeScope;
  if (Array.isArray(a.vals)) out.vals = a.vals.filter((v): v is { v: string; nm: string } => !!v && typeof v === 'object' && typeof (v as { v: unknown }).v === 'string').map((v) => ({ v: v.v, nm: String(v.nm ?? '') }));
  return out;
}

export interface CheckEnv {
  /** 항목마다 걸러 쓸 공통 ctx(open은 전체 — runChecks가 종류로 거른다) */
  ctx: Omit<CheckCtxInput, 'batch' | 'self'>;
  /** 공통 표준 대상 — `${kind}:${id}` */
  common: Set<string>;
}

/** 검사 ctx를 DB에서 채운다 — 읽기만. me = 열람 판정에 쓸 실행자(지금 DB 기준), rctx = 판정 입력(loadRulesCtx) */
export async function loadCheckEnv(db: Q, me: Actor, rctx: RulesCtx, items: readonly CheckItem[], excludeDocId?: string): Promise<CheckEnv> {
  const names = [...new Set(items.map((it) => (it.name || '').trim()).filter(Boolean))];
  const rows = <T>(r: { rows: unknown[] }) => r.rows as T[];

  const words = rows<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id`));
  const domains = rows<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(
    await db.execute(sql`select id, name, abbr, ver, status from dict.domains`));
  const same = names.length
    ? rows<{ id: string; kind: 'term' | 'entity-term' | 'code'; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(
      await db.execute(sql`select id, 'term' as kind, name, abbr, ver, status from dict.terms where name = any(${tarr(names)})
        union all select id, 'entity-term', name, abbr, ver, status from dict.entity_terms where name = any(${tarr(names)})
        union all select id, 'code', name, abbr, ver, status from dict.codes where name = any(${tarr(names)})`))
    : [];
  const dict: CheckDictEntry[] = [
    ...words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: w.ver, status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    ...domains.map((d) => ({ id: d.id, kind: 'domain' as const, name: d.name, abbr: d.abbr, ver: d.ver, status: d.status })),
    ...same.map((x) => ({ id: x.id, kind: x.kind, name: x.name, abbr: x.abbr, ver: x.ver, status: x.status })),
  ];

  const classes = rows<{ name: string; fw: string; grp: string; active: boolean }>(
    await db.execute(sql`select c.name, coalesce((select w.name from dict.words w where w.domain_class_id = c.id and w.is_format and w.status = 'active' order by w.name, w.id limit 1), '') as fw,
      c.group_id as grp, c.status = 'active' as active from dict.domain_classes c order by c.name, c.id`)).map((c): CheckClass => ({ name: c.name, fw: c.fw, group: c.grp, active: c.active }));
  const groups = rows<{ id: string; name: string; active: boolean }>(
    await db.execute(sql`select id, name, status = 'active' as active from dict.domain_groups order by id`)).map((g): CheckGroup => ({ id: g.id, name: g.name, active: g.active }));
  const types = rows<{ ab: string; n: string; arg: CheckType['arg']; active: boolean; scope: string }>(
    await db.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`));
  const sysRows = rows<{ code: string; name: string }>(await db.execute(sql`select code, name from catalog.systems where deleted_at is null`));
  const sysName = Object.fromEntries(sysRows.map((r) => [r.code, r.name]));

  // 공통 표준 대상(F-365) — 변경 · 미사용 · 삭제 항목의 src
  const common = new Set<string>();
  const targets = items.filter((it) => opOf(it) !== 'add' && it.id);
  for (const k of [...new Set(targets.map((t) => t.kind))]) {
    const ids = targets.filter((t) => t.kind === k).map((t) => t.id!);
    const table = k === 'class' ? 'domain_classes' : KIND_TABLE[k].table;
    const hit = rows<{ id: string }>(await db.execute(sql`select id from ${sql.raw(`dict.${table}`)} where src = 'common' and id = any(${tarr(ids)})`));
    for (const h of hit) common.add(`${k}:${h.id}`);
  }

  // 결재 중 추가 항목 — 같은 이름(이름 충돌) + 신규 단어 전부(분해 — 승인 전 단어, TP2202b-01). 열람 판정
  let open: CheckOpenItem[] = [];
  const nameCond = names.length ? sql`(${I.name} = any(${tarr(names)}) or ${I.kind} = 'word')` : sql`${I.kind} = 'word'`;
  {
    const its = await db.select({ docId: I.docId, key: I.key, kind: I.kind, op: I.op, itemId: I.itemId, name: I.name, abbr: I.abbr, after: I.after })
      .from(I).innerJoin(D, sql`${D.id} = ${I.docId}`)
      .where(sql`${D.type} = 'dict' and ${D.step} = any(${tarr(APPR_REVIEW_STEPS)}) and ${I.status} <> 'rejected' and ${I.op} = 'add' and ${nameCond}`)
      .orderBy(D.createdAt, D.id, I.seq);
    if (its.length) {
      const ids = [...new Set(its.map((x) => x.docId))];
      const docs = (await db.select(DOC_COLS).from(D).where(inArray(D.id, ids))) as DocRow[];
      const hist = await loadHist(db, ids);
      const seen = new Map(docs.map((d) => [d.id, canUserSeeDoc(rctx, me, toApprovalDoc(d, hist.get(d.id) ?? []))]));
      open = its
        .filter((x) => !(excludeDocId && x.docId === excludeDocId && seen.get(x.docId)))
        .map((x) => ({ doc: seen.get(x.docId) ? x.docId : null, item: toCheckItem({ ...x, kind: x.kind as CheckKind, op: x.op as DictItemOp }) }));
    }
  }

  return { ctx: { dict, open, policy: defaultCheckPolicy(), classes, groups, types, sysName }, common };
}

/**
 * 항목마다 판정 — rules checkItem(나머지 항목 = batch, 변경 · 미사용 · 삭제는 자기 자신 제외 = self — rules checkItems와 같은 조립) +
 * F-362(이름 충돌은 그 항목 종류의 결재 중 항목으로) + TP2202b-01(용어 · 엔터티 용어 분해에는 결재 중 신규 단어도) + F-365(공통 표준 대상 막음, 맨 앞).
 */
/**
 * 항목 하나에 넘길 결재 중 항목 — 같은 종류(이름 충돌 · 문서 번호 선택, F-362)를 앞에, 용어 · 엔터티 용어면 그 뒤에 다른 종류의 신규 단어(분해 입력, TP2202b-01).
 * rules checkItem은 충돌을 '같은 이름 · 같은 종류'로 보고 문서 번호는 같은 이름의 첫 항목에서 고르므로, 같은 종류를 앞에 두면 단어가 섞여도 번호를 다른 종류 문서에서 고르지 않는다.
 * 단어가 아닌 다른 종류(도메인 · 코드 · 분류)는 분해를 하지 않으니 같은 종류만.
 */
export function openFor(open: readonly CheckOpenItem[], it: CheckItem): CheckOpenItem[] {
  const same = open.filter((o) => o.item.kind === it.kind);
  return it.kind === 'term' || it.kind === 'entity-term' ? [...same, ...open.filter((o) => o.item.kind === 'word')] : same;
}

export function runChecks(items: readonly CheckItem[], env: CheckEnv): Array<{ key: string; problems: CheckProblem[] }> {
  const open = env.ctx.open ?? [];
  return items.map((it) => {
    const op = opOf(it);
    const lock: CheckProblem[] = op !== 'add' && it.id && env.common.has(`${it.kind}:${it.id}`)
      ? [{ f: 'name', msg: it.kind === 'class' ? COMMON_CLASS_LOCKED_MSG : COMMON_LOCKED_MSG, lvl: 'block', rule: 'dict.commonLocked' }]
      : [];
    const problems = checkItem(it, { ...env.ctx, open: openFor(open, it), batch: items, self: op === 'add' ? undefined : it.id });
    return { key: it.key ?? '', problems: [...lock, ...problems] };
  });
}
