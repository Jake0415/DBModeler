// 사전 엑셀 일괄 판정 문맥(T-P3-102) — DB에서 rules DictBatchCtx를 채운다(읽기만).
// apps/api dict-check.ctx(loadCheckEnv · loadCheckBase · loadOpenItems)와 approvals.sql(loadRulesCtx · toApprovalDoc)과 같은 기준 —
// 앱끼리 가져올 수 없어 worker에 같은 조립을 둔다(공용 패키지로 옮기는 일은 followups). 판정 규칙은 rules 하나.
//   dict   = 단어 · 도메인 전부 + 묶음 종류의 항목 전부(용어 · 코드 — 짝짓기 · 같은 이름) → 사전 색인(DictIndex)으로 행마다 좁힌다
//   cur    = 짝지은 항목의 지금 값(종류별 비교 칸 — 도메인은 이름을 rules parseDomName으로 나눈 분류 · 타입 · 길이 · 소수점)
//   open   = 결재 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목(이 묶음 문서 제외) — openForKind(종류 → 신규 단어), docId 항상 · doc은 올린 사람이 볼 수 있을 때만
//   edits  = 같은 항목 ID의 수정 예약(dict.item_reservations res = edit, 이 묶음 문서 제외) — docId 항상 · doc은 볼 수 있을 때만(TP3101-01)
//   codes  = 코드 이름 → 코드 ID · 코드 도메인 길이 · 사용 중 코드값
//   baseline = 기준본 항목(기준본 버전 · 지금 버전 · 기준본 값 — 반영 이력 doc_items.before, 없으면 지금 값)
//   dictRev = model.judge_gens(dict) 세대, checkVer = 지금 검수 기준의 판(judge/policy.ts — 같은 스냅샷) — 103 신청 토큰과 같은 값(조정자 결정)
import { sql } from 'drizzle-orm';
import { latestApprovalPolicy, type Db, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, apprActLabel, isApprPartAct, type Actor, type ApprovalDoc, type CheckClass, type CheckDictEntry, type CheckGroup, type CheckOpenItem,
  type CheckType, type DictItemOp, type LineStep, type Role, type Step,
} from '@neodb/domain';
import { canUser, canUserSeeDoc, openForKind, orgPolicyOf, parseDomName, visibleSystems, type DictBatchCtx, type DictBatchKindR, type DictCodeMeta, type DictRowCurrent, type DictRowValuesR, type RulesCtx } from '@neodb/rules';
import { loadCheckPolicy } from '../judge/policy.js';
import { DictIndex } from './dict-batch-judge.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const tarr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface DictBatchJudgeEnv {
  ctx: DictBatchCtx;
  index: DictIndex;
  /** 항목 ID → 지금 값(짝지은 행의 cur) */
  cur: Map<string, DictRowCurrent>;
  dictRev: number;
  checkVer: number;
}

/* ---------- 열람 판정(approvals.sql loadRulesCtx · toApprovalDoc과 같은 조립) ---------- */

