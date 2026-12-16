import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { Actor, ApprItemKind, DictItemOp, DictKind } from '@neodb/domain';
import type { RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { inSnapshot, usageKeys, usageRowsMany, visibleVersions } from '../dict/dict-usage.js';

/**
 * 사전 문서 ‘영향’ 탭 자료(T-P2-G6F11 2번 — 목업 approvals.html 480 ~ 497줄 impactOf · 500 ~ 510줄 impact).
 * 항목마다: 신규인지 · 지금 그 항목을 쓰는 모델 컬럼 수(볼 수 있는 시스템만) · 그 항목에 기대는 사전 항목 이름(같은 신청 안이면 ‘ (이 신청)’) · 주의 문구.
 * **지금은 응답에 싣지 않는다** — ApprovalDetail.impact 칸(선택, 사전 문서만)이 계약 작업 G6F15로 조각에 생기면 approvals.service detail()이 docImpact 결과를 싣는다.
 */
export interface DocImpact {
  /** 문서 안 항목 키 */
  key: string;
  /** 새로 추가하는 항목(지금 사전에 없음) — ‘신규 — 사용하는 모델 컬럼 0곳’ */
  isNew: boolean;
  /** 사용하는 모델 컬럼 수 — 조회 범위 밖 시스템은 세지 않는다 */
  use: number;
  /** 기대는 항목 이름 — 단어 = 이 단어를 쓰는 용어 · 엔터티 용어, 도메인 = 이 도메인을 쓰는 용어. 같은 신청의 항목은 뒤에 ‘ (이 신청)’ */
  deps: string[];
  warn: string[];
}

export interface ImpactItem {
  key: string;
  kind: ApprItemKind;
  op: DictItemOp;
  itemId: string | null;
  name: string;
  abbr: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  status: string;
}
/**
 * 사용처 나눔 — n = 지금 사용처(영역마다 볼 수 있는 가장 새 버전의 **컬럼(속성)** 수), work = 작업본(edit) 컬럼 수 · review = 결재 중 버전 수 · conf = 확정본 버전 수(볼 수 있는 버전 전부에서, 컬럼이 쓰는 버전).
 * ent = 볼 수 있는 버전 전부의 엔터티(테이블) 행 수(TPG6F16-R1-01) — 계약의 use · 작업본 건수(모델 컬럼 수)에는 넣지 않고 ‘아직 쓰는 곳이 있음’ 판정에만 쓴다(TPG6F16-04). 없으면 0.
 */
export interface UseCount { n: number; work: number; review: number; conf: number; ent?: number }
export interface ImpactFacts {
  /** 항목 키 → 사용처(기존 항목만) */
  use: Map<string, UseCount>;
  /** 항목 키 → 사전에서 그 항목에 기대는 항목 이름(단어 · 도메인만) */
  deps: Map<string, string[]>;
}

const OP_LABEL: Record<DictItemOp, string> = { add: '추가', change: '변경', retire: '사용 중지', delete: '삭제' };
/** 다시 판정이 필요한 칸(목업 492줄 — 이름 · 영문명 · 약어 · 길이 · 데이터 타입 · 소수점) */
const SPEC_KEYS = ['name', 'eng', 'abbr', 'length', 'dataType', 'scale'] as const;
const TERM_KINDS: ReadonlySet<ApprItemKind> = new Set<ApprItemKind>(['term', 'entity-term']);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** 신청이 실제로 바꾸는 칸인지 — after에 있고 before의 같은 칸과 다르다(before에 없는 칸은 바꾼 것으로 본다) */
const changed = (it: ImpactItem, k: string) => !!it.after && k in it.after && !(it.before && k in it.before && it.before[k] === it.after[k]);

/** 순수 계산 — 문서 항목 + DB 사실 → 항목별 영향(목업 impactOf와 같은 규칙 · 같은 문구) */
export function impactRows(items: readonly ImpactItem[], f: ImpactFacts): DocImpact[] {
  // 이 신청에서 새로 넣는 항목의 색인 — 항목마다 전부를 훑으면 10만 항목에서 제곱으로 돈다(F-1016). 고른 단어 · 고른 도메인은 맵으로, parts 없는 용어만 이름 비교
  const adds = items.filter((x) => x.status !== 'rejected' && x.op === 'add');
  const byWord = new Map<string, number[]>(), byDom = new Map<string, number[]>(), noParts: number[] = [];
  const put = (m: Map<string, number[]>, k: string, i: number) => { const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); };
  adds.forEach((o, i) => {
    if (typeof o.after?.dom === 'string') put(byDom, o.after.dom, i);
    if (!TERM_KINDS.has(o.kind)) return;
    const parts = strs(o.after?.parts);
    if (!parts.length) noParts.push(i);
    for (const w of new Set(parts)) put(byWord, w, i);
  });
  const names = (idx: readonly number[], self: string) => [...idx].sort((a, b) => a - b).map((i) => adds[i]!).filter((o) => o.key !== self).map((o) => `${o.name} (이 신청)`);
  return items.map((it): DocImpact => {
    const isNew = !it.itemId;
    const use = f.use.get(it.key) ?? { n: 0, work: 0, review: 0, conf: 0 };
    let deps: string[] = [];
    if (it.kind === 'word') {
      const mine = names([...(byWord.get(it.name) ?? []), ...noParts.filter((k) => adds[k]!.name.includes(it.name))], it.key);
      deps = [...(f.deps.get(it.key) ?? []).filter((n) => n !== it.name), ...mine];
    } else if (it.kind === 'domain') {
      deps = [...(f.deps.get(it.key) ?? []), ...names(byDom.get(it.name) ?? [], it.key)];
    }
    const warn: string[] = [];
    const used = use.n > 0 || (use.ent ?? 0) > 0 || deps.length > 0;
    if (it.op === 'change' && changed(it, 'allowed')) warn.push('허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요');
    if (it.op === 'change' && SPEC_KEYS.some((k) => changed(it, k)) && used) warn.push('이름·약어·규격이 바뀜 — 사용처 다시 판정 필요');
    const anyUse = use.n > 0 || use.work + use.review + use.conf > 0;
    if (it.op === 'delete' && TERM_KINDS.has(it.kind) && !isNew && anyUse) {
      warn.push(`삭제되면 작업본 ${use.work}곳 · 결재 중 ${use.review}건 · 확정본 ${use.conf}버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)`);
    } else if ((it.op === 'retire' || it.op === 'delete') && used) {
      warn.push(`${OP_LABEL[it.op]} 대상인데 아직 쓰는 곳이 있음`);
    }
    return { key: it.key, isNew, use: isNew ? 0 : use.n, deps, warn };
  });
}

