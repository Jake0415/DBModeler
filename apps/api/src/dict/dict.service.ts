import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { apiError, APPR_REVIEW_STEPS, DICT_KIND_NAME, DICT_KINDS, type Actor, type CommonCodeSummary, type DictKind, type DictLife, type DictSearchItem } from '@neodb/domain';
import { canUser, capTotal, COMMON_CODE_RULE, chosungOf, visibleSystems, commonCodeSummary, listMatchName, codeValuesAt, dictRelated, dictUsageSplit, dictVersionFields, dictVersionValueRows, termSigHash } from '@neodb/rules';
import { insertAudit, readTermSigSources, type DbTx } from '@neodb/db';
import type { TermSig } from '@neodb/model-doc';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { baseCtx } from '../auth/guards.js';
import { DB, POOL, type Db } from '../common/db.provider.js';
import { docsVisibleTo, loadRulesCtx, pendingForItem, pendingForItems } from '../approvals/approvals.sql.js';
import { appliedHistory } from '../approvals/apply.sql.js';
import { AppError, fail } from '../common/errors.js';
import { attachment, writeXlsx } from '../dict-batch/xlsx-write.js';
import { hiddenCodeSystems, loadCodeGroups } from './code-groups.js';
import { encodeDictCursor, parseCodeGroupsQuery, type DictSearchQuery } from './dict.query.js';
import { buildSearchSql, KIND_TABLE, type PendingAdd, type SearchEnv } from './dict.sql.js';
import { deleteDocOf, loadLives } from './dict-life.js';
import { maskHistorySystems } from './history-mask.js';
import { readRelated } from './dict-related.sql.js';
import { inSnapshot, loadUsageRows, loadUseCounts, loadUsedRefKeys, USAGE_MAX } from './dict-usage.js';

/** 사전 항목 한 버전 엑셀 감사 이름(T-P3-056) */
export const DICT_VERSION_EXPORT_ACT = '내려받기 — 사전 항목 버전';
/** 한국 시각 ‘2026-12-11 09:30’ */
const kstMinute = (iso: string): string => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

export interface DictSearchPage {
  items: DictSearchItem[];
  total: number;
  totalCapped: boolean;
  nextCursor: string | null;
  mode: 'all' | 'prefix' | 'contains';
  /** 공통 행정표준코드 목록 머리 집계(T-P4-002 · F-1262) — kind=code · src=common 응답에만 */
  commonCodeSummary?: CommonCodeSummary;
}
/** 공통 행정표준코드 한 줄(목록 칸 · 집계 · 칸별 일치 입력) — scope · targetSystem은 늘 채운다(F-1305: 열람 범위 집계) */
export interface CommonCodeRow {
  id: string; name: string; abbr: string; orgName: string | null; partial: boolean; scope: 'common' | 'system'; targetSystem: string | null;
  valueCount: number; terms: Array<{ name: string; abbr: string }>; linkedTermCount: number;
}
/** 소관기관 표기 — 앞뒤 공백을 지우고 NFC, 빈 값 · 원문 표기 ‘-’는 표기 없음(null — 질의 org ‘-’, 목업 std-common.html c.org || '-' · 243줄 흐린 ‘—’, T-P4-G6S9) */
const normalizeOrg = (v: string | null | undefined): string | null => {
  const o = (v ?? '').normalize('NFC').trim();
  return o && o !== COMMON_CODE_RULE.orgNone ? o : null;
};
type SearchRow ={ counted: number; rows: DictSearchItem[] };
/** 검색 항목의 선택 칸(조각 DictSearchItem — T-P2-G6F15) */
export interface DictSearchExtra {
  updatedAt: string; use: number; pending: boolean; pendingDoc: string | null; pendingMine: boolean; forbidHit: string | null;
  /** 적용 범위 — 다섯 종류 모두(T-P3-007 · 0022) */
  scope?: 'common' | 'system'; targetSystem?: string | null;
  /** 영문명(F-814) · 제정차수 원문(F-819) */
  eng?: string; enactRound?: string;
  /** 생애(T-P3-202b) — 삭제 보관은 검색어가 있을 때만 목록에 나온다 */
  life?: DictLife;
  /** 도메인 행의 형식 — ‘{그룹} · 타입(길이)’(BH-dictionary-043) */
  domainFormat?: string;
  /** 참조 서명(T-P6-302c · F-696) — kind=term 행에만 */
  sig?: TermSig;
}
type BaseRow = { id: string; updated_at: Date | string; name: string; abbr: string; eng: string | null; description: string | null; synonyms: string[] | null; forbidden: string[] | null; enact_round: string | null; scope?: string | null; target_system?: string | null; group_name?: string | null; data_type?: string; length?: number | null; scale?: number | null };
/** 금칙어 비교(목업 has · dict.sql forbiddenSql과 같은 비교) — 대소문자 무시 · 공백을 지운 값 */
const norm = (v: string | null | undefined) => String(v ?? '').replace(/\s+/g, '').toLowerCase();
/**
 * 검색어가 금칙어로 맞았으면 그 금칙어(dict.sql forbiddenSql과 같은 규칙 — 이름 · 약어 · 영문 · 설명 · 이음동의어에서 먼저 맞으면 금칙어가 아니다).
 * 검색어 전체 또는 첫 단어로 본다(순위 0 = ‘금칙어로 맞음’과 같은 행). 검색어가 없으면 null.
 */