export async function loadRulesCtx(db: Q): Promise<{ ctx: RulesCtx; users: Map<string, Actor> }> {
  const users = rowsOf<{ id: string; name: string; status: Actor['status']; kind: Actor['kind']; until: string | null; view_scope: Actor['viewScope'] | null; pw_temp: boolean; roles: Role[]; systems: string[]; areas: string[] }>(
    await db.execute(sql`select u.id, u.name, u.status, u.kind, u.until::text as until, u.view_scope, u.pw_temp,
      coalesce((select array_agg(r.role) from iam.user_roles r where r.user_id = u.id), '{}') as roles,
      coalesce((select array_agg(y.system_code) from iam.user_systems y where y.user_id = u.id), '{}') as systems,
      coalesce((select array_agg(a.area_id::text order by a.area_id) from iam.user_areas a where a.user_id = u.id), '{}') as areas
      from iam.users u`),
  ).map((u): Actor => ({ id: u.id, name: u.name, roles: u.roles, systems: u.systems, areas: u.areas, status: u.status, kind: u.kind, until: u.until ?? undefined, viewScope: u.view_scope ?? undefined, pwTemp: u.pw_temp }));
  const policy = await latestApprovalPolicy(db);
  const systems = rowsOf<{ code: string; final_model: boolean }>(await db.execute(sql`select code, final_model from catalog.systems where deleted_at is null`));
  const areas = rowsOf<{ id: string; system_code: string }>(await db.execute(sql`select id::text as id, system_code from catalog.areas`));
  const areaSys = new Map(areas.map((a) => [a.id, a.system_code]));
  const ctx: RulesCtx = {
    today: new Date().toISOString().slice(0, 10),
    org: orgPolicyOf(policy ?? { ver: 0, finalDict: true, selfAppr: true }, systems.map((x) => ({ code: x.code, finalModel: x.final_model }))),
    users,
    systemOfArea: (a) => areaSys.get(a) ?? null,
  };
  return { ctx, users: new Map(users.map((u) => [u.id, u])) };
}

/** 문서 ID들 → 올린 사람이 볼 수 있는가(canUserSeeDoc — 판정용 이력은 결재 행위만) */
export async function seenDocs(db: Q, viewerId: string, ids: readonly string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (!ids.length) return out;
  const { ctx, users } = await loadRulesCtx(db);
  const me = users.get(viewerId);
  const docs = rowsOf<{ id: string; type: ApprovalDoc['type']; step: Step; req: string; cc: string[]; line: LineStep[]; area: string | null; system_code: string | null }>(
    await db.execute(sql`select id, type, step, req, cc, line, area::text as area, system_code from appr.documents where id = any(${tarr(ids)})`));
  const hist = rowsOf<{ doc_id: string; step: Step; act: string; who: string; for_id: string | null; self: boolean }>(
    await db.execute(sql`select doc_id, step, act, who, for_id, self from appr.doc_history where doc_id = any(${tarr(ids)}) order by at, id`));
  for (const d of docs) {
    const doc: ApprovalDoc = {
      id: d.id, type: d.type, step: d.step, req: d.req, cc: [...d.cc], line: [...d.line],
      ...(d.area ? { area: d.area } : {}), ...(d.system_code ? { sysAt: { code: d.system_code } } : {}),
      hist: hist.filter((h) => h.doc_id === d.id && isApprPartAct(h.act)).map((h) => ({
        step: h.step, act: apprActLabel(h.step, h.act as never), whoId: h.who, ...(h.for_id ? { forId: h.for_id } : {}), ...(h.self ? { self: true } : {}),
      })),
    };
    out.set(d.id, canUserSeeDoc(ctx, me, doc));
  }
  return out;
}

/* ---------- 사전 ---------- */

/** 검사 입력 — loadCheckBase와 같은 칸(단어 · 도메인 · 분류 · 그룹 · 타입 · 시스템 이름) */
async function loadBase(db: Q) {
  const words = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null; eng: string; description: string }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls, w.eng, w.description
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id order by w.id`));
  const domains = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; description: string; dataType: string; length: number | null; allowed: string }>(
    await db.execute(sql`select id, name, abbr, ver, status, description, data_type as "dataType", length, allowed from dict.domains order by id`));
  const classes = rowsOf<{ name: string; fw: string; grp: string; active: boolean }>(
    await db.execute(sql`select c.name, coalesce(c.format_word, (select w.name from dict.words w where w.domain_class_id = c.id and w.is_format and w.status = 'active' order by w.name, w.id limit 1), '') as fw,
      c.group_id as grp, c.status = 'active' as active from dict.domain_classes c order by c.name, c.id`)).map((c): CheckClass => ({ name: c.name, fw: c.fw, group: c.grp, active: c.active }));
  const groups = rowsOf<{ id: string; name: string; active: boolean }>(
    await db.execute(sql`select id, name, status = 'active' as active from dict.domain_groups order by id`)).map((g): CheckGroup => ({ id: g.id, name: g.name, active: g.active }));
  const types = rowsOf<{ ab: string; n: string; arg: CheckType['arg']; active: boolean; scope: string }>(
    await db.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`));
  const sysRows = rowsOf<{ code: string; name: string }>(await db.execute(sql`select code, name from catalog.systems where deleted_at is null`));
  return { words, domains, classes, groups, types, sysName: Object.fromEntries(sysRows.map((r) => [r.code, r.name])) as Record<string, string> };
}