/** 합계 줄(목업 502줄) — 모델 컬럼 · 기대는 항목 · 주의 */
export function impactTotals(rows: readonly DocImpact[]): { use: number; deps: number; warn: number } {
  return { use: rows.reduce((n, x) => n + x.use, 0), deps: rows.reduce((n, x) => n + x.deps.length, 0), warn: rows.filter((x) => x.warn.length).length };
}

/**
 * 문서 항목의 영향 — DB에서 사실을 읽어 impactRows로. 읽기만.
 * 사용처는 dict-usage(판정 투영 · 영역마다 가장 새 버전 · 지운 영역 제외)에서, **실행자가 볼 수 있는 시스템만** 센다(§13.2 — 범위 밖 사용처의 존재를 건수로도 드러내지 않는다).
 * 기대는 항목(사전 항목 이름)은 사전이 기관 전체 공개(dict.view)라 거르지 않는다. 도메인에 기대는 사전 항목은 용어뿐이다 — 엔터티 용어 표에는 도메인 칸이 없다
 * (schema-dict entity_terms · ST-R06). 같은 신청 안에서 그 도메인을 고른 항목은 종류와 상관없이(엔터티 용어 포함) ‘ (이 신청)’으로 싣는다(목업 approvals.html 489줄).
 */
export async function docImpact(q: Db | DbTx, ctx: RulesCtx, actor: Actor, items: readonly ImpactItem[]): Promise<DocImpact[]> {
  const use = new Map<string, UseCount>();
  const deps = new Map<string, string[]>();
  // 분류는 모델이 직접 쓰지 않는다(쓰는 도메인이 있으면 신청 검사가 막는다)
  const known = items.filter((it): it is ImpactItem & { itemId: string } => !!it.itemId && it.kind !== 'class');
  if (!known.length) return impactRows(items, { use, deps });
  // F-731 ① · TPG6F16-05 — 열람 가능 버전은 응답당 한 번(같은 스냅샷), 역참조 · 기대는 항목은 묶어서 읽는다(항목마다 되풀이하지 않는다).
  // 셈 규칙은 그대로: 볼 수 있는 버전 전부를 상태별로(TPG6F11-07 — 목업 app.js 686 ~ 689줄 termImpact: 작업본 = 컬럼 수 · 결재 중 = 건수 · 확정본 = 버전 수).
  // 최신 작업본에서 참조가 빠졌어도 이전 확정본 · 결재 중 사본의 영향은 남는다. 열람 필터는 dict-usage visibleVersions(TPG6F11-01)
  const usages = await inSnapshot(q, async (s) => usageRowsMany(s, await visibleVersions(s, ctx, actor),
    known.map((it) => ({ kind: it.kind as DictKind, keys: usageKeys(it.kind as DictKind, { id: it.itemId, name: String(it.before?.name ?? it.name) }) }))));
  known.forEach((it, i) => {
    const u = usages[i]!;
    // 계약 use · 작업본 건수 = 모델 **컬럼** 수 — 속성 행만 센다(엔터티 행은 ent로 따로, TPG6F16-04)
    const cols = u.all.filter((x) => x.kind === 'attr');
    const vers = (st: string) => new Set(cols.filter((x) => x.state === st).map((x) => `${x.areaId}:${x.ver}`)).size;
    use.set(it.key, {
      n: u.current.filter((x) => x.kind === 'attr').length, work: cols.filter((x) => x.state === 'edit').length, review: vers('review'), conf: vers('confirmed'),
      // ‘아직 쓰는 곳이 있음’ 판정용 엔터티 참조는 볼 수 있는 버전 전부에서 — 최신 작업본에서 빠져도 이전 확정본 · 결재 중 사본의 참조는 남는다(TPG6F16-R1-01)
      ent: u.all.filter((x) => x.kind === 'entity').length,
    });
  });
  // 기대는 항목 — 단어 = 그 단어를 쓰는 용어 · 엔터티 용어, 도메인 = 그 도메인을 쓰는 용어. 항목마다 이름순(예전 항목별 order by name과 같은 정렬 — DB 정렬 규칙)
  const words = known.filter((it) => it.kind === 'word'), doms = known.filter((it) => it.kind === 'domain');
  const byId = async (text: ReturnType<typeof sql>, list: ReadonlyArray<{ key: string; itemId: string }>) => {
    if (!list.length) return;
    const r = await q.execute(text);
    const got = new Map<string, string[]>();
    for (const x of (r as unknown as { rows: Array<{ id: string; name: string }> }).rows) { const l = got.get(x.id); if (l) l.push(x.name); else got.set(x.id, [x.name]); }
    for (const it of list) deps.set(it.key, got.get(it.itemId) ?? []);
  };
  const wIds = [...new Set(words.map((x) => x.itemId))], dIds = [...new Set(doms.map((x) => x.itemId))];
  await byId(sql`select w.id, x.name from unnest(${sql.param(wIds)}::text[]) as w(id) cross join lateral (
      select name from dict.terms where word_ids @> array[w.id] and status <> 'archived'
      union all select name from dict.entity_terms where word_ids @> array[w.id] and status <> 'archived') x order by w.id, x.name`, words);
  await byId(sql`select d.id, x.name from unnest(${sql.param(dIds)}::text[]) as d(id) cross join lateral (
      select name from dict.terms where domain_id = d.id and status <> 'archived') x order by d.id, x.name`, doms);
  return impactRows(items, { use, deps });
}
