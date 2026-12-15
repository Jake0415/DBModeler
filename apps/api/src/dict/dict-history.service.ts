import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { dictChangePublishOffset, insertAudit, listDictChanges, schema, type DictChangeRowDb } from '@neodb/db';
import { dictPublishRowName, SEARCH_OFFSET_MAX, type Actor, type ApprItemKind, type DictChangeRow } from '@neodb/domain';
import { canUser, dictChangeFields, dictChangeSince, type DictChangeQuery } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { docsVisibleTo, loadRulesCtx } from '../approvals/approvals.sql.js';
import { APPR_ITEM_KIND_NAME, isDictItem } from '../approvals/class-items.js';
import { attachment } from '../dict-batch/xlsx-write.js';
import { parseChangesQuery } from './dict-check.input.js';
import { loadUseCounts } from './dict-usage.js';
import { loadAppliedSeq, seqKey } from './dict-compare.sql.js';
import { maskHistorySystems } from './history-mask.js';
import { parseRound } from './page-input.js';

const P = schema.publications;

/** 기간 이름(목업 dict-history.html 기간 고르기) · 변경 이름 · 반영 구분 이름 */
const PER_NAME = { '7': '최근 7일', '30': '최근 30일', pub: '직전 공표 이후', all: '전체 기간' } as const;
const ACT_NAME = { add: '추가', change: '변경', retire: '사용 중지', delete: '삭제', publish: '공표' } as const;
const ORIGIN_NAME = { approved: '사용자 변경 승인', direct: '데이터 보완' } as const;
export const EXPORT_ACT = '내려받기 — 사전 변경 내역';
const HEAD = ['반영 시각', '항목', '항목 ID', '종류', '변경', '반영 구분', '버전', '내용(칸별 전후)', '신청', '처리', '공표', '모델 사용처 수'];

/** 칸별 전후 — 분류의 연결 형식단어(fw)는 rules의 이름표(DICT_FIELD_LABEL)에 없다 */
const fieldsOf = (x: DictChangeRowDb) => dictChangeFields(x.before, x.after).map((f) => (f.field === 'fw' ? { ...f, label: '연결 형식단어' } : f));