/** 도메인 지금 값 — 이름을 분류 · 타입 · 길이 · 소수점으로(rules parseDomName — 엑셀 칸과 같은 모양) */
const domainValues = (name: string, desc: string, types: readonly CheckType[]): DictRowValuesR => {
  const p = parseDomName(name, types);
  return { name, dg: p?.cls ?? '', type: p?.ab ?? '', len: p?.len ?? '', scale: p?.sc ?? '', desc };
};

export interface LoadEnvInput {
  batchId: string;
  kind: DictBatchKindR;
  /** 올린 사람(열람 판정) */
  by: string;
  baselineId: string | null;
}

/**
 * 올린 사람이 이 기준본을 볼 수 있나 — 업로드(API)와 같은 판정: 내려받은 사람이거나 excel.viewall(TP3052-02).
 * 볼 수 없으면 기준본이 없는 것과 같다 — 그 기준본에만 있던 항목과 당시 값을 ‘빠짐’ 행으로 돌려주지 않는다
 */
async function ownsBaseline(db: Q, by: string, baselineId: string): Promise<boolean> {
  const [r] = rowsOf<{ by: string }>(await db.execute(sql`select by from intake.dict_baselines where id = ${baselineId}`));
  if (!r) return false;
  if (r.by === by) return true;
  const { ctx, users } = await loadRulesCtx(db);
  return canUser(ctx, users.get(by), 'excel.viewall');
}

