import { Injectable } from '@nestjs/common';
import { and, desc, inArray, isNull, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import {
  HOME_BLOCK_DOCS, HOME_TOP, homeAccountDue, homeAreaNext, homeBottleneck,
  type Actor, type ApprovalDoc, type HomeAreaNextKind, type HomeFlowStage, type LineStep, type Step,
} from '@neodb/domain';
import { apprLiveHist, canUser, canUserAct, canUserSeeDoc, delegatorsOf, docVisibility, inScope, stepEnteredAt, type RulesCtx } from '@neodb/rules';
import type { DbTx } from '@neodb/db';
import { DOC_COLS, loadHist, loadItems, loadRulesCtx, toApprovalDoc, visibilitySql, type DocRow, type HistRow } from '../approvals/approvals.sql.js';
import { recheckInputOf } from '../approvals/approvals.service.js';
import { RulesItemCheck } from '../approvals/item-check.port.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { todayStr } from '../auth/session.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { liveTables } from '../model-versions/work-state.js';
import { areaFor, basisCtx, resolveBasis, type BasisQuery } from '../outputs/basis.js';
import { complianceAt } from '../outputs/outputs.service.js';

const D = schema.documents, AREA = schema.areas, SYS = schema.systems, MV = schema.modelVersions;
const LIVE: readonly Step[] = ['da', 'biz', 'final'];
const FIX: readonly Step[] = ['rejected', 'withdrawn'];
const KST = 9 * 36e5, DAY = 864e5;
const dayNo = (ms: number) => Math.floor((ms + KST) / DAY);

/** 응답 모양(계약 조각 home.openapi.json HomeSummary) */
export interface HomeDocRowDto { id: string; title: string; type: 'dict' | 'model'; step: Step; days: number; late: boolean }
interface DocView { row: DocRow; doc: ApprovalDoc; hist: HistRow[]; live: boolean; fix: boolean; days: number; late: boolean }
export interface HomeAreaRowDto {
  id: string; name: string; system: string;
  next: { kind: HomeAreaNextKind; docId: string | null; docIds?: string[]; step: LineStep | null; days: number | null; late: boolean };
}
export interface HomeSummaryDto {
  asOf: string; slaDays: number;
  queue: { n: number; late: number; oldestDays: number | null; top: HomeDocRowDto[]; more: number } | null;
  orgLate: { n: number; top: HomeDocRowDto[] } | null;
  myFix: { n: number; first: string | null };
  myLive: HomeDocRowDto[];
  recheckFail: { n: number; first: string | null } | null;
  linkPending: { n: number; first: string | null } | null;
  account: { until: string; daysLeft: number; openRequests: number } | null;
  viewOnly: { dictItems: number; auditor: boolean } | null;
  flow: { stages: HomeFlowStage[]; done: number; ended: number; bottleneck: { step: LineStep; avgDays: number } | null } | null;
  stale: HomeDocRowDto[] | null;
  blocks: Array<{ kind: string; n: number; texts: Array<{ text: string; docs: string[]; more: number }> }> | null;
  areas: HomeAreaRowDto[];
}

const rowOf = (v: DocView): HomeDocRowDto => ({ id: v.row.id, title: v.row.title, type: v.row.type, step: v.row.step, days: v.days, late: v.late });
/** 기한 넘김 먼저, 그 안에서 오래된 순(목업 byLate) */
const byLate = (a: DocView, b: DocView) => Number(b.late) - Number(a.late) || b.days - a.days;
const round1 = (n: number) => Math.round(n * 10) / 10;
/**
 * 막힘 사유 묶음 열쇠(목업 home.html 189줄 add) — 따옴표 안 이름 · 괄호 · 문서 번호 · ‘N자’를 지워 같은 유형을 한 줄로 센다.
 */
const blockKey = (t: string) => t.replace(/['‘’][^'‘’]*['‘’]/g, '‘…’').replace(/\([^)]*\)/g, '').replace(/[A-Z]{1,3}-\d{4}(-\d{4})?/g, '…').replace(/\d+자/g, 'N자').trim();

/**
 * 홈 집계(T-P5-002 · 계약 home.openapi.json homeGetSummary — @session, 자기 자신 대상). 읽기만(쓰기 · 감사 없음).
 * 결재 문서는 rules docVisibility(결재함 box=all과 같은 조건 — 설계 §13.2)로 거른 것만 센다. 업무 영역은 조회 범위(model.view) 안만.
 * 기한 = 지금 정책 판의 운영 목표 slaDays, 머문 날 = rules stepEnteredAt(결재 집계와 같은 기준 — KST 날짜 차). 섹션은 역할로 켜고 끈다(해당 없으면 null).
 */
@Injectable()
export class HomeService {
  /** 신청 검사 포트 구현(의존 없음 — 결재함 재검사 · 신청과 같은 rules checkItem) */
  private readonly itemCheck = new RulesItemCheck();

  constructor(@InjectDb() private readonly db: Db) {}

  async summary(actor: Actor): Promise<HomeSummaryDto> {
    return this.db.transaction(async (tx) => this.build(tx as unknown as Db, actor), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  private async build(db: Db, actor: Actor): Promise<HomeSummaryDto> {
    const { ctx, users, policy } = await loadRulesCtx(db);
    const me = users.get(actor.id);
    if (!me) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    const now = new Date(), today = todayStr(now), sla = policy.slaDays;
    const has = (r: string) => (me.roles as readonly string[]).includes(r);
    const views = await this.visibleDocs(db, ctx, me, now, sla);
    const live = views.filter((v) => v.live);

    // 내 차례(BH-home-004 · 010 · 045 · 046) — DA · 기관 담당자 · 지금 위임받은 사람
    const queueOn = has('da') || has('owner') || delegatorsOf(ctx, me).length > 0;
    const q = queueOn ? live.filter((v) => canUserAct(ctx, me, v.doc, v.row.step)).sort(byLate) : [];
    const queue = queueOn
      ? { n: q.length, late: q.filter((v) => v.late).length, oldestDays: q.length ? Math.max(...q.map((v) => v.days)) : null, top: q.slice(0, HOME_TOP).map(rowOf), more: Math.max(0, q.length - HOME_TOP) }
      : null;
    // 기관 전체 기한 넘김(Admin — 006 · 017 · 045)
    const lateAll = live.filter((v) => v.late).sort(byLate);
    const orgLate = has('admin') ? { n: lateAll.length, top: lateAll.slice(0, HOME_TOP).map(rowOf) } : null;
    // 내 신청(005 · 022 · 033) — 보완 필요(반려 · 회수) 먼저
    const mine = views.filter((v) => v.row.req === me.id);
    const fix = mine.filter((v) => v.fix);
    const myLive = [...fix, ...mine.filter((v) => v.live)].map(rowOf);
    // 재검사 실패(DA — 012)
    const failed = live.filter((v) => v.hist.some((h) => h.act === 'recheck_fail'));
    const recheckFail = has('da') ? { n: failed.length, first: failed[0]?.row.id ?? null } : null;
    // 계정 사용 기한(018 · N-04)
    const left = homeAccountDue(me.until ?? null, today);
    const account = left !== null && me.until ? { until: me.until, daysLeft: left, openRequests: mine.filter((v) => v.live).length } : null;
    // 조회만 · 감리만(019)
    const viewOnly = !me.roles.length || (me.roles.length === 1 && has('auditor')) ? { dictItems: await this.dictItems(db), auditor: has('auditor') } : null;
    // 통계(DA · 기관 담당자 · Admin — 038 ~ 040 · 043)
    const showStats = has('admin') || has('da') || has('owner');
    const areas = await this.areas(db, ctx, me, views, has('admin') || has('da') || has('owner'));

    return {
      asOf: now.toISOString(), slaDays: sla, queue, orgLate,
      myFix: { n: fix.length, first: fix[0]?.row.id ?? null }, myLive, recheckFail,
      linkPending: has('modeler') ? areas.linkPending : null,
      account, viewOnly,
      flow: showStats ? this.flow(views, sla) : null,
      stale: showStats ? [...live].sort((a, b) => b.days - a.days).slice(0, HOME_TOP).map(rowOf) : null,
      blocks: showStats ? await this.blocks(db, ctx, me, views) : null,
      areas: areas.rows,
    };
  }

  /** 부른 사람이 볼 수 있는 결재 문서 — 목록 box=all과 같은 조건(docVisibility → WHERE), 최근 순. 이력은 되돌린 결정을 뺀다(apprLiveHist) */
  private async visibleDocs(db: Db, ctx: RulesCtx, me: Actor, now: Date, sla: number): Promise<DocView[]> {
    const rows = (await db.select(DOC_COLS).from(D).where(visibilitySql(docVisibility(ctx, me))).orderBy(desc(D.createdAt), desc(D.id))) as DocRow[];
    if (!rows.length) return [];
    const hist = await loadHist(db, rows.map((r) => r.id));
    return rows.map((row) => {
      const hs = hist.get(row.id) ?? [];
      const liveHist = apprLiveHist(hs.map((h) => ({ ...h, whoId: h.who })));
      const isLive = LIVE.includes(row.step), isFix = FIX.includes(row.step);
      const from = isLive
        ? Date.parse(stepEnteredAt({ line: row.line, step: row.step, createdAt: row.createdAt.toISOString(), hist: liveHist.map((h) => ({ step: h.step, act: h.act, at: h.at.toISOString() })) }))
        : (row.doneAt ?? row.createdAt).getTime();
      const days = Math.max(0, dayNo(now.getTime()) - dayNo(from));
      return { row, doc: toApprovalDoc(row, hs), hist: liveHist as HistRow[], live: isLive, fix: isFix, days, late: isLive && days >= sla };
    });
  }

  /** 결재 흐름(BH-home-038 · 039) — 대기 단계별 수 · 평균 머문 날, 완료 · 반려 · 회수, 병목(domain homeBottleneck). 업무 검토는 그 단계 문서가 있을 때만 */
  private flow(views: readonly DocView[], sla: number): NonNullable<HomeSummaryDto['flow']> {
    const steps: LineStep[] = (['da', 'biz', 'final'] as const).filter((s) => s !== 'biz' || views.some((v) => v.row.step === 'biz'));
    const stages = steps.map((step) => {
      const xs = views.filter((v) => v.row.step === step);
      return { step, n: xs.length, avgDays: xs.length ? round1(xs.reduce((n, v) => n + v.days, 0) / xs.length) : null };
    });
    return { stages, done: views.filter((v) => v.row.step === 'done').length, ended: views.filter((v) => v.fix).length, bottleneck: homeBottleneck(stages, sla) };
  }

  /**
   * 막힘 사유(BH-home-040 · 043) — 반려 · 재검사 실패 사유와 진행 중 사전 신청 문서의 검사 문제(목업 home.html 191줄 checkDictDoc)를 유형(blockKey)으로 묶어
   * 문서 수 순 상위 5, 글마다 문서 번호 최대 HOME_BLOCK_DOCS. 문서는 부른 사람이 볼 수 있는 것만(views).
   */
  private async blocks(db: Db, ctx: RulesCtx, me: Actor, views: readonly DocView[]): Promise<NonNullable<HomeSummaryDto['blocks']>> {
    const groups = new Map<string, { kind: string; texts: Map<string, Set<string>> }>();
    // 유형(kind)마다 따로 묶는다 — 같은 글 꼴이라도 반려 사유 · 재검사 실패 규칙 · 신청 검사 문제는 다른 막힘
    const add = (kind: string, text: string, docId: string) => {
      const key = `${kind}|${blockKey(text)}`;
      const g = groups.get(key) ?? { kind, texts: new Map() };
      g.texts.set(text, (g.texts.get(text) ?? new Set()).add(docId));
      groups.set(key, g);
    };
    for (const v of views) for (const h of v.hist) {
      if ((h.act !== 'reject' && h.act !== 'reject_items' && h.act !== 'recheck_fail') || !h.why.trim()) continue;
      add(h.act === 'recheck_fail' ? '재검사 실패 규칙' : '반려 사유', h.why, v.row.id);
    }
    // 진행 중 사전 신청 문서의 검사 문제(TP5002-08) — 결재함 상세 재검사(approvals dictRecheck)와 같은 포트 · 오늘 검수 기준, 항목별 반려된 항목은 뺀다.
    // 공통표준 신청은 결재함 상세와 같이 공통표준 검사 모드(형식 · 명명 규칙은 보지 않고 중복 · 참조 · 진행 중 신청만 — BH-std-common-044)로 센다(재리뷰 TP5002-08).
    // views가 이미 열람 범위라 볼 수 없는 공통표준 신청은 들어오지 않는다
    const dictLive = views.filter((v) => v.live && v.row.type === 'dict');
    if (dictLive.length) {
      const pol = await loadCheckPolicy(db);
      for (const v of dictLive) {
        const items = (await loadItems(db, v.row.id)).filter((x) => x.status !== 'rejected');
        if (!items.length) continue;
        const res = await this.itemCheck.checkAll(db as unknown as DbTx, me, ctx, items.map(recheckInputOf), v.row.id, pol, !!v.row.commonBatchId);
        for (const r of res) for (const p of r.problems) if (p.msg.trim()) add('사전 신청 검사 문제', p.msg, v.row.id);
      }
    }
    return [...groups.values()]
      .map((g) => ({ kind: g.kind, n: new Set([...g.texts.values()].flatMap((s) => [...s])).size, texts: [...g.texts].map(([text, ids]) => ({ text, docs: [...ids].slice(0, HOME_BLOCK_DOCS), more: Math.max(0, ids.size - HOME_BLOCK_DOCS) })) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, HOME_TOP);
  }

  /** 표준 사전 항목 수(조회만 행 — 019): 사용 중인 단어 · 도메인 · 용어 · 엔터티 용어 */
  private async dictItems(db: Db): Promise<number> {
    const [r] = (await db.execute(sql`select (select count(*) from dict.words where status = 'active') + (select count(*) from dict.domains where status = 'active')
      + (select count(*) from dict.terms where status = 'active') + (select count(*) from dict.entity_terms where status = 'active') as n`)).rows as Array<{ n: string | number }>;
    return Number(r?.n ?? 0);
  }

  /**
   * 업무 영역 다음 행동(BH-home-026 — domain homeAreaNext) · 모델러의 연결 신청 대기(021). 영역 = 조회 범위(model.view) 안 · 사용 중 시스템의 지우지 않은 영역
   * (모델러만이면 담당 시스템 영역만 — 목업 areaList). 엔터티 · 미준수 · 연결 신청은 미준수 수(areaBads)와 같은 기준 사본(resolveBasis)에서 읽는다.
   */
  private async areas(db: Db, ctx: RulesCtx, me: Actor, views: readonly DocView[], lead: boolean): Promise<{ rows: HomeAreaRowDto[]; linkPending: { n: number; first: string | null } }> {
    const rows = await db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode, sysName: SYS.name })
      .from(AREA).innerJoin(SYS, sql`${SYS.code} = ${AREA.systemCode} and ${SYS.deletedAt} is null and ${SYS.off} = false`)
      .where(isNull(AREA.deletedAt)).orderBy(AREA.name, AREA.id);
    const seen = rows.filter((a) => canUser(ctx, me, 'model.view', { area: a.id }) && (lead || inScope(me, a.systemCode)));
    if (!seen.length) return { rows: [], linkPending: { n: 0, first: null } };
    const vers = await db.select({ areaId: MV.areaId, ver: sql<number>`max(${MV.ver})::int` }).from(MV).where(inArray(MV.areaId, seen.map((a) => a.id))).groupBy(MV.areaId);
    const verOf = new Map(vers.map((v) => [v.areaId, v.ver]));
    const states = vers.length
      ? await db.select({ areaId: MV.areaId, ver: MV.ver, state: MV.state }).from(MV).where(sql`(${MV.areaId}, ${MV.ver}) in (${sql.join(vers.map((v) => sql`(${v.areaId}::uuid, ${v.ver})`), sql`, `)})`)
      : [];
    const stateOf = new Map(states.map((s) => [s.areaId, s.state]));
    const reviewOf = new Map<string, DocView>();
    for (const v of views) if (v.row.type === 'model' && v.live && v.row.area && !reviewOf.has(v.row.area)) reviewOf.set(v.row.area, v);

    const b = await basisCtx(db, me);
    const out: HomeAreaRowDto[] = [];
    const blocked = new Set<string>(), blockedSeen: string[] = [];
    for (const a of seen) {
      const state = stateOf.get(a.id) ?? 'edit';
      const m = await this.areaModel(db, b, a.id, state, verOf.get(a.id) ?? 1);
      const liveLinks = m.reqDocs.length
        ? (await db.select({ id: D.id }).from(D).where(and(inArray(D.id, m.reqDocs), inArray(D.step, [...LIVE])))).map((r) => r.id)
        : [];
      const seeLinks = liveLinks.filter((id) => views.some((v) => v.row.id === id && canUserSeeDoc(ctx, me, v.doc)));
      if (state === 'edit' && inScope(me, a.systemCode)) for (const id of liveLinks) if (!blocked.has(id)) { blocked.add(id); if (seeLinks.includes(id)) blockedSeen.push(id); }
      const rv = reviewOf.get(a.id);
      const next = homeAreaNext({
        state: state === 'review' ? 'review' : state === 'confirmed' ? 'confirmed' : 'edit', entities: m.tables, bad: m.bad,
        linkPending: liveLinks.length > 0, linkDocs: seeLinks, docId: rv?.row.id ?? null, canEdit: canUser(ctx, me, 'model.edit', { area: a.id }),
      });
      out.push({
        id: a.id, name: a.name, system: a.sysName,
        next: next.kind === 'review'
          ? { kind: 'review', docId: next.docId, step: rv ? (rv.row.step as LineStep) : null, days: rv ? rv.days : null, late: rv?.late ?? false }
          : next.kind === 'linkWait'
            ? { kind: 'linkWait', docId: next.docId, docIds: next.docIds, step: null, days: null, late: false }
            : { kind: next.kind, docId: null, step: null, days: null, late: false },
      });
    }
    // 건수 · 첫 문서는 부른 사람이 볼 수 있는 신청만(TP5002-01 — 계약 homeGetSummary 열람 범위). 영역 linkWait 상태는 위 liveLinks(볼 수 없는 신청 포함)로 유지
    return { rows: out, linkPending: { n: blockedSeen.length, first: blockedSeen[0] ?? null } };
  }

  /** 영역의 지금 기준 사본(areaBads와 같은 순서 — 작업본 · 확정본 · 결재 중이면 제출 사본 → 안 되면 마지막 확정본) — 엔터티 수 · 미준수 수 · 연결 신청 문서 */
  private async areaModel(db: Db, b: Awaited<ReturnType<typeof basisCtx>>, areaId: string, state: string, ver: number): Promise<{ tables: number; bad: number; reqDocs: string[] }> {
    const queries: BasisQuery[] = state === 'edit' ? [{ basis: 'work' }] : state === 'confirmed' ? [{ basis: 'confirmed', ver }] : [{ basis: 'review' }, {}];
    for (const q of queries) {
      try {
        const { area, system } = await areaFor(db, b, areaId, 'model.view', '홈 업무 영역을 조회');
        const basis = await resolveBasis(db, b, area, system, q);
        const x = basis.model.extra;
        // 연결 신청 표시 — 사본 본문 extra(이전 판 · 직접 만든 사본)와 문서의 표준 표시 칸(작업본 · 사본 — model-doc 엔터티 · 속성 s · reqDoc) 둘 다
        const ents = basis.model.entities as unknown as Array<{ reqDoc?: string | null; attrs?: Array<{ s?: string | null; reqDoc?: string | null }> }>;
        const reqDocs = [...new Set([
          ...Object.values(x?.attrs ?? {}).filter((a) => a.s === 'req' && a.reqDoc).map((a) => a.reqDoc!),
          ...Object.values(x?.entities ?? {}).filter((e) => e.reqDoc).map((e) => e.reqDoc!),
          ...ents.flatMap((e) => [...(e.reqDoc ? [e.reqDoc] : []), ...(e.attrs ?? []).filter((a) => a.s === 'req' && a.reqDoc).map((a) => a.reqDoc!)]),
        ])];
        return { tables: liveTables(basis.model.entities), bad: (await complianceAt(db, system, basis)).c.bad, reqDocs };
      } catch (e) {
        if (!(e instanceof AppError) || ![403, 404].includes(e.getStatus())) throw e;
      }
    }
    return { tables: 0, bad: 0, reqDocs: [] };
  }
}