export function forbidHitOf(q: string, r: Pick<BaseRow, 'name' | 'abbr' | 'eng' | 'description' | 'synonyms' | 'forbidden'>): string | null {
  const words = [...new Set([norm(q), norm(q.trim().split(/\s+/)[0])])].filter(Boolean);
  for (const w of words) {
    const hit = (r.forbidden ?? []).find((f) => norm(f).includes(w));
    if (!hit) continue;
    if ([r.name, r.abbr, r.eng, r.description, ...(r.synonyms ?? [])].some((v) => norm(v).includes(w))) continue;
    return hit;
  }
  return null;
}
/** 도메인 행의 ‘도메인 / 형식’ 글(목업 app.js dom · dictionary.html 281 lenOf) — ‘{그룹} · 타입(길이[,소수점])’, 그룹이 없으면 형식만 */
export function domainFormatOf(r: { group_name?: string | null; data_type?: string; length?: number | null; scale?: number | null }): string {
  const ty = r.data_type ?? '';
  const fmt = r.length == null ? ty : `${ty}(${r.length}${r.scale == null ? '' : `,${r.scale}`})`;
  return [r.group_name ?? '', fmt].filter(Boolean).join(' · ');
}
export interface Ref { id: string; kind: DictKind; name: string; abbr: string }
export interface RefList { items: Ref[]; total: number }

/** 연관 목록 한 칸의 최대 건수(계약 DictRelationList maxItems) — total은 전체 수 */
const REL_MAX = 50;

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const ymd = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/**
 * 표준 사전 조회(읽기만, T-P2-102) — 검색(SC-10) · 항목 상세(PN-11) · 공통표준 판 목록(SC-18).
 * 앱 계정(neodb_app)으로 dict 표만 읽는다. 쓰기 · 감사가 없으니 조회 행위는 기록하지 않는다(감사 로그 조회와 같음).
 */
@Injectable()
export class DictService {
  constructor(@Inject(POOL) private readonly pool: Pool, @Inject(DB) private readonly db: Db) {}

  /** 서비스 재검사 — 가드(@Can('dict.view'))를 지나도 실행 직전에 다시(설계 §3 · §7, audit/scope.ts와 같은 방식) */
  private recheck(actor: Actor): void {
    if (!canUser(baseCtx(), actor, 'dict.view')) {
      const e = apiError('FORBIDDEN', { roles: '로그인한 사용자', action: '표준 사전 조회' });
      throw new AppError(HttpStatus.FORBIDDEN, e.code, e.message, undefined, { perm: 'dict.view' });
    }
  }