/** 판정 문맥 전체 — 묶음 하나에 한 번(행마다 DB를 읽지 않는다) */
export async function loadDictBatchEnv(db: Q, b: LoadEnvInput): Promise<DictBatchJudgeEnv> {
  const base = await loadBase(db);
  const dict: CheckDictEntry[] = [
    ...base.words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: w.ver, status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    ...base.domains.map((d) => ({ id: d.id, kind: 'domain' as const, name: d.name, abbr: d.abbr, ver: d.ver, status: d.status, dataType: d.dataType, length: d.length, allowed: d.allowed })),
  ];
  const cur = new Map<string, DictRowCurrent>();
  if (b.kind === 'word') for (const w of base.words) cur.set(w.id, { id: w.id, ver: w.ver, values: { name: w.name, abbr: w.abbr, eng: w.eng, desc: w.description } });
  if (b.kind === 'domain') for (const d of base.domains) cur.set(d.id, { id: d.id, ver: d.ver, values: domainValues(d.name, d.description, base.types) });
  if (b.kind === 'term') {
    const terms = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; description: string; dom: string | null }>(
      await db.execute(sql`select t.id, t.name, t.abbr, t.ver, t.status, t.description, d.name as dom from dict.terms t left join dict.domains d on d.id = t.domain_id order by t.id`));
    for (const t of terms) {
      dict.push({ id: t.id, kind: 'term', name: t.name, abbr: t.abbr, ver: t.ver, status: t.status });
      cur.set(t.id, { id: t.id, ver: t.ver, values: { name: t.name, abbr: t.abbr, dom: t.dom ?? '', desc: t.description } });
    }
  }
  let codes: Record<string, DictCodeMeta> | undefined;
  if (b.kind === 'code') {
    // 올린 사람이 지금 볼 수 없는 시스템 전용 코드는 읽지 않는다 — 없는 코드와 같다(R-28, API dict/code-groups hiddenCodeSystems와 같은 기준)
    const all = rowsOf<{ s: string }>(await db.execute(sql`select distinct target_system as s from dict.codes where scope = 'system'`)).map((x) => x.s);
    const { ctx: rctx, users } = await loadRulesCtx(db);
    const seen = new Set(visibleSystems(rctx, users.get(b.by), 'model.view', all));
    const mine = sql`not (c.scope = 'system' and c.target_system = any(${sql.param(all.filter((x) => !seen.has(x)))}::text[]))`;
    const cs = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; dom: string | null; len: number | null; data_type: string | null; allowed: string | null; own_type: string | null; own_length: number | null }>(
      await db.execute(sql`select c.id, c.name, c.abbr, c.ver, c.status, c.own_type, c.own_length, d.name as dom, d.length as len, d.data_type, d.allowed from dict.codes c left join dict.domains d on d.id = c.domain_id where ${mine} order by c.id`));
    const vals = rowsOf<{ code_id: string; value: string; meaning: string; sort: number }>(
      await db.execute(sql`select v.code_id, v.value, v.meaning, v.sort from dict.code_values v join dict.codes c on c.id = v.code_id where v.status = 'active' and ${mine} order by v.code_id, v.sort, v.value`));
    const byCode = new Map<string, Array<{ v: string; nm: string; ord: number }>>();
    for (const v of vals) { const a = byCode.get(v.code_id) ?? []; a.push({ v: v.value, nm: v.meaning, ord: v.sort }); byCode.set(v.code_id, a); }
    codes = {};
    for (const c of cs) {
      dict.push({ id: c.id, kind: 'code', name: c.name, abbr: c.abbr, ver: c.ver, status: c.status });
      cur.set(c.id, { id: c.id, ver: c.ver, values: { grp: c.name } });
      // 코드 규격(도메인 타입 · 허용값 또는 자체 규격 — API loadCodes와 같은 칸, T-P3-902)
      if (c.status === 'active' && !codes[c.name])
        codes[c.name] = { id: c.id, len: c.len ?? null, ...(c.dom ? { dom: c.dom, dataType: c.data_type ?? '', allowed: c.allowed ?? '' } : {}), ownType: c.own_type, ownLength: c.own_length, vals: byCode.get(c.id) ?? [] };
    }
  }

  // 결재 중 추가 항목 · 수정 예약 — 이 묶음 문서는 뺀다
  const own = sql`coalesce(d.batch_id::text, '') <> ${b.batchId}`;
  const opens = rowsOf<{ doc_id: string; kind: string; op: DictItemOp; name: string; abbr: string; a_name: string | null; a_abbr: string | null }>(
    await db.execute(sql`select i.doc_id, i.kind, i.op, i.name, i.abbr, i.after->>'name' as a_name, i.after->>'abbr' as a_abbr
      from appr.doc_items i join appr.documents d on d.id = i.doc_id
      where d.type = 'dict' and d.step = any(${tarr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and (i.kind = ${b.kind} or i.kind = 'word') and ${own}
      order by d.created_at, d.id, i.seq`));
  const edits = rowsOf<{ doc_id: string; item_id: string }>(
    await db.execute(sql`select r.doc_id, r.item_id from dict.item_reservations r join appr.documents d on d.id = r.doc_id
      where r.res = 'edit' and r.kind = ${b.kind} and d.step = any(${tarr(APPR_REVIEW_STEPS)}) and ${own} order by r.id`));
  const seen = await seenDocs(db, b.by, [...new Set([...opens.map((o) => o.doc_id), ...edits.map((e) => e.doc_id)])]);
  const openAll: Array<CheckOpenItem & { docId: string }> = opens.map((o) => ({
    doc: seen.get(o.doc_id) ? o.doc_id : null, docId: o.doc_id,
    item: { kind: o.kind as CheckOpenItem['item']['kind'], op: o.op, name: o.a_name?.trim() || o.name, abbr: o.a_abbr?.trim() || o.abbr },
  }));
  const editMap: Record<string, { docId: string; doc: string | null }> = {};
  for (const e of edits) editMap[e.item_id] ??= { docId: e.doc_id, doc: seen.get(e.doc_id) ? e.doc_id : null };

  // 기준본 — 기준본 버전의 값: 그 버전을 바꾼 반영 항목의 before(반영 뒤 item_ver = 새 버전), 없으면(같은 버전) 지금 값
  let baseline: DictBatchCtx['baseline'];
  if (b.baselineId && (await ownsBaseline(db, b.by, b.baselineId))) {
    const bl = rowsOf<{ item_id: string; ver: number }>(await db.execute(sql`select item_id, ver from intake.dict_baseline_items where baseline_id = ${b.baselineId} order by item_id`));
    const before = await baseValues(db, b.kind, b.baselineId, base.types);
    // 볼 수 없는 코드는 ‘파일에서 빠짐’ 행으로도 내지 않는다
    baseline = bl.filter((x) => b.kind !== 'code' || cur.has(x.item_id)).map((x) => {
      const c = cur.get(x.item_id);
      return { itemId: x.item_id, ver: x.ver, curVer: c?.ver ?? x.ver, values: before.get(`${x.item_id}:${x.ver}`) ?? c?.values ?? {} };
    });
  }

  const gen = rowsOf<{ gen: string | number }>(await db.execute(sql`select gen from model.judge_gens where kind = 'dict'`));
  const policy = await loadCheckPolicy(db);
  const ctx: DictBatchCtx = {
    dict, policy, classes: base.classes, groups: base.groups, types: base.types, sysName: base.sysName,
    open: openForKind(openAll, b.kind), edits: editMap,
    ...(codes ? { codes } : {}), ...(baseline ? { baseline } : {}),
  };
  return { ctx, index: new DictIndex(dict, policy), cur, dictRev: Number(gen[0]?.gen ?? 0), checkVer: policy.ver };
}