/** CSV 칸 —쉼표 · 따옴표 · 줄바꿈은 따옴표로 감싸고, 수식으로 읽힐 수 있는 첫 글자(= + - @ 탭 · 줄바꿈)는 작은따옴표로 막는다 */
export function csvCell(v: unknown): string {
  const t = String(v ?? '');
  const safe = /^[=+\-@\t\r\n]/.test(t) ? `'${t}` : t;
  return safe !== t || /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
/** 한국 시각 ‘2026-12-11 09:30’ */
const kst = (iso: string): string => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

/** 변경 내역(SC-16) 목록 · 내려받기(T-P3-202b — 차수 칸 · 공표 행). 읽기는 dict.view, 내려받기는 감사를 남긴다 */
@Injectable()
export class DictHistoryService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** GET /dictionary/changes — 반영된 변경 + 공표 행. pub=<차수>면 그 공표 행이 있는 쪽 */
  async list(actor: Actor, query: Record<string, unknown>) {
    this.recheck(actor);
    const { pub, ...rest } = query;
    const round = pub === undefined || pub === '' ? null : parseRound(pub, 'pub');
    const q = parseChangesQuery(rest);
    const { since, filter } = this.filterOf(q);
    let offset = q.offset;
    let focus = null;
    if (round !== null) {
      const [p] = await this.db.select().from(P).where(eq(P.round, round));
      const at = p ? await dictChangePublishOffset(this.db, filter, round) : null;
      // 쪽 상한(1만 건) 밖의 행은 그 쪽을 줄 수 없다 — 요청한 쪽 그대로
      const start = at === null ? null : Math.floor(at / q.limit) * q.limit;
      if (start !== null && start + q.limit <= SEARCH_OFFSET_MAX) offset = start;
      if (p) focus = { round: p.round, at: p.at.toISOString(), by: { id: p.by, name: p.byName }, changes: p.changes, inList: at !== null };
    }
    const r = await this.masked(actor, await listDictChanges(this.db, { ...filter, offset, limit: q.limit }));
    // docVisible(F-437 · T-P3-005) — 번호는 사전 변경 내역 공개 범위(번호만 허용), 링크는 그 결재 문서를 볼 수 있을 때만
    // seq — 반영 순번(T-P5-301 · model-w2 DictChangeSeqFields, 0045 applied_seq). 같은 반영 시각이면 작은 것이 먼저
    const [seen, use, seqs] = await Promise.all([docsVisibleTo(this.db, actor.id, r.items.map((x) => x.docId)), this.useOf(actor, r.items), loadAppliedSeq(this.db, r.items)]);
    const items: Array<Omit<DictChangeRow, 'kind'> & { kind: ApprItemKind; reqName: string | null; byName: string | null; docVisible: boolean; use: number; seq: number | null }> = r.items.map((x) => ({
      at: x.at, item: x.item, itemId: x.itemId, kind: x.kind, act: x.act, origin: x.origin, ver: x.ver, fields: fieldsOf(x),
      docId: x.docId, req: x.req, reqName: x.reqName, by: x.by, byName: x.byName, pub: x.pub, docVisible: !!x.docId && seen.get(x.docId) === true, use: use(x),
      seq: seqs.get(seqKey(x.docId, x.itemKey)) ?? null,
    }));
    const publishRows = r.publishRows.map((x) => ({ pos: x.pos, round: x.round, at: x.at, by: { id: x.by, name: x.byName }, why: x.why, changes: x.changes, items: x.items }));
    return { items, publishRows, page: Math.floor(offset / q.limit) + 1, focus, total: r.total, base: r.base, since: since ? since.toISOString() : null };
  }

  /** GET /dictionary/changes/export — 같은 조건으로 1만 건까지 CSV. 감사를 남기지 못하면 파일을 주지 않는다 */
  async exportCsv(actor: Actor, query: Record<string, unknown>, ip: string | null): Promise<{ body: string; disposition: string }> {
    this.recheck(actor);
    const q = parseChangesQuery({ q: query.q, act: query.act, per: query.per });
    const { filter } = this.filterOf(q);
    const r = await this.masked(actor, await listDictChanges(this.db, { ...filter, offset: 0, limit: SEARCH_OFFSET_MAX }));
    const use = await this.useOf(actor, r.items);
    const rows: unknown[][] = r.items.map((x) => [
      kst(x.at), x.item, x.itemId, APPR_ITEM_KIND_NAME[x.kind], ACT_NAME[x.act], ORIGIN_NAME[x.origin], x.ver === null ? '' : `V${x.ver}`,
      fieldsOf(x).map((f) => `${f.label}: ${f.before || '(빈 값)'} → ${f.after}`).join(' / '),
      x.docId, x.byName ?? x.by, x.kind === 'class' ? '' : x.pub === null ? '미공표' : `${x.pub}차`, use(x),
    ]);
    // pos는 합친 순서 — 앞에서부터 끼운다
    for (const p of r.publishRows) rows.splice(p.pos, 0, [kst(p.at), dictPublishRowName(p.round), '', '', ACT_NAME.publish, '', '', p.why, '', p.byName, `${p.round}차`, '']);
    const flt = [PER_NAME[q.per], q.act !== 'all' && `종류 ${ACT_NAME[q.act]}`, q.q && `검색 ‘${q.q}’`].filter(Boolean).join(' · ');
    try {
      await this.db.transaction((tx) => insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, ip, kind: 'work', act: EXPORT_ACT, target: `표준사전 변경 내역 ${rows.length}건`, why: '', sysCode: null, before: null, after: { filter: flt, rows: rows.length },
      }));
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내려받기' });
    }
    const body = `\ufeff${[csvCell(`필터: ${flt}`), ...[HEAD, ...rows].map((l) => l.map(csvCell).join(','))].join('\r\n')}\r\n`;
    return { body, disposition: attachment(`표준사전_변경내역_${PER_NAME[q.per].replace(/ /g, '')}_${rows.length}건.csv`) };
  }

  private filterOf(q: DictChangeQuery) {
    const since = dictChangeSince(q.per, new Date());
    return { since, filter: { words: q.words, act: q.act, since, unpub: q.per === 'pub' } };
  }

  /** 모델 사용처 수(검색 항목 use와 같은 규칙 — 볼 수 있는 시스템만). 사전에서 지워진 항목은 이름 키로만 걸린다 */
  private async useOf(actor: Actor, items: readonly DictChangeRowDb[]): Promise<(x: DictChangeRowDb) => number> {
    const { ctx, users } = await loadRulesCtx(this.db);
    // 분류는 모델이 직접 쓰지 않는다
    const uniq = new Map(items.filter(isDictItem).filter((x) => x.itemId).map((x) => [`${x.kind}:${x.itemId}`, { kind: x.kind, id: x.itemId!, name: x.item }]));
    const n = await loadUseCounts(this.db, ctx, users.get(actor.id) ?? actor, [...uniq.values()]);
    return (x) => n.get(`${x.kind}:${x.itemId}`) ?? 0;
  }

  private recheck(actor: Actor): void {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw fail('FORBIDDEN', { roles: '로그인한 사용자', action: '표준 사전 변경 내역을 조회' });
  }

  /** 칸별 전후의 범위 밖 시스템 코드 가리기(F-1467 — 사전 상세 이력과 같은 판정) */
  private async masked<R extends { items: DictChangeRowDb[] }>(actor: Actor, r: R): Promise<R> {
    return { ...r, items: await maskHistorySystems(this.db, actor, r.items) };
  }
}