  async search(actor: Actor, q: DictSearchQuery): Promise<DictSearchPage> {
    this.recheck(actor);
    // 필터 문맥(T-P3-008) — 내 신청(st mine · needFix) · 변경일 기준 시각 · 안 씀(st unused)이면 볼 수 있는 사용 키
    const hideCodes = q.kind === 'all' || q.kind === 'code' ? await this.hiddenSystems(actor) : [];
    const env: SearchEnv = { me: actor.id, now: new Date(), used: q.cond.st === 'unused' ? await this.usedKeys(actor) : [], hideCodes, ...(q.cond.st === 'mine' ? { adds: await this.pendingAdds(actor) } : {}) };
    // 공통 행정표준코드 목록(T-P4-002 · F-1262): 열람할 수 있는 공통 코드 전체로 머리 집계 · match=list 칸별 일치(총건수 · 쪽 나누기 전 — TP4001-01)
    const commonList = q.kind === 'code' && q.src === 'common';
    const listMode = q.plan.mode === 'all' && !!q.plan.list;
    const ccRows = commonList ? await this.commonCodeRows(hideCodes) : [];
    if (listMode && q.plan.mode === 'all' && q.plan.list?.q) {
      const lq = q.plan.list.q;
      env.listIds = ccRows.filter((c) => listMatchName(lq, [c.name, c.abbr, c.orgName, ...c.terms.flatMap((t) => [t.name, t.abbr])])).map((c) => c.id);
    }
    const { text, values } = buildSearchSql(q, env);
    const byIndex = q.plan.mode === 'all' && q.cond.sort === 'rank' && !listMode;
    const row = byIndex ? await this.sortedByIndex(text, values) : (await this.pool.query<SearchRow>(text, values)).rows[0]!;
    const { total, totalCapped } = capTotal(row.counted, q.plan.countCap);
    let items = row.rows;
    let nextCursor: string | null = null;
    if (byIndex) {
      // 빈 검색은 한 쪽 + 1건을 읽었다 — 넘친 1건이 있으면 마지막 행의 (이름, id, 종류)가 다음 쪽 cursor(TP2102-02)
      if (items.length > q.page.limit) {
        items = items.slice(0, q.page.limit);
        const last = items[items.length - 1]!;
        nextCursor = encodeDictCursor({ name: last.name, kind: last.kind, id: last.id });
      }
    } else if (listMode) items = items.slice(0, q.page.limit); // match=list는 쪽(page)으로만 — 한 쪽 + 1건 중 넘친 1건은 버리고 cursor 없음
    const out: DictSearchPage = { items: await this.withExtras(actor, items, q.plan.mode === 'all' ? '' : q.plan.q, env.adds), total, totalCapped, nextCursor, mode: q.plan.mode };
    if (!commonList) return out;
    // 공통 코드 행 칸(BH-std-common-004) · 머리 집계(006 ~ 008 — 열람 범위 적용, 검색 조건과 무관)
    const byId = new Map(ccRows.map((c) => [c.id, c]));
    const supp = await this.suppOf(actor, out.items.filter((x) => x.kind === 'code').map((x) => x.id));
    out.items = out.items.map((it) => {
      const c = it.kind === 'code' && it.src === 'common' ? byId.get(it.id) : undefined;
      return c ? { ...it, codeValueCount: c.valueCount, partial: c.partial, orgName: c.orgName, linkedTermCount: c.linkedTermCount, supplemented: supp.has(c.id) } : it;
    });
    out.commonCodeSummary = commonCodeSummary(ccRows, { hideSystems: hideCodes });
    return out;
  }