/**
 * 판정 문맥을 한 DB 스냅샷에서(TP3102-04) — REPEATABLE READ 읽기 전용 트랜잭션. 사전 · 결재 중 · 기준본 · 세대(judge_gens)를 읽는 사이에
 * 반영이 끝나도 ‘이전 사전으로 판정 + 새 세대로 토큰’이 되지 않는다(07 E2 낡은 제출 차단은 세대로 잡힌다).
 */
export function loadDictBatchEnvSnapshot(db: Db, b: LoadEnvInput): Promise<DictBatchJudgeEnv> {
  return db.transaction((tx) => loadDictBatchEnv(tx, b), { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

/** 기준본 버전 값(3방향 비교 base) — 키 `${id}:${ver}`. 반영 이력(doc_items applied · item_ver = ver + 1)의 before(drizzle 칸 이름) */
async function baseValues(db: Q, kind: DictBatchKindR, baselineId: string, types: readonly CheckType[]): Promise<Map<string, DictRowValuesR>> {
  const out = new Map<string, DictRowValuesR>();
  if (kind === 'code') return out;
  const got = rowsOf<{ item_id: string; item_ver: number; before: Record<string, unknown> | null; dom: string | null; name: string; abbr: string }>(
    await db.execute(sql`select i.item_id, i.item_ver, i.before, i.name, i.abbr, (select d.name from dict.domains d where d.id = i.before->>'domainId') as dom
      from appr.doc_items i join intake.dict_baseline_items b on b.item_id = i.item_id and i.item_ver = b.ver + 1
      where b.baseline_id = ${baselineId}
        and i.status = 'applied' and i.before is not null and i.kind = ${kind}`));
  for (const g of got) {
    const b = g.before!;
    const name = s(b.name) || g.name;
    const v: DictRowValuesR = kind === 'word' ? { name, abbr: s(b.abbr) || g.abbr, eng: s(b.eng), desc: s(b.description) }
      : kind === 'domain' ? domainValues(name, s(b.description), types)
        : { name, abbr: s(b.abbr) || g.abbr, dom: g.dom ?? '', desc: s(b.description) };
    out.set(`${g.item_id}:${g.item_ver - 1}`, v);
  }
  return out;
}
