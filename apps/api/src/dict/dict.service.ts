import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { apiError, type Actor, type DictKind, type DictSearchItem } from '@neodb/domain';
import { canUser, capTotal } from '@neodb/rules';
import type { Pool } from 'pg';
import { baseCtx } from '../auth/guards.js';
import { DB, POOL, type Db } from '../common/db.provider.js';
import { pendingForItem } from '../approvals/approvals.sql.js';
import { appliedHistory } from '../approvals/apply.sql.js';
import { AppError, fail } from '../common/errors.js';
import { encodeDictCursor, type DictSearchQuery } from './dict.query.js';
import { buildSearchSql, KIND_TABLE } from './dict.sql.js';
import { loadUsages } from './dict-usage.js';

export interface DictSearchPage {
  items: DictSearchItem[];
  total: number;
  totalCapped: boolean;
  nextCursor: string | null;
  mode: 'all' | 'prefix' | 'contains';
}
type SearchRow = { counted: number; rows: DictSearchItem[] };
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
    const { text, values } = buildSearchSql(q);
    const row = q.plan.mode === 'all' ? await this.sortedByIndex(text, values) : (await this.pool.query<SearchRow>(text, values)).rows[0]!;
    const { total, totalCapped } = capTotal(row.counted, q.plan.countCap);
    let items = row.rows;
    let nextCursor: string | null = null;
    if (q.plan.mode === 'all') {
      // 빈 검색은 한 쪽 + 1건을 읽었다 — 넘친 1건이 있으면 마지막 행의 (이름, id, 종류)가 다음 쪽 cursor(TP2102-02)
      if (items.length > q.page.limit) {
        items = items.slice(0, q.page.limit);
        const last = items[items.length - 1]!;
        nextCursor = encodeDictCursor({ name: last.name, kind: last.kind, id: last.id });
      }
    }
    return { items, total, totalCapped, nextCursor, mode: q.plan.mode };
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

  async listCommonEditions(actor: Actor) {
    this.recheck(actor);
    const { rows } = await this.pool.query<Record<string, unknown>>(
      `select ver, round, base_date::text as base_date, words, terms, entity_terms, domains, codes, source_hash, loaded_at from dict.common_editions order by ver desc`,
    );
    return {
      items: rows.map((r, i) => ({
        ver: r.ver, round: r.round, baseDate: ymd(r.base_date), words: r.words, terms: r.terms, entityTerms: r.entity_terms, domains: r.domains, codes: r.codes,
        sourceHash: r.source_hash, loadedAt: iso(r.loaded_at), current: i === 0,
      })),
    };
  }

  /** 다른 항목 참조 목록 — 이름 · id 순 50건 + 전체 수. from = `dict.표 where 조건`(자리표시 $1 = 기준 id) */
  private async refs(kind: DictKind, where: string, id: string): Promise<RefList> {
    const { table } = KIND_TABLE[kind];
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string; n: number }>(
      `select id, name, abbr, count(*) over ()::int as n from dict.${table} where ${where} order by name, id limit ${REL_MAX}`, [id]);
    return { items: rows.map((r) => ({ id: r.id, kind, name: r.name, abbr: r.abbr })), total: rows[0]?.n ?? 0 };
  }
  /** 두 종류(용어 + 엔터티 용어)를 한 목록으로 — 이름 · id 순 50건 */
  private refs2(a: RefList, b: RefList): RefList {
    const items = [...a.items, ...b.items].sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).slice(0, REL_MAX);
    return { items, total: a.total + b.total };
  }
  private async one(kind: DictKind, id: string | null): Promise<Ref | null> {
    if (!id) return null;
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string }>(`select id, name, abbr from dict.${KIND_TABLE[kind].table} where id = $1`, [id]);
    return rows[0] ? { id: rows[0].id, kind, name: rows[0].name, abbr: rows[0].abbr } : null;
  }
  /** 구성 단어 — word_ids 순서 그대로 */
  private async wordsInOrder(ids: string[]): Promise<RefList> {
    if (!ids.length) return { items: [], total: 0 };
    const { rows } = await this.pool.query<{ id: string; name: string; abbr: string }>(
      `select w.id, w.name, w.abbr from unnest($1::text[]) with ordinality u(id, ord) join dict.words w on w.id = u.id order by u.ord limit ${REL_MAX}`, [ids]);
    return { items: rows.map((r) => ({ id: r.id, kind: 'word' as const, name: r.name, abbr: r.abbr })), total: ids.length };
  }

  async getItem(actor: Actor, kind: DictKind, id: string) {
    this.recheck(actor);
    const { table } = KIND_TABLE[kind];
    const { rows } = await this.pool.query<Record<string, unknown>>(`select * from dict.${table} where id = $1`, [id]);
    const r = rows[0];
    if (!r) throw fail('NOT_FOUND');
    const empty: RefList = { items: [], total: 0 };
    const rel = { words: empty, terms: empty, domain: null as Ref | null, codes: empty };
    let word = null, domain = null, term = null, code = null;
    if (kind === 'word') {
      const cls = r.domain_class_id ? (await this.pool.query<{ name: string }>('select name from dict.domain_classes where id = $1', [r.domain_class_id])).rows[0]?.name ?? null : null;
      word = { isFormat: r.is_format, domainClass: cls, entityWord: r.entity_word, entitySuffix: r.entity_suffix ?? null };
      rel.terms = await this.refs2(await this.refs('term', 'word_ids @> array[$1::text]', id), await this.refs('entity-term', 'word_ids @> array[$1::text]', id));
    } else if (kind === 'domain') {
      const names = (await this.pool.query<{ g: string | null; c: string | null }>(
        'select (select name from dict.domain_groups where id = $1) as g, (select name from dict.domain_classes where id = $2) as c', [r.group_id ?? null, r.class_id ?? null])).rows[0]!;
      domain = {
        group: names.g, domainClass: names.c, dataType: r.data_type, length: r.length ?? null, scale: r.scale ?? null, unit: r.unit, allowed: r.allowed, storeFmt: r.store_fmt, showFmt: r.show_fmt,
        security: { personal: r.personal, protectLevel: r.protect_level ?? null, encrypted: r.encrypted, encryptMethod: r.encrypt_method ?? null },
      };
      rel.terms = await this.refs('term', 'domain_id = $1', id);
      rel.codes = await this.refs('code', 'domain_id = $1', id);
    } else if (kind === 'term' || kind === 'entity-term') {
      rel.words = await this.wordsInOrder((r.word_ids as string[] | null) ?? []);
      if (kind === 'term') {
        term = { allowed: r.allowed, storeFmt: r.store_fmt, showFmt: r.show_fmt };
        rel.domain = await this.one('domain', r.domain_id as string | null);
        const c = await this.one('code', r.code_id as string | null);
        rel.codes = c ? { items: [c], total: 1 } : empty;
      }
    } else {
      const values = (await this.pool.query<Record<string, unknown>>(
        'select value, meaning, parent_value, sort, valid_from::text as valid_from, valid_to::text as valid_to, status from dict.code_values where code_id = $1 order by sort, value', [id])).rows;
      code = {
        scope: r.scope, targetSystem: r.target_system ?? null, structure: r.structure, codeType: r.code_type, orgName: r.org_name, partial: r.partial,
        values: values.map((v) => ({ value: v.value, meaning: v.meaning, parentValue: v.parent_value ?? null, sort: v.sort, validFrom: ymd(v.valid_from), validTo: ymd(v.valid_to), status: v.status })),
      };
      rel.terms = await this.refs('term', 'code_id = $1', id);
      rel.domain = await this.one('domain', r.domain_id as string | null);
    }
    return {
      id: r.id, kind, src: r.src, editionVer: r.edition_ver ?? null, status: r.status, ver: r.ver, name: r.name, abbr: r.abbr, eng: r.eng, description: r.description,
      synonyms: r.synonyms ?? [], forbidden: r.forbidden ?? [], enactRound: r.enact_round, updatedAt: iso(r.updated_at),
      word, domain, term, code, relations: rel,
      // 사용처 = 판정 투영(attr_idx · entity_idx)에서 이 항목을 쓰는 모델 속성 · 엔터티 — 조회 범위(model.view) 밖 시스템은 뺀다(T-P2-G6F11, dict-usage.ts).
      // 이력 = 반영된 결재 문서 항목(최신 먼저 — 끝난 변경만이라 열람 필터 없음, T-P2-203).
      // 진행 중 신청 = 이 항목을 수정 예약한 결재 중 문서(열람 판정 — 못 보면 visible: false, T-P2-202)
      usages: (await loadUsages(this.db, baseCtx(), actor, kind, { id, name: String(r.name ?? '') })).items, history: await appliedHistory(this.db, kind, id), pending: await pendingForItem(this.db, actor, kind, id),
    };
  }
}