  /**
   * 열람할 수 있는 공통 행정표준코드 전체(원본 폐기 제외 — 목록 기본과 같음) — 칸 · 집계 · 칸별 일치 입력. 숨길 시스템 전용 코드는 읽지 않고,
   * 집계에도 scope · targetSystem을 넘겨 rules commonCodeSummary가 한 번 더 뺀다(F-1305)
   */
  private async commonCodeRows(hide: readonly string[]): Promise<CommonCodeRow[]> {
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string; org_name: string; partial: boolean; scope: 'common' | 'system'; target_system: string | null; value_count: number; terms: Array<{ name: string; abbr: string }> | null }>(
      `select c.id, c.name, c.abbr, c.org_name, c.partial, c.scope, c.target_system,
         (select count(*)::int from dict.code_values v where v.code_id = c.id) as value_count,
         (select json_agg(json_build_object('name', t.name, 'abbr', t.abbr) order by t.name, t.id) from dict.terms t where t.code_id = c.id and t.status = 'active') as terms
       from dict.codes c
       where c.src = 'common' and c.status = 'active' and not (c.scope = 'system' and c.target_system = any($1::text[]))
       order by c.name, c.id`, [[...hide]]);
    return rows.map((r) => {
      const org = normalizeOrg(r.org_name);
      const terms = r.terms ?? [];
      return { id: r.id, name: r.name, abbr: r.abbr, orgName: org, partial: r.partial, scope: r.scope, targetSystem: r.target_system, valueCount: r.value_count, terms, linkedTermCount: terms.length };
    });
  }

  /** 호출자가 고르는 중인(제출 · 버림 전) 공통표준 묶음에 코드값 보완을 담은 코드(‘보완 담음’ — 다른 사람의 묶음은 보지 않는다) */
  private async suppOf(actor: Actor, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const { rows } = await this.pool.query<{ item_id: string }>(
      `select distinct r.item_id from intake.common_batch_rows r join intake.common_batches b on b.id = r.batch_id
       where b.by = $1 and b.status in ('reading', 'ready', 'failed') and r.supplement and r.item_id = any($2::text[])`, [actor.id, ids]);
    return new Set(rows.map((r) => r.item_id));
  }

  /**
   * 검색 한 쪽에 선택 칸을 붙인다(T-P2-G6F16 — 조각 DictSearchItem): 변경일 · 사용 수 · 진행 중 신청 · 금칙어 일치 · 코드 적용 범위.
   * 쪽의 항목만 종류별 한 문장씩 + 사용 수 한 문장 + 진행 중 신청 한 묶음(항목마다 되풀이하지 않는다).
   * 사용 수는 호출자가 볼 수 있는 영역만(상세 usageTotal과 같은 규칙), 신청번호는 열람 판정을 통과한 문서만(여부는 늘 싣는다 — §13.2).
   */
  private async withExtras(actor: Actor, page: DictSearchItem[], q: string, adds: readonly PendingAdd[] = []): Promise<Array<DictSearchItem & DictSearchExtra>> {
    const addOf = new Map(adds.map((x) => [`${x.kind}:${x.id}`, x]));
    // 승인 전 새 이름은 사전 표에 없다 — 사전 칸은 나머지 행만 읽는다
    const items = page.filter((x) => !addOf.has(`${x.kind}:${x.id}`));
    if (!page.length) return [];
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id) ?? actor;
    const base = new Map<string, BaseRow>();
    for (const kind of [...new Set(items.map((x) => x.kind))]) {
      const ids = items.filter((x) => x.kind === kind).map((x) => x.id);
      const { rows } = await this.pool.query<BaseRow>(
        `select id, updated_at, name, abbr, eng, description, synonyms, forbidden, enact_round, scope, target_system${kind === 'domain' ? ', data_type, length, scale, (select g.name from dict.domain_groups g where g.id = group_id) as group_name' : ''} from dict.${KIND_TABLE[kind].table} where id = any($1::text[])`, [ids]);
      for (const r of rows) base.set(`${kind}:${r.id}`, r);
    }
    const [use, pend, lives, sigs] = await Promise.all([loadUseCounts(this.db, ctx, me, items), pendingForItems(this.db, ctx, me, items), loadLives(this.db, items), this.termSigs(items)]);
    return page.map((it) => {
      const k = `${it.kind}:${it.id}`;
      const a = addOf.get(k);
      if (a) return { ...it, updatedAt: iso(a.updated_at), use: 0, pending: true, pendingDoc: a.doc, pendingMine: true, forbidHit: q ? forbidHitOf(q, a) : null, scope: a.scope, targetSystem: a.target_system, eng: a.eng, enactRound: '' };
      const b = base.get(k);
      const p = pend.get(k) ?? { pending: false, pendingDoc: null, pendingMine: false };
      // 적용 범위 — 다섯 종류 모두(0022 · F-693), 영문명 · 제정차수 원문(F-814 · F-819)
      // 시스템 코드는 조회 범위 안일 때만(F-1237 — 상세와 같은 규칙)
      const sysShown = (c: string | null | undefined) => (c && visibleSystems(ctx, me, 'model.view', [c]).length ? c : null);
      const scope = b?.scope === 'common' || b?.scope === 'system' ? { scope: b.scope as 'common' | 'system', targetSystem: b.scope === 'system' ? sysShown(b.target_system) : null } : {};
      const life = lives.get(k);
      const sig = it.kind === 'term' ? sigs.get(it.id) : undefined;
      const more = { ...(b ? { eng: b.eng ?? '', enactRound: b.enact_round ?? '' } : {}), ...(life ? { life } : {}), ...(it.kind === 'domain' && b ? { domainFormat: domainFormatOf(b) } : {}), ...(sig ? { sig } : {}) };
      return { ...it, updatedAt: iso(b?.updated_at ?? new Date(0)), use: use.get(k) ?? 0, ...p, forbidHit: q && b ? forbidHitOf(q, b) : null, ...scope, ...more };
    });
  }

  /**
   * 쪽의 term 항목 참조 서명(T-P6-302c · D-188 4항 — F-696) — 용어 id를 모아 readTermSigSources 한 번(N+1 없음) + termSigHash.
   * 화면이 용어를 연결할 때 이 값을 속성 sig로 그대로 기록한다. term 항목이 없으면 질의하지 않는다.
   */
  private async termSigs(items: readonly DictSearchItem[]): Promise<Map<string, TermSig>> {
    const ids = items.filter((x) => x.kind === 'term').map((x) => x.id);
    if (!ids.length) return new Map();
    return new Map((await readTermSigSources(this.db, ids)).map((s) => [s.term.id, termSigHash(s)]));
  }

  /** 내가 올린 진행 중 추가 신청의 항목(st mine — F-1043). 신청자 본인 것만이라 열람 판정이 필요 없다 */
  private async pendingAdds(actor: Actor): Promise<PendingAdd[]> {
    const { rows } = await this.pool.query<{ doc_id: string; key: string; kind: DictKind; name: string; abbr: string; after: Record<string, unknown> | null; created_at: Date; domain_id: string | null }>(
      `select i.doc_id, i.key, i.kind, i.name, i.abbr, i.after, d.created_at,
        (select m.id from dict.domains m where m.name = i.after->>'dom' order by m.status, m.id limit 1) as domain_id
       from appr.doc_items i join appr.documents d on d.id = i.doc_id
       where d.req = $1 and d.step = any($2::text[]) and i.op = 'add' and i.status = 'pending' and i.kind = any($3::text[]) order by i.doc_id, i.seq`, [actor.id, [...APPR_REVIEW_STEPS], [...DICT_KINDS]]);
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    return rows.map((r) => {
      const a = r.after ?? {};
      const sys = a.scope === 'system' ? str(a.targetSystem) || null : null;
      return {
        id: `add:${r.doc_id}:${r.key}`, kind: r.kind, doc: r.doc_id, name: r.name, abbr: r.abbr, chosung: chosungOf(r.name), eng: str(a.eng), description: str(a.description),
        synonyms: list(a.synonyms), forbidden: list(a.forbidden), domain_id: r.domain_id, scope: sys ? 'system' : 'common', target_system: sys, updated_at: iso(r.created_at),
      };
    });
  }

  /** 안 씀 필터(st unused)의 사용 키 — 검색 항목 use와 같은 열람 규칙(지금 DB의 계정 · 판정 입력) */
  private async usedKeys(actor: Actor): Promise<string[]> {
    const { ctx, users } = await loadRulesCtx(this.db);
    return loadUsedRefKeys(this.db, ctx, users.get(actor.id) ?? actor);
  }

  /**
   * 빈 검색(전체 · 이름 · id 순) — 뒤쪽 쪽(OFFSET 수천 건)이면 플래너가 표마다 (name, id) 색인 병합(Merge Append) 대신 전체를 정렬한다
   * (공통표준 1.7만 건에서 page 200 = 2.4초 — 한글 정렬 비교가 비싸다). 이 문장에만 정렬을 피하게 해(enable_sort off, 트랜잭션 안에서만) 색인 순서로 읽는다.
   */
  private async sortedByIndex(text: string, values: unknown[]): Promise<SearchRow> {
    const c = await this.pool.connect();
    try {
      await c.query('begin read only');
      await c.query('set local enable_sort = off');
      const row = (await c.query<SearchRow>(text, values)).rows[0]!;
      await c.query('commit');
      return row;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  /** 이 사람에게 숨길 코드의 시스템(T-P3-902 · R-28) — 지금 DB의 계정으로 */
  /** 적용 범위 시스템 코드를 보여도 되나(F-1237) — 조회 범위(model.view) 밖이면 null. 상세 · 검색 한 쪽이 같은 판정 */
  private async shownSystem(actor: Actor, code: string | null): Promise<string | null> {
    if (code === null) return null;
    const { ctx, users } = await loadRulesCtx(this.db);
    return visibleSystems(ctx, users.get(actor.id), 'model.view', [code]).length ? code : null;
  }

  private async hiddenSystems(actor: Actor): Promise<string[]> {
    const { ctx, users } = await loadRulesCtx(this.db);
    return hiddenCodeSystems(this.db, ctx, users.get(actor.id));
  }

  /** 모델 컬럼의 코드 그룹 후보(MD-32) — 볼 수 없는 시스템 · 없는 시스템은 구별 없이 공통 코드만 */
  async listCodeGroups(actor: Actor, query: Record<string, unknown>) {
    this.recheck(actor);
    const q = parseCodeGroupsQuery(query);
    const { ctx, users } = await loadRulesCtx(this.db);
    const sys = canUser(ctx, users.get(actor.id), 'model.view', { system: q.system }) ? q.system : null;
    return { items: await loadCodeGroups(this.db, { ...q, sys }) };
  }

  async listCommonEditions(actor: Actor) {
    this.recheck(actor);
    const { rows } = await this.pool.query<Record<string, unknown>>(
      `select ver, round, base_date::text as base_date, words, terms, entity_terms, domains, codes, source_hash, loaded_at, doc_id from dict.common_editions order by ver desc`,
    );
    // 반영한 결재 문서는 볼 수 있을 때만(T-P3-602a)
    const seen = await docsVisibleTo(this.db, actor.id, rows.map((r) => r.doc_id as string | null));
    return {
      items: rows.map((r, i) => ({
        ver: r.ver, round: r.round, baseDate: ymd(r.base_date), words: r.words, terms: r.terms, entityTerms: r.entity_terms, domains: r.domains, codes: r.codes,
        sourceHash: r.source_hash, loadedAt: iso(r.loaded_at), current: i === 0, docId: r.doc_id && seen.get(r.doc_id as string) ? r.doc_id : null,
      })),
    };
  }

  /** 다른 항목 참조 목록 — 이름 · id 순 50건 + 전체 수. from = `dict.표 where 조건`(자리표시 $1 = 기준 id) */
  private async refs(kind: DictKind, where: string, id: string, hide: readonly string[] = []): Promise<RefList> {
    const { table } = KIND_TABLE[kind];
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string; n: number }>(
      `select id, name, abbr, count(*) over ()::int as n from dict.${table} where ${where} and not (scope = 'system' and target_system = any($2::text[])) order by name, id limit ${REL_MAX}`, [id, hide]);
    return { items: rows.map((r) => ({ id: r.id, kind, name: r.name, abbr: r.abbr })), total: rows[0]?.n ?? 0 };
  }
  /** 두 종류(용어 + 엔터티 용어)를 한 목록으로 — 이름 · id 순 50건 */
  private refs2(a: RefList, b: RefList): RefList {
    const items = [...a.items, ...b.items].sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).slice(0, REL_MAX);
    return { items, total: a.total + b.total };
  }
  private async one(kind: DictKind, id: string | null, hide: readonly string[] = []): Promise<Ref | null> {
    if (!id) return null;
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string }>(`select id, name, abbr from dict.${KIND_TABLE[kind].table} where id = $1 and not (scope = 'system' and target_system = any($2::text[]))`, [id, hide]);
    return rows[0] ? { id: rows[0].id, kind, name: rows[0].name, abbr: rows[0].abbr } : null;
  }
  /** 구성 단어 — word_ids 순서 그대로 */
  private async wordsInOrder(ids: string[]): Promise<RefList> {
    if (!ids.length) return { items: [], total: 0 };
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string }>(
      `select w.id, w.name, w.abbr from unnest($1::text[]) with ordinality u(id, ord) join dict.words w on w.id = u.id order by u.ord limit ${REL_MAX}`, [ids]);
    return { items: rows.map((r) => ({ id: r.id, kind: 'word' as const, name: r.name, abbr: r.abbr })), total: ids.length };
  }

  /** 상세를 볼 수 있는 행 — 없는 항목 · 남의 시스템 전용 코드(T-P3-902 · R-28)는 없는 것과 같다(404). hide = 연관 코드에서 뺄 시스템 */
  private async visibleRow(actor: Actor, kind: DictKind, id: string): Promise<{ r: Record<string, unknown>; hide: string[] }> {
    const { table } = KIND_TABLE[kind];
    const { rows } = await this.pool.query<Record<string, unknown>>(`select * from dict.${table} where id = $1`, [id]);
    const r = rows[0];
    if (!r) throw fail('NOT_FOUND');
    // 남의 시스템 전용 코드 — 상세는 없는 것과 같고, 도메인 · 용어의 연관 코드에서도 뺀다
    const hide = kind === 'code' || kind === 'domain' || kind === 'term' ? await this.hiddenSystems(actor) : [];
    if (kind === 'code' && r.scope === 'system' && hide.includes(String(r.target_system))) throw fail('NOT_FOUND');
    return { r, hide };
  }

  /**
   * 사전 항목 한 버전 엑셀(T-P3-056 · BH-dictionary-086) — 그 버전 반영 기록의 after(반영 뒤 실제 행)를 칸 · 값 표로. 권한 · 404는 상세와 같고,
   * 반영 기록이 없는 버전도 404. 내려받기 감사를 남기지 못하면 파일을 주지 않는다(변경 내역 내려받기와 같은 규칙).
   */
  async exportVersion(actor: Actor, kind: DictKind, id: string, ver: number, ip: string | null): Promise<{ body: Buffer; disposition: string }> {
    this.recheck(actor);
    const { r } = await this.visibleRow(actor, kind, id);
    // 생애 · 반영 기록 · 지금 코드값을 **같은 스냅샷**에서 읽는다(TP3056-01 재리뷰): 두 읽기 사이에 코드값 변경 승인이 커밋돼도
    // ‘지금 코드값’이 읽은 반영 기록 뒤의 값이 되어 옛 버전 엑셀에 섞이지 않는다. 읽기 전용 REPEATABLE READ 트랜잭션 하나(loadUseCounts와 같은 도우미).
    const { all, h, codeNow } = await inSnapshot(this.db, async (q) => {
      const life = (await loadLives(q, [{ kind, id }])).get(`${kind}:${id}`);
      if (!life) throw fail('NOT_FOUND');
      // 화면용 최근 50건이 아니라 그 항목의 반영 기록 전부에서 찾는다(TP3056-05)
      const all = await appliedHistory(q, kind, id, null);
      const h = all.find((x) => x.ver === ver && x.after);
      if (!h) throw fail('NOT_FOUND');
      return { all, h, codeNow: kind === 'code' ? await this.codeValuesNow(q, id) : [] };
    });
    const [hv] = await maskHistorySystems(this.db, actor, [h]);
    const name = String(r.name ?? ''), label = `V${ver}`;
    // 코드값은 코드값을 바꾼 반영에만 실린다 — 그 버전 당시 코드값 전체(유효기간 포함)를 반영 기록으로 복원한다(TP3056-01)
    const values = kind === 'code' ? dictVersionValueRows(codeValuesAt(all, ver, codeNow)) : [];
    const rows: Array<Array<string | null>> = [
      ['항목 ID', id], ['종류', DICT_KIND_NAME[kind]], ['버전', label], ['반영 시각', kstMinute(h.at)], ['결재 문서', h.docId], ['처리자', h.byName ?? h.by],
      [], ['칸', '값'], ...dictVersionFields(hv!.after).map((f) => [f.label, f.value]),
      ...(values.length ? [[], ...values] : []),
    ];
    try {
      await this.db.transaction((tx) => insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, ip, kind: 'work', act: DICT_VERSION_EXPORT_ACT, target: `${name}(${id}) ${label}`, why: '', sysCode: null, before: null, after: { kind, id, ver, doc: h.docId },
      }));
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내려받기' });
    }
    return { body: writeXlsx([{ name: `${name}_${label}`, rows }]), disposition: attachment(`${name}_${label}.xlsx`) };
  }

  /** 지금 코드값 전체(사용 중지 포함) — 반영 기록 스냅샷과 같은 칸 이름(camelCase · 날짜 ‘YYYY-MM-DD’) */
  private async codeValuesNow(q: Db | DbTx, id: string): Promise<Array<Record<string, unknown>>> {
    const r = await q.execute(sql`select value, meaning, parent_value as "parentValue", sort, valid_from::text as "validFrom", valid_to::text as "validTo", status from dict.code_values where code_id = ${id} order by sort, value`);
    return (r as unknown as { rows: Array<Record<string, unknown>> }).rows;
  }

  async getItem(actor: Actor, kind: DictKind, id: string) {
    this.recheck(actor);
    const { r, hide } = await this.visibleRow(actor, kind, id);
    const empty: RefList = { items: [], total: 0 };
    const rel: { words: RefList; terms: RefList; domain: Ref | null; codes: RefList; domains?: RefList } = { words: empty, terms: empty, domain: null, codes: empty };
    let word = null, domain = null, term = null, code = null;
    if (kind === 'word') {
      const cls = r.domain_class_id ? (await this.pool.query<{ name: string }>('select name from dict.domain_classes where id = $1', [r.domain_class_id])).rows[0]?.name ?? null : null;
      word = { isFormat: r.is_format, domainClass: cls, entityWord: r.entity_word, entitySuffix: r.entity_suffix ?? null };
      rel.terms = await this.refs2(await this.refs('term', 'word_ids @> array[$1::text]', id), await this.refs('entity-term', 'word_ids @> array[$1::text]', id));
      // F-306 — 형식단어면 같은 분류 도메인 전부(여럿일 수 있어 domain 하나가 아니라 domains 목록 — 계약 DictRelations.domains)
      if (r.is_format && r.domain_class_id) rel.domains = await this.refs('domain', 'class_id = $1', String(r.domain_class_id));
    } else if (kind === 'domain') {
      const names = (await this.pool.query<{ g: string | null; c: string | null }>(
        'select (select name from dict.domain_groups where id = $1) as g, (select name from dict.domain_classes where id = $2) as c', [r.group_id ?? null, r.class_id ?? null])).rows[0]!;
      domain = {
        group: names.g, domainClass: names.c, dataType: r.data_type, length: r.length ?? null, scale: r.scale ?? null, unit: r.unit, allowed: r.allowed, storeFmt: r.store_fmt, showFmt: r.show_fmt,
        security: { personal: r.personal, protectLevel: r.protect_level ?? null, encrypted: r.encrypted, encryptMethod: r.encrypt_method ?? null, privacyKind: r.privacy_kind, privacyBasis: r.privacy_basis ?? null },
      };
      rel.terms = await this.refs('term', 'domain_id = $1', id);
      rel.codes = await this.refs('code', 'domain_id = $1', id, hide);
    } else if (kind === 'term' || kind === 'entity-term') {
      rel.words = await this.wordsInOrder((r.word_ids as string[] | null) ?? []);
      if (kind === 'term') {
        term = { allowed: r.allowed, storeFmt: r.store_fmt, showFmt: r.show_fmt };
        rel.domain = await this.one('domain', r.domain_id as string | null);
        const c = await this.one('code', r.code_id as string | null, hide);
        rel.codes = c ? { items: [c], total: 1 } : empty;
      }
    } else {
      const values = (await this.pool.query<Record<string, unknown>>(
        'select value, meaning, parent_value, sort, valid_from::text as valid_from, valid_to::text as valid_to, status from dict.code_values where code_id = $1 order by sort, value', [id])).rows;
      code = {
        scope: r.scope, targetSystem: r.target_system ?? null, structure: r.structure, codeType: r.code_type, orgName: normalizeOrg(r.org_name as string | null), partial: r.partial,
        ownType: r.own_type ?? null, ownLength: r.own_length ?? null,
        values: values.map((v) => ({ value: v.value, meaning: v.meaning, parentValue: v.parent_value ?? null, sort: v.sort, validFrom: ymd(v.valid_from), validTo: ymd(v.valid_to), status: v.status })),
      };
      rel.terms = await this.refs('term', 'code_id = $1', id);
      rel.domain = await this.one('domain', r.domain_id as string | null);
    }
    // 사용처 — 지금 DB의 계정 · 지금 판정 입력으로(열람 필터). 상세에는 50건까지, 볼 수 있는 전체 수는 usageTotal(T-P2-G6F16)
    const ur = await loadUsageRows(this.db, baseCtx(), actor, kind, { id, name: String(r.name ?? '') });
    const usage = { total: ur.current.length, items: ur.current.slice(0, USAGE_MAX) };
    // 삭제 담기 영향 나눔(F-802 · 계약 usageSplit) — 볼 수 있는 버전 전부를 상태별로(결재 영향 doc-impact와 같은 셈): 작업본 = 사용 컬럼(엔터티 용어는 엔터티) 수 ·
    // 결재 중 = 결재 중 버전(모델 문서) 수 · 확정본 = 확정본 버전 수
    const cols = ur.all.filter((u) => u.kind === (kind === 'entity-term' ? 'entity' : 'attr'));
    const vers = (s: string) => new Set(cols.filter((u) => u.state === s).map((u) => `${u.areaId}:${u.ver}`)).size;
    const usageSplit = dictUsageSplit(cols, { review: vers('review'), confirmed: vers('confirmed') });
    // 생애 · 연관 건수 · 삭제 근거 문서(T-P3-202b)
    const [lives, related] = await Promise.all([loadLives(this.db, [{ kind, id }]), readRelated(this.db, { kind, id })]);
    const life = lives.get(`${kind}:${id}`);
    if (!life || !related) throw fail('NOT_FOUND');
    const delDoc = life === 'archived' ? await deleteDocOf(this.db, kind, id) : null;
    const deleteDoc = delDoc === null ? null : { id: delDoc, visible: (await docsVisibleTo(this.db, actor.id, [delDoc])).get(delDoc) === true };
    return {
      life, relatedTotal: dictRelated(related).total, deleteDoc,
      id: r.id, kind, src: r.src, editionVer: r.edition_ver ?? null, status: r.status, ver: r.ver, name: r.name, abbr: r.abbr, eng: r.eng, description: r.description,
      synonyms: r.synonyms ?? [], forbidden: r.forbidden ?? [], enactRound: r.enact_round, updatedAt: iso(r.updated_at),
      // 적용 범위(다섯 종류 모두 — 0022 · D-073 · F-693): 변경 신청 after.scope · targetSystem의 원본
      // 시스템 코드는 조회 범위(model.view) 안일 때만 — 외주 · 감리(조회 범위 = 담당)에게 범위 밖 시스템 코드를 알리지 않는다(F-1237 · T-P4-202, 시스템 목록과 같은 규칙)
      scope: r.scope, targetSystem: r.scope === 'system' ? await this.shownSystem(actor, (r.target_system as string | null) ?? null) : null,
      word, domain, term, code, relations: rel,
      // 사용처 = 판정 투영(attr_idx · entity_idx)에서 이 항목을 쓰는 모델 속성 · 엔터티 — 조회 범위(model.view) 밖 시스템은 뺀다(T-P2-G6F11, dict-usage.ts).
      // 이력 = 반영된 결재 문서 항목(최신 먼저 — 끝난 변경만이라 열람 필터 없음, T-P2-203).
      // 진행 중 신청 = 이 항목을 수정 예약한 결재 중 문서(열람 판정 — 못 보면 visible: false, T-P2-202)
      usages: usage.items, usageTotal: usage.total, usageSplit, history: await this.historyOf(actor, kind, id), pending: await pendingForItem(this.db, actor, kind, id),
    };
  }

  /** 이력 + docVisible(F-437 · T-P3-005) — 문서 번호는 그대로, 호출자가 그 결재 문서를 볼 수 있을 때만 링크(결재 상세와 같은 판정) */
  private async historyOf(actor: Actor, kind: DictKind, id: string) {
    const rows = await maskHistorySystems(this.db, actor, await appliedHistory(this.db, kind, id));
    const seen = await docsVisibleTo(this.db, actor.id, rows.map((r) => r.docId));
    return rows.map((r) => ({ ...r, docVisible: seen.get(r.docId) === true }));
  }
}
