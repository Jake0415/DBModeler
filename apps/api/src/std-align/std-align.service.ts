/**
 * 표준 맞추기(T-P2-503b) — 목록(투영 조회) · 미리보기 · 적용(→ collab 묶음 bulk) · 이름 판정 · 투영 재구축 요청.
 * 설계 §13.3: 목록만 투영을 읽고, 결정(미리보기 · 적용 · 이름 판정)은 원본(작업본 최신 + 지금 사전 · 타입 · 정책)에서 다시 계산한다.
 * 적용(§13.1 316줄 · D-055 ④ ⑤): API는 기준 비교 · 항목별 재검토(필드 단위 — 미리 알리기용)를 한 뒤 바꿀 항목만 collab bulk로 보낸다. 최종 판정 · 쓰기 · before_bulk · 감사는
 * collab 묶음 트랜잭션 하나(트랜잭션 주인 = collab). API는 DB 트랜잭션 · 풀 연결을 잡은 채 collab을 기다리지 않는다(F-422).
 * 권한: 가드(@Can) + 서비스 재검사(대상 영역 범위 · 트랜잭션 안 실행자 다시 읽기 — model-imports access 공용).
 */
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { insertAudit, markJudgeHead, readTermSigSources, schema, type DbTx } from '@neodb/db';
import {
  JUDGE_RULES_VER, STD_JUDGE_TODO, alignBasisChanged, checkpointIdOf, freezeStateOf, stdReasonOf,
  type Actor, type JudgeBasis, type StdAlignChange, type StdAlignItemKind, type StdAlignPick, type StdAlignResult, type StdAlignWizardChange, type StdAlignWizardPick, type StdAlignReviewItem, type StdJudgeCounts,
} from '@neodb/domain';
import type { BatchReviewItem } from '@neodb/model-doc';
import {
  alignAttrKey, alignAttrNow, alignAttrOwners, alignChanges, alignFkPlan, alignItemNow, alignStale, alignStaleFields, canUser, dbmsKey, judgeCounts, lookupDenyCode, stdJudge, termSigHash, wizardChanges,
  type AlignAttrRef, type AlignFkPlan, type ModelCheckModel, type PermId, type StdJudgeRow,
} from '@neodb/rules';
import type { CheckPolicy, Dbms } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail, type AppError } from '../common/errors.js';
import { MODEL_APPLY_PORT, type ModelApplyPort } from '../model-imports/apply.js';
import { areaGate, deny, notFound, recheckActor, type WriteOrigin } from '../model-imports/access.js';
import { loadActorRow, rulesCtx } from '../model-imports/plan-context.js';
import { candWordStates } from '../candidates/candidates.sql.js';
import { checkModelOf, physModelFor, runModelCheck } from '../model-versions/model-check.ctx.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import type { BulkReply } from './bulk-payload.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { docsOfSnapshots } from '../model-versions/model-versions.sql.js';
import { snapshotDocAccess } from '../model-versions/visible-doc.js';
import {
  alignTerms, basisNow, checkProposalDomains, checkWaitDocs, scopedJudgeInput, ctxOf, domainIdsByName, judgeInput, linkedDocsOf, liveVisibleDocs, loadAlignDict, loadWorkModel, loadWorkModelAt, openDocKey, openTermDocs, systemDbms, versionRow, type AlignDict, type VersionRow,
} from './context.js';
import {
  ALIGN_ACTS, DOM_BY_LAST_NAMES, JUDGE_WAKE_CHANNEL, alignFailureError, heldEntities, alignInputPicks, alignFingerprint, alignRequestKey, applyChanges, domainEstimator, basisChangedError, bulkRequest, headOf, judgeRowsNow, listRowOf, ruleOf, mergeReview, modelChangesOf,
  candOverlayName, candStOf, overlayCand, proposalOf, resolvePicks, summaryOf, wakePayload, type HeadRow, type ProjRow,
} from './std-align-calc.js';
import { areaIdOf, encodeCursor, parseApply, parseJudgeNames, parseListQuery, parsePreview, parseRebuild, parseVer, type AlignSource, type ApplyPick } from './std-align-input.js';

const JH = schema.judgeHeads, CB = schema.changeBatches, AE = schema.auditEvents, AREA = schema.areas, IB = schema.intakeBatches;
const CP = schema.ydocCheckpoints, ISSUE = schema.intakeBatchIssues;
const RR = { isolationLevel: 'repeatable read' } as const;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

interface AreaRow { id: string; systemCode: string; name: string }

@Injectable()
export class StdAlignService {
  constructor(@InjectDb() private readonly db: Db, @Optional() @Inject(MODEL_APPLY_PORT) private readonly port: ModelApplyPort | null = null) {}

  /** 대상 영역 판정 — 없는 영역(삭제 보관 · UUID 아님) 404 · 범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN */
  private async gate(actor: Actor, rawAreaId: string, pid: PermId, action: string): Promise<AreaRow> {
    const id = areaIdOf(rawAreaId);
    if (!id) {
      const d = lookupDenyCode(rulesCtx(), actor, pid, { system: '' }, false);
      throw d ? deny(d, action, pid) : notFound();
    }
    return areaGate(this.db, actor, pid, id, action);
  }

  /** 멱등 키 차지 · 재생 전 대상 범위(TP2011-01) — 담당을 잃은 사용자가 같은 키로 저장된 응답을 다시 받지 못한다 */
  async assertScope(actor: Actor, rawAreaId: string, pid: PermId, rawVer?: string): Promise<void> {
    const area = await this.gate(actor, rawAreaId, pid, '표준 맞추기 적용');
    // 재리뷰 01 — 공용 인터셉터가 저장된 응답을 서비스 전에 돌려주므로, 재생 전에도 버전 열람 판정(결재 중 = 신청자 · 결재선만, 아니면 404)
    if (rawVer !== undefined) await this.version(this.db, actor, area.id, parseVer(rawVer));
  }

  /**
   * 버전 + 열람 판정(TP2503b-01 · §13.2 · standardize.html 144 ~ 145줄) — 결재 중 버전은 그 제출 사본의 진행 중 결재 문서를 볼 수 있는 사람(신청자 · 결재선)만.
   * 602 modelVersionsList · getSnapshot과 같은 함수(visible-doc snapshotDocAccess · 지금 DB의 계정). 숨길 버전은 404 — 투영 · 가져오기 요약 · 원본을 읽기 전에 부른다.
   */
  private async version(db: Db | DbTx, actor: Actor, areaId: string, ver: number): Promise<VersionRow> {
    const v = await versionRow(db, areaId, ver);
    if (!v) throw notFound();
    if (v.state === 'review') {
      if (!v.snapshotId) throw notFound();
      const { ctx, users } = await loadRulesCtx(db);
      const docs = await docsOfSnapshots(db, [v.snapshotId]);
      if (!snapshotDocAccess(ctx, users.get(actor.id), { snapshotId: v.snapshotId, version: v, docs: docs.get(v.snapshotId) ?? [] })) throw notFound();
    }
    return v;
  }

  /** 도메인 추정기(U-14) — 그 모델의 영역 관례 + 분류어 표 도메인의 지금 사전 id */
  private async domainOf(db: Db | DbTx, model: ModelCheckModel): Promise<(name: string) => string | null> {
    const byName = await domainIdsByName(db, DOM_BY_LAST_NAMES);
    // 영역 관례는 모델을 한 번 훑어 미리 센다(F-607 — 행마다 모델 전체 속성을 훑지 않는다)
    return domainEstimator(model, byName);
  }

  /** 쓰기 · 결정 가능한 상태 — 결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE · (적용) 고정 중 409 CONFLICT_FROZEN */
  private stateGate(v: VersionRow, action: string, frozen: boolean): void {
    if (v.state === 'review') throw fail('LOCK_HELD', undefined, { detail: { state: 'review' } });
    if (v.state === 'confirmed') throw fail('CONFLICT_STATE', { action }, { detail: { state: 'confirmed' } });
    if (frozen && freezeStateOf({ frozenSeq: v.frozenSeq, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: v.freezeExpiresAt }, new Date()) === 'frozen') throw fail('CONFLICT_FROZEN', undefined, { detail: { state: 'frozen' } });
  }

  /** 지금 검수 기준 — 미리보기 · 적용은 판정 세대와 같은 스냅샷(RR 트랜잭션)에서 읽는다 */
  private policy(q: Db | DbTx): Promise<CheckPolicy> {
    return loadCheckPolicy(q);
  }

  // ---- 목록(투영)

  async list(actor: Actor, rawAreaId: string, rawVer: string, raw: Record<string, unknown>) {
    const area = await this.gate(actor, rawAreaId, 'model.view', '표준 맞추기 목록 조회');
    const ver = parseVer(rawVer);
    const q = parseListQuery(raw);
    await this.version(this.db, actor, area.id, ver);
    const [h] = await this.db.select().from(JH).where(and(eq(JH.areaId, area.id), eq(JH.ver, ver)));
    const now = await basisNow(this.db, null);
    const head = headOf((h as HeadRow | undefined) ?? null, { dict: now.dictGen, type: now.typeGen, policy: now.policyGen }, JUDGE_RULES_VER);
    const imp = q.importId ? await this.importSummary(area.id, ver, q.importId) : null;
    if (!h) return { head: { ...head, check: null }, items: [], nextCursor: null, import: imp };
    // 원본 스냅샷 — 속성 순서(ord · TP2503b-05) · 신청 연결 표시(TP2503b-03) · 도메인 영역 관례(TP2503b-06)의 근거
    const { model, body } = await loadWorkModel(this.db, area.id, ver);
    const dbms = dbmsKey(await systemDbms(this.db, area.systemCode));
    const rows = await this.projection(area.id, ver, q, model.entities.flatMap((e) => e.attrs.map((a) => a.id)));
    const more = rows.length > q.limit;
    // D-129 · MD-42 — 미등록 · 후보 단어 행은 지금 후보 상태를 겹친다(후보 등록 · 반려는 판정 세대를 올리지 않는다 — D-109 ②). 이름 묶음 조회 한 번
    //   후보 상태 칸(candSt — W-CAND · 후보에서 온 W-PEND)도 같은 조회로 채운다(W-PEND 단어 포함)
    const { states: candStates, docs: candDocs } = await candWordStates(this.db, [...new Set(rows.slice(0, q.limit).map((r) => candOverlayName(r) ?? (r.kind === 'attr' && r.code === 'W-PEND' ? r.cand : null)).filter((x): x is string => !!x))]);
    const page = rows.slice(0, q.limit).map((r) => overlayCand(r, candStates));
    // 제안 — 그 쪽 이름 · 연결 용어만 사전에서 읽는다(단어 전부 · 같은 이름 용어 = loadStdJudgeInput 범위)
    const names = [...new Set(page.map((r) => r.name).filter(Boolean))];
    const ji = await judgeInput(this.db, { entities: [{ id: '_', name: '', phys: '', desc: '', attrs: names.map((n, i) => ({ id: `_${i}`, name: n, phys: '', type: null, len: null, scale: null, pk: false, nn: false, desc: '' })) }], relations: [] } as unknown as ModelCheckModel);
    const terms = await alignTerms(this.db, names, [...new Set(page.map((r) => r.termId).filter((x): x is string => !!x))]);
    const ctx = ctxOf(ji);
    const domainOf = await this.domainOf(this.db, model);
    const policy = await this.policy(this.db);
    const items = page.map((r) => listRowOf(r, proposalOf(r, terms, ctx, domainOf), model.extra, { rule: ruleOf(r, policy, dbms) }));
    // F-610 — wait_term 행에 진행 중 용어 신청 문서 id(속성 = 제안 이름, 없으면 지금 이름 · 엔터티 = 지금 이름 — checkWaitDocs와 같은 이름)
    const waitKey = (i: (typeof items)[number]) => i.kind === 'entity'
      ? { kind: 'entity-term' as const, name: i.name } : { kind: 'term' as const, name: i.proposal?.name || i.name };
    const waits = items.filter((i) => i.actions.includes('wait_term'));
    const pends = items.filter((i) => i.code === 'W-PEND' && i.cand).map((i) => ({ kind: 'word' as const, name: i.cand! }));
    const docs = await openTermDocs(this.db, { actor, system: area.systemCode }, [...waits.map(waitKey), ...pends]);
    // F-740(BH-standardize-015) — 이미 신청에 연결된 행(st req · 처리 없음, 신청자 자기 행)은 연결 문서(reqDoc)가 진행 중이고 호출자가 볼 수 있으면 그 문서(목업 standardize.html 166 ~ 169 wait = d.id)
    const reqDocOf = (i: (typeof items)[number]) => (i.kind === 'entity' ? model.extra?.entities?.[i.itemId]?.reqDoc : model.extra?.attrs?.[i.itemId]?.reqDoc) || null;
    const linkedAll = items.filter((i) => i.st === 'req' && !i.actions.includes('wait_term') && reqDocOf(i));
    // 그 문서가 행과 같은 이름 · 종류의 반려 안 된 추가 항목을 품어야 연결(D-057 §2 — rules stdJudge 연결 판정 그대로, TPG6F19-03)
    const isLinked = await this.liveLinks(model, dbms, linkedAll.filter((i) => i.kind === 'entity').map((i) => i.itemId), linkedAll.filter((i) => i.kind !== 'entity').map((i) => i.itemId));
    const linked = linkedAll.filter((i) => isLinked.has(`${i.kind === 'entity' ? 'e' : 'a'}:${i.itemId}`));
    const live = await liveVisibleDocs(this.db, actor, linked.map((i) => reqDocOf(i)!));
    const linkedIds = new Set(linked.map((i) => `${i.kind}:${i.itemId}`));
    const withDoc = items.map((i) => {
      if (!i.actions.includes('wait_term')) {
        const own = i.st === 'req' && linkedIds.has(`${i.kind}:${i.itemId}`) ? reqDocOf(i) : null;
        return own && live.has(own) ? { ...i, doc: own } : i;
      }
      const k = waitKey(i);
      const doc = docs.get(openDocKey(k.kind, k.name));
      return doc ? { ...i, doc } : i;
    });
    // F-948 — 행의 신청 문서 번호(볼 수 있는 것만): 신청 중 = 위 doc · 승인 대기 단어 = 그 단어의 진행 중 신청 · 반려/회수 · 승인 완료 = 연결 문서(끝난 문서 포함)
    const endedOf = (i: (typeof items)[number]) => (i.code === 'T-ENDED' || i.code === 'T-DONE' ? reqDocOf(i) : null);
    const ended = await liveVisibleDocs(this.db, actor, items.map(endedOf).filter((x): x is string => !!x), { ended: true });
    // 후보 상태(W-CAND) — 후보 큐 조회와 같은 권한(dict.view)일 때만. 상태 이름뿐이고 발생 위치 · 신청 번호는 싣지 않는다
    //   W-PEND는 후보가 신청 전환 중일 때만(화면 ‘· 후보’ 표지 — 일반 승인 대기와 구별). 발생 위치가 다른 영역에만 있어도 이름으로 찾은 후보(위 candStates — 요청당 한 번)
    const viewCand = canUser(rulesCtx(), actor, 'dict.view');
    // TP4002-R11 — 후보에서 온 W-PEND의 신청 문서 = 후보에 연결된 문서(정규화한 이름으로 연결되므로 신청 항목 원문 이름으로 찾지 않는다). 진행 중 · 볼 수 있는 것만(계약 562)
    const pendCand = withDoc.filter((i) => i.code === 'W-PEND' && i.cand && candDocs.has(i.cand));
    const candLive = await liveVisibleDocs(this.db, actor, pendCand.flatMap((i) => candDocs.get(i.cand!)!));
    const pendDocOf = (cand: string): string | null => {
      const linked = candDocs.get(cand);
      return linked ? (linked.find((d) => candLive.has(d)) ?? null) : (docs.get(openDocKey('word', cand)) ?? null);
    };
    const out = withDoc.map((i) => {
      const e = endedOf(i);
      const docId = i.code === 'T-WAIT' ? (('doc' in i ? i.doc : undefined) ?? null) : i.code === 'W-PEND' && i.cand ? pendDocOf(i.cand) : e && ended.has(e) ? e : null;
      return { ...i, docId, candSt: viewCand && i.cand ? candStOf(i.code, candStates.get(i.cand)) : null };
    });
    // F-637 ⑤ 진행 띠 — 이 작업본의 모델 검증 막음 · 경고 수(확정 신청과 같은 변환 checkModelOf · 같은 검사 — 목록용 모델에는 관계의 개수 · 필수가 없다). 사전을 읽지 못하면 null
    const run = await runModelCheck(this.db, checkModelOf(body), policy, dbms, { areaId: area.id, phys: await physModelFor(this.db, area.id, body) });
    const check = run.result.stdJudged ? { block: run.result.block, warn: run.result.warn } : null;
    return { head: { ...head, check }, items: out, nextCursor: more ? encodeCursor(q.offset + q.limit) : null, import: imp };
  }

  /**
   * 신청 연결이 진행 중으로 확인되는 행(키 `e:<엔터티 id>` · `a:<속성 id>`) — rules stdJudge의 연결 판정(linkState — D-057 §2)을 그대로 거친다:
   * 연결 문서(reqDoc)에 행과 같은 이름 · 종류(엔터티 = entity-term, 속성 = term)의 추가 항목이 있고 모두 반려가 아니며 문서가 진행 중이면 T-WAIT.
   * 시스템 DBMS는 투영(worker judge context)과 같게 넘긴다(TPG6F19-R1-01 — 빠지면 Oracle 예약어 검사로 P-RULE이 되어 연결이 빠짐).
   * 사전 단어 · 열린 신청은 비워서 넘긴다 — 연결이 아닌 T-WAIT(같은 이름의 다른 신청)가 섞이지 않게. 대상 행이 든 엔터티만 판정한다.
   */
  private async liveLinks(model: ModelCheckModel, dbms: Dbms, entIds: readonly string[], attrIds: readonly string[]): Promise<Set<string>> {
    if (!entIds.length && !attrIds.length) return new Set();
    const es = new Set(entIds), as = new Set(attrIds);
    const sub = { ...model, entities: model.entities.filter((e) => es.has(e.id) || e.attrs.some((a) => as.has(a.id))) } as ModelCheckModel;
    // 연결 문서만 읽는다(F-749 R1-03 — 사전 단어 · 열린 신청 · 후보는 이 판정에 쓰지 않는다)
    const docs = await linkedDocsOf(this.db, sub);
    const rows = stdJudge(sub, { entries: [], open: [] }, { policy: await this.policy(this.db), dbms, docs });
    return new Set(rows.filter((r) => r.code === 'T-WAIT').map((r) => (r.entRow ? `e:${r.e}` : `a:${r.ai}`)));
  }

  /**
   * 투영 행 — 엔터티 행(판정 있는 것) + 속성 행. 정렬 = 엔터티 이름 · 엔터티 행 먼저 · 속성 순서(TP2503b-05 — 투영에 순서 칸이 없어 원본 스냅샷의 속성 순서 attrOrder로,
   * 페이지를 자르기 전에 DB에서). 원본에 없는 속성(투영이 늦은 경우)은 그 엔터티 끝에 안정 id 순.
   */
  private async projection(areaId: string, ver: number, q: ReturnType<typeof parseListQuery>, attrOrder: readonly string[]): Promise<ProjRow[]> {
    const conds = [sql`true`];
    if (q.st === 'todo') conds.push(sql`x.st = any(${sql.param([...STD_JUDGE_TODO])}::text[])`);
    else if (q.st) conds.push(sql`x.st = ${q.st}`);
    if (q.entityId) conds.push(sql`x.ent_id = ${q.entityId}`);
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conds.push(sql`(x.name ilike ${like} or x.phys ilike ${like})`);
    }
    const r = await this.db.execute(sql`
      select * from (
        select 'entity' as kind, e.item_id, e.item_id as ent_id, e.name as ent_name, e.name, e.phys, null::text as t, null::int as len, null::int as scale,
          null::text as domain_id, e.term_id, e.st, e.code, e.reason, null::text as cand, null::text as s, false as gone, null::text as xt, e.sig, 0 as ord
        from model.entity_idx e where e.area_id = ${areaId} and e.ver = ${ver} and e.st is not null
        union all
        select 'attr', a.item_id, a.ent_id, coalesce(e.name, ''), a.name, a.phys, a.t, a.len, a.scale, a.domain_id, a.term_id, a.st, a.code, a.reason, a.cand, a.s, a.gone, a.xt, a.sig, 1
        from model.attr_idx a left join model.entity_idx e on e.area_id = a.area_id and e.ver = a.ver and e.item_id = a.ent_id
        where a.area_id = ${areaId} and a.ver = ${ver}
      ) x where ${sql.join(conds, sql` and `)}
      order by x.ent_name, x.ent_id, x.ord, coalesce(array_position(${sql.param([...attrOrder])}::text[], x.item_id), 2147483647), x.item_id
      limit ${q.limit + 1} offset ${q.offset}`);
    return rowsOf<Record<string, unknown>>(r).map((x) => ({
      kind: x.kind as ProjRow['kind'], itemId: String(x.item_id), entityId: String(x.ent_id), entityName: String(x.ent_name ?? ''), name: String(x.name ?? ''), phys: String(x.phys ?? ''),
      t: (x.t as string | null) ?? null, len: x.len === null ? null : Number(x.len), scale: x.scale === null ? null : Number(x.scale),
      domainId: (x.domain_id as string | null) ?? null, termId: (x.term_id as string | null) ?? null, st: x.st as ProjRow['st'], code: x.code as ProjRow['code'],
      reason: (x.reason as ProjRow['reason']) ?? null, cand: (x.cand as string | null) ?? null, s: (x.s as ProjRow['s']) ?? null, gone: x.gone === true, xt: (x.xt as string | null) ?? null, sig: (x.sig as string | null) ?? null,
    }));
  }

  /**
   * 가져오기 요약(목업 118 ~ 123줄 진입 문구) — id = 가져오기(model_imports = intake.batches) id(완료 화면 링크 &imp=<id> · GET /model-imports/{id}와 같은 id — T-P2-505b 버그 1).
   * 그 가져오기를 적용한 변경 묶음(change_batch_id)으로 센다. 그 영역의 가져오기가 아니거나 · 적용 전이거나 · 묶음이 그 영역 · 버전의 import_excel · import_ddl이 아니면 null(존재 숨김).
   * 행은 거르지 않는다(D-055 ⑦)
   */
  private async importSummary(areaId: string, ver: number, id: string) {
    const [ib] = await this.db.select({ areaId: IB.areaId, changeBatchId: IB.changeBatchId }).from(IB).where(eq(IB.id, id));
    if (!ib || ib.areaId !== areaId || !ib.changeBatchId) return null;
    const [cb] = await this.db.select({ id: CB.id, kind: CB.kind, at: CB.at, createdIds: CB.createdIds, areaId: CB.areaId, ver: CB.ver }).from(CB).where(eq(CB.id, ib.changeBatchId));
    if (!cb || cb.areaId !== areaId || cb.ver !== ver || (cb.kind !== 'import_excel' && cb.kind !== 'import_ddl' && cb.kind !== 'import_dbcat')) return null;
    const created = new Set(cb.createdIds ?? []);
    // 만든 id 가운데 엔터티(그 영역 · 버전 투영 엔터티 행 · 작업본) — 투영에 없는 id는 작업본 문서로 센다
    const { model } = await loadWorkModel(this.db, areaId, ver);
    let tables = 0, cols = 0;
    for (const e of model.entities) {
      if (created.has(e.id)) tables++;
      for (const a of e.attrs) if (created.has(a.id)) cols++;
    }
    // 경고 n(F-635 · 목업 121줄) — 그 가져오기 문제 중 lv warn 수
    const [w] = await this.db.select({ n: sql<number>`count(*)::int` }).from(ISSUE).where(and(eq(ISSUE.batchId, id), eq(ISSUE.lv, 'warn')));
    return { id, src: cb.kind === 'import_excel' ? ('excel' as const) : ('ddl' as const), tables, cols, warnings: Number(w?.n ?? 0), at: cb.at.toISOString() };
  }

  // ---- 미리보기 · 적용 공통(원본에서 다시 계산)

  private async judge(q: DbTx, model: ModelCheckModel, j: Awaited<ReturnType<typeof judgeInput>>, dbms: Dbms) {
    return judgeRowsNow(model, j, { policy: await this.policy(q), dbms });
  }

  /** 판정 입력 — 용어 자동분석은 그 분석과 같은 범위(다른 시스템 전용 항목 제외)로 본다 */
  private inputFor(source: AlignSource, tx: DbTx, model: ModelCheckModel, area: AreaRow) {
    return source === 'wizard' ? scopedJudgeInput(tx, model, area.systemCode) : judgeInput(tx, model, area.systemCode);
  }

  /** 고른 행에 적힌 신청 문서 · 제안 도메인 중 호출자 · 이 시스템이 쓸 수 없는 것을 뺀다 */
  private async checkPicks<P extends StdAlignWizardPick>(tx: DbTx, actor: Actor, model: ModelCheckModel, picks: readonly P[], area: AreaRow): Promise<P[]> {
    return checkProposalDomains(tx, await checkWaitDocs(tx, model, picks, { actor, system: area.systemCode }), area.systemCode);
  }

  async preview(actor: Actor, rawAreaId: string, rawVer: string, body: unknown, origin: WriteOrigin) {
    const area = await this.gate(actor, rawAreaId, 'model.edit', '표준 맞추기 미리보기');
    const ver = parseVer(rawVer);
    const { source, picks } = parsePreview(body);
    const dbms = dbmsKey(await systemDbms(this.db, area.systemCode));
    return this.db.transaction(async (tx) => {
      await recheckActor(tx, actor, origin, [{ pid: 'model.edit', system: area.systemCode }]);
      this.stateGate(await this.version(tx, actor, area.id, ver), '미리보기', false);
      const { model, seq } = await loadWorkModel(tx, area.id, ver);
      const basis = await basisNow(tx, seq);
      // F-1212 — 대상 엔터티를 먼저 정한다(entityId 없는 옛 고름의 속성 id가 겹치면 409 — 첫 번째를 고르지 않음)
      const resolved = resolvePicks(model, picks, '표준 맞추기 미리보기');
      const rows = await this.judge(tx, model, await this.inputFor(source, tx, model, area), dbms);
      const checked = await this.checkPicks(tx, actor, model, resolved, area);
      const picked = changesOf(source, rows, model, await loadAlignDict(tx, model, checked, area.systemCode, dbms, source === 'wizard'), alignInputPicks(checked));
      // F-052 — 다시 연결로 타입 · 도메인이 바뀌는 키의 자식 FK도 영향 목록에 함께(고른 행 뒤에 붙는다). 부모끼리 목표가 갈리는 자식은 바꾸지 않고 재검토로
      const fk = alignFkPlan(model, forFk(picked));
      const changes = [...picked, ...fk.changes];
      const after = applyChanges(model, changes);
      const ja = await this.inputFor(source, tx, after, area);
      const left = judgeCounts(await this.judge(tx, after, ja, dbms)).left;
      const review: StdAlignReviewItem[] = changes.filter((c) => c.skip === 'gone').map((c) => ({ itemId: c.itemId, kind: c.kind, entityId: c.entityId, why: 'gone' as const }));
      for (const r of fk.review) review.push({ itemId: r.itemId, kind: 'attr', entityId: r.entityId, why: 'changed' });
      return { basis, changes, summary: summaryOf(changes, resolved, left), review };
    }, RR);
  }

  async apply(actor: Actor, rawAreaId: string, rawVer: string, idemKey: string, body: unknown, origin: WriteOrigin): Promise<StdAlignResult> {
    const area = await this.gate(actor, rawAreaId, 'model.edit', '표준 맞추기 적용');
    const ver = parseVer(rawVer);
    const { source, basis: was, picks, wasGap } = parseApply(body);
    const dbms = dbmsKey(await systemDbms(this.db, area.systemCode));
    // TP2503b-02 — 공용 멱등 기록이 없는 재시도(결과 불명 뒤 409로 키가 풀림)도 원본을 다시 계산하기 전에 기존 커밋 · 지문을 견준다
    // F-750 — 쓰기 칸(WRITES)이 늘기 전 판에서 끝난 요청의 재시도(was에 새 칸 없음)도 비교 칸 검사(400)보다 먼저 기존 결과를 찾는다
    const fp = alignFingerprint(was, picks, source);
    const prior = await this.committed(alignRequestKey(area.id, ver, actor.id, idemKey));
    if (prior) {
      await this.version(this.db, actor, area.id, ver);
      if (prior.fp !== fp) throw fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });
      return this.resultOf(prior, prior.apiReview, prior.n, area, ver, dbms);
    }
    if (wasGap) throw wasGap;
    type Out = { kind: 'done'; result: StdAlignResult } | { kind: 'send'; review: StdAlignReviewItem[]; n: number; req: ReturnType<typeof bulkRequest> };
    // 트랜잭션 A — 재검사 · 기준 비교 · 항목별 재검토 · 바꿀 항목 계산. 커밋한 뒤 collab을 부른다(F-422)
    const out = await this.db.transaction(async (tx): Promise<Out> => {
      await recheckActor(tx, actor, origin, [{ pid: 'model.edit', system: area.systemCode }]);
      this.stateGate(await this.version(tx, actor, area.id, ver), '적용', true);
      const { model, seq } = await loadWorkModel(tx, area.id, ver);
      const now = await basisNow(tx, seq);
      const changed = alignBasisChanged(was, now);
      if (changed.length) throw basisChangedError(changed, now);
      // F-1212 — 대상 엔터티를 먼저 정한다(겹치는 옛 고름은 409 — collab에 보내지 않음). TP6G7A2-05 — entityId 없는 옛 고름은 미리보기 순번(srcSeq)의
      // 작업본에서 소유 엔터티를 정한다: 그사이 그 엔터티의 속성이 지워지고 다른 엔터티에 같은 id가 생겨도 그쪽을 바꾸지 않는다(정한 엔터티에 없으면 재검토 gone)
      const old = picks.some((p) => p.kind === 'attr' && p.entityId === undefined);
      const then = old && was.srcSeq !== null && was.srcSeq < seq ? await loadWorkModelAt(tx, area.id, ver, was.srcSeq) : model;
      const { review, keep: kept } = reviewPicks(model, resolvePicks(then, picks, '표준 맞추기 적용'));
      const keep = await this.checkPicks(tx, actor, model, kept, area);
      const ji = await this.inputFor(source, tx, model, area);
      const rows = await this.judge(tx, model, ji, dbms);
      const picked = changesOf(source, rows, model, await loadAlignDict(tx, model, keep, area.systemCode, dbms, source === 'wizard'), alignInputPicks(keep));
      const fk = await this.fkChanges(tx, area.id, ver, model, seq, was.srcSeq, picked, review);
      const mc = modelChangesOf([...fk.picked, ...fk.changes]);
      if (!mc.length) return { kind: 'done', result: { changeBatchId: null, seqFrom: null, seqTo: null, checkpointId: null, applied: 0, review, counts: judgeCounts(rows) } };
      // 자식 FK 변경은 요청 pick이 없다 — 방금 읽은 최신본의 값(c.was)을 collab이 다시 견준다
      const fkSet = new Set<StdAlignWizardChange>(fk.changes);
      const wasBy = new Map(keep.map((p) => [`${p.kind}:${p.entityId ?? ''}:${p.itemId}`, p.was]));
      // T-P6-302c · D-188 4항 보정 — 용어를 쓰는 항목의 참조 서명을 같은 트랜잭션에서 한 번에 계산(collab은 받은 값을 쓴다)
      // 수정 1(TP6302c-02): 같은 용어를 다시 적용하면 term 칸이 바뀌지 않아 fields에 없다 — apply_term · relink는 지금 연결 용어로 서명을 다시 만든다
      const termOf = (c: StdAlignWizardChange): string | null => {
        if ((c.action !== 'apply_term' && c.action !== 'relink') || 'term' in c.fields) return null;
        const t = alignItemNow(model, c.kind, c.itemId, c.kind === 'attr' ? c.entityId : undefined)?.term;
        return typeof t === 'string' && t ? t : null;
      };
      const termIds = mc.flatMap((c) => { const t = 'term' in c.fields ? c.fields.term?.after : termOf(c); return typeof t === 'string' && t ? [t] : []; });
      const sigs = new Map((await readTermSigSources(tx, termIds)).map((s) => [s.term.id, termSigHash(s)]));
      const req = bulkRequest({ areaId: area.id, ver, areaName: area.name, sysCode: area.systemCode, idemKey, actor, origin, basis: was, changes: mc, wasOf: (c) => (fkSet.has(c) ? c.was : wasBy.get(`${c.kind}:${c.entityId}:${c.itemId}`) ?? {}), needs: fk.needs, fp, review, source, sigs, termOf });
      return { kind: 'send', review, n: mc.length, req };
    }, RR);
    if (out.kind === 'done') return out.result;
    if (!this.port) throw fail('CONFLICT_STATE', { action: '적용' }, { detail: { reason: 'collab_apply_pending' } });
    const o = await this.port.send(area.id, ver, out.req);
    let res: Committed;
    if (o.kind === 'ok') {
      const r = o.reply as BulkReply;
      res = { changeBatchId: r.changeBatchId, seqFrom: r.seqFrom, seqTo: r.seqTo, applied: r.applied ?? null, review: r.review ?? [], fp, apiReview: out.review, n: out.n, ents: null };
    } else if (o.kind === 'unknown') {
      // 결과 불명(시간 초과 · 연결 끊김 · 503) — 그 요청의 감사 행(collab 묶음 트랜잭션이 같이 커밋)이 있으면 커밋된 것
      const done = await this.committed(out.req.requestKey);
      if (!done) throw fail('CONFLICT_STATE', { action: '적용' }, { detail: { reason: 'collab_unavailable' } });
      // 재리뷰 02 — 찾은 커밋이 같은 키의 다른 본문(사전 조회 직후 커밋된 첫 요청)일 수 있다: 지문이 다르면 409
      if (done.fp !== fp) throw fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });
      res = done;
    } else {
      throw await this.failure(o.status, o.failure, was, area.id, ver);
    }
    return this.resultOf(res, out.review, out.n, area, ver, dbms, out.req.payload.items);
  }

  /**
   * 적용에 더할 자식 FK 변경(F-052) — 미리보기 기준 순번(srcSeq)의 작업본과 지금을 견준다(§13.1). review에는 남기는 것을 더한다.
   *  ① 전파 경로(FK 연결 · 부모끼리의 충돌)가 미리보기와 다르면 그 부모 묶음 전체(다시 연결한 부모 + 자식들)를 재검토로 — picked에서도 뺀다.
   *  ② 경로가 같으면 자식 값을 같은 비교 필드로 견줘 그사이 바뀐 자식(바뀐 필드와 함께)과 그 아래만 재검토로. 요청에서 이미 재검토로 빠진 자식도 같다.
   *  ③ 부모끼리 목표가 갈리는 자식과 그 아래는 재검토로.
   */
  private async fkChanges(
    tx: DbTx, areaId: string, ver: number, model: ModelCheckModel, seq: number, srcSeq: number | null, chosen: readonly StdAlignWizardChange[], review: StdAlignReviewItem[],
  ): Promise<{ picked: StdAlignWizardChange[]; changes: StdAlignChange[]; needs: AlignFkPlan['needs'] }> {
    const all = forFk(chosen);
    const first = alignFkPlan(model, all);
    if (!first.groups.size) return { picked: [...all], changes: [], needs: first.needs };
    const then = srcSeq === null || srcSeq >= seq ? model : await loadWorkModelAt(tx, areaId, ver, srcSeq);
    // F-1207 · F-1212 — 보류 · 재검토 목록은 (엔터티, 속성) 짝으로 본다(속성 id는 엔터티 안에서만 고유 — D-057). 요청 재검토 항목은 entityId를 갖는다 —
    // 엔터티를 모르는 항목('' — entityId 없는 옛 고름의 사라진 속성)만 그 속성 id 전부를 보류한다
    const attrs = review.filter((r) => r.kind === 'attr');
    const heldIds = new Set(attrs.filter((r) => !r.entityId).map((r) => r.itemId));
    const heldAt = new Set(attrs.filter((r) => r.entityId).map((r) => alignAttrKey(r)));
    const listed = new Set(heldAt);
    const isHeld = (r: AlignAttrRef) => heldIds.has(r.itemId) || heldAt.has(alignAttrKey(r));
    const leave = (r: AlignAttrRef, fields?: StdAlignReviewItem['fields']) => {
      const k = alignAttrKey(r);
      heldAt.add(k);
      if (listed.has(k)) return;
      listed.add(k);
      review.push({ itemId: r.itemId, kind: 'attr', entityId: r.entityId, why: 'changed', ...(fields ? { fields } : {}) });
    };
    const before = alignFkPlan(then, all).groups;
    const moved = new Set([...first.groups].filter(([k, x]) => before.get(k)?.sig !== x.sig).map(([k]) => k));
    const picked = all.filter((c) => !(c.kind === 'attr' && moved.has(alignAttrKey(c))));
    for (const c of all) {
      if (c.kind !== 'attr' || !moved.has(alignAttrKey(c))) continue;
      leave(c);
      // 지금 경로 + 미리보기 경로의 자식 모두(그사이 지운 것은 뺀다)
      const k = alignAttrKey(c);
      for (const m of [...first.groups.get(k)!.members, ...(before.get(k)?.members ?? [])]) if (alignAttrNow(model, m)) leave(m);
    }
    for (const c of alignFkPlan(model, picked).changes) {
      const seen = alignAttrNow(then, c);
      const fields = seen ? alignStaleFields(Object.fromEntries(Object.keys(c.was).map((k) => [k, seen[k as keyof typeof seen] ?? null])), c.was) : undefined;
      if (!fields || Object.keys(fields).length) leave(c, fields);
    }
    const plan = alignFkPlan(model, picked, isHeld);
    for (const r of plan.review) leave(r);
    return { picked, changes: plan.changes, needs: plan.needs };
  }

  /**
   * 적용 커밋 뒤 · 응답 전(T-P2-505b 버그 4 — 계약 StdAlignHead.stale) — 머리가 적용 전 원본(작업본 src_seq < 묶음 seqTo, seqTo를 모르면 그대로 적용 전으로 봄)이면
   * stale로 표시하고 502를 깨운다(한 트랜잭션 — 깨우기는 커밋 때 전달). 재판정이 끝나기 전 목록은 ‘판정 갱신 중’이 되고 적용 전 수를 fresh로 주지 않는다.
   * 머리 행을 FOR UPDATE로 잡아 그 사이 502가 이미 새 원본으로 다시 지은 머리(src_seq ≥ seqTo)는 건드리지 않는다. 표시는 머리 기준 그대로(markJudgeHead — 기준은 올리지 않음).
   * 잠금 순서는 502와 같게 버전 FOR SHARE → 머리 FOR UPDATE(TP2505b-03 — 머리 → 버전이면 버전 삭제(머리 연쇄 삭제)와 교착할 수 있다 · worker notify.ts).
   * 적용 성공 응답의 모든 경로(새 커밋 · 결과 불명 뒤 커밋 확인 · 같은 키 재시도가 찾은 늦은 커밋)가 resultOf → 이 함수를 지난다(TP2505b-01).
   */
  private async markApplied(areaId: string, ver: number, seqTo: number | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [v] = rowsOf<{ ok: number }>(await tx.execute(sql`select 1 as ok from model.model_versions where area_id = ${areaId} and ver = ${ver} for share`));
      const [h] = !v ? [] : await tx.select().from(JH).where(and(eq(JH.areaId, areaId), eq(JH.ver, ver))).for('update');
      const behind = !!h && h.srcKind === 'work' && (seqTo === null || h.srcSeq === null || h.srcSeq < seqTo);
      if (h && behind && h.state !== 'stale' && h.state !== 'building') {
        await markJudgeHead(tx, areaId, ver, {
          basis: { srcKind: h.srcKind, srcSeq: h.srcSeq, snapHash: h.snapHash, gens: { dict: h.dictGen, type: h.typeGen, policy: h.policyGen }, rulesVer: h.rulesVer },
          state: 'stale',
        });
      }
      await tx.execute(sql`select pg_notify(${JUDGE_WAKE_CHANNEL}, ${wakePayload(areaId, ver)})`);
    });
  }

  /** 적용 응답 — API 재검토 + collab 재검토 · 적용 수(collab 값, 없으면 보낸 수 - collab 재검토) · 다시 판정한 counts */
  private async resultOf(
    res: Committed, apiReview: readonly StdAlignReviewItem[], n: number, area: AreaRow, ver: number, dbms: Dbms, sent?: readonly { kind: string; itemId: string; entityId: string }[],
  ): Promise<StdAlignResult> {
    await this.markApplied(area.id, ver, res.seqTo);
    // F-1212 · TP6G7A2-04 — collab 재검토 항목(속성 id만)의 엔터티: 그 id로 보낸 엔터티(이번에 보낸 항목 · 재응답은 감사 after.ents — 같은 근거).
    // 같은 id를 둘 이상에 보냈으면 묶음 직전 · 직후 작업본에서 collab이 쓰지 않은 엔터티만(heldEntities — 같은 묶음이면 늘 같은 답).
    // ents가 없는 옛 감사 행만 예전대로 지금 작업본에서 그 속성 id를 가진 엔터티들
    let entsOf: (kind: StdAlignItemKind, id: string) => readonly string[] = () => [];
    const attrIds = [...new Set(res.review.filter((r) => r.kind === 'attr').map((r) => r.id))];
    if (attrIds.length) {
      const by = new Map<string, string[]>();
      const pairs: Array<[string, string]> = sent
        ? sent.filter((x) => x.kind === 'attr').map((x) => [x.itemId, x.entityId])
        : Object.entries(res.ents ?? {}).flatMap(([id, es]) => es.map((e): [string, string] => [id, e]));
      for (const [id, e] of pairs) by.set(id, [...new Set([...(by.get(id) ?? []), e])]);
      if (sent || res.ents) {
        const multi = attrIds.some((id) => (by.get(id)?.length ?? 0) > 1);
        const at = multi && res.seqFrom !== null && res.seqTo !== null && res.seqFrom > 1
          ? [await loadWorkModelAt(this.db, area.id, ver, res.seqFrom - 1), await loadWorkModelAt(this.db, area.id, ver, res.seqTo)] as const : null;
        const held = new Map(attrIds.map((id) => [id, heldEntities(by.get(id) ?? [], id, at?.[0] ?? null, at?.[1] ?? null)]));
        entsOf = (kind, id) => (kind === 'attr' ? held.get(id) ?? [] : []);
      } else {
        const { model } = await loadWorkModel(this.db, area.id, ver);
        entsOf = (_kind, id) => alignAttrOwners(model, id);
      }
    }
    const review = mergeReview(apiReview, res.review, entsOf);
    const applied = res.applied ?? Math.max(0, n - (review.length - apiReview.length));
    // TPCB1-02 — 최종 적용 0건(collab이 모두 재검토로 돌림)이면 되돌릴 것이 없다: collab이 before_bulk를 남겨도 null(계약 StdAlignResult)
    return {
      changeBatchId: res.changeBatchId, seqFrom: res.seqFrom, seqTo: res.seqTo, checkpointId: applied > 0 ? await this.checkpointOf(area.id, ver, res.seqFrom) : null,
      applied, review, counts: await this.countsNow(area, ver, dbms),
    };
  }

  /**
   * 묶음 적용 직전 시점 id(F-608) — collab bulk는 묶음 트랜잭션에서 묶음 직전 순번(seqFrom - 1)에 before_bulk 시점을 남긴다(collab batch/tx.ts · run.ts cpSeq = seq - 1).
   * 응답에 시점 id가 없어 그 행이 실제로 있는지 확인하고 id(checkpointIdOf — 시점 목록 · 되돌리기 API와 같은 꼴)를 만든다. 순번을 모르거나 행이 없으면 null
   */
  private async checkpointOf(areaId: string, ver: number, seqFrom: number | null): Promise<string | null> {
    if (seqFrom === null || seqFrom < 1) return null;
    const [cp] = await this.db.select({ seq: CP.seq }).from(CP)
      .where(and(eq(CP.areaId, areaId), eq(CP.ver, ver), eq(CP.seq, seqFrom - 1), eq(CP.kind, 'before_bulk')));
    return cp ? checkpointIdOf(cp.seq, 'before_bulk') : null;
  }

  /** collab 실패 대응 — stale은 지금 기준을 다시 읽어 ALIGN_BASIS_CHANGED(세대가 그대로면 CONFLICT_STATE collab_stale) */
  private async failure(status: number, f: Parameters<typeof alignFailureError>[1], was: JudgeBasis, areaId: string, ver: number): Promise<AppError> {
    if (f?.code === 'stale') {
      const { seq } = await loadWorkModel(this.db, areaId, ver);
      const now = await basisNow(this.db, seq);
      const changed = alignBasisChanged(was, now);
      if (changed.length) return basisChangedError(changed, now);
    }
    return alignFailureError(status, f);
  }

  /**
   * 결과 불명 뒤 커밋 확인 — 멱등 근거 model.change_batches.request_key(406k 0015 · collab tx.ts가 씀)가 먼저, 그 행이 없으면 같은 requestKey의 감사 행
   * (collab 묶음 트랜잭션이 같이 커밋 — after: changeBatchId · seqFrom · seqTo). applied · review는 감사 after(503c — D-055 ⑥)에서. 둘 다 없으면 null(커밋 안 됨).
   */
  async committed(requestKey: string): Promise<Committed | null> {
    const [cb] = await this.db.select({ id: CB.id, seqFrom: CB.seqFrom, seqTo: CB.seqTo }).from(CB).where(eq(CB.requestKey, requestKey));
    const [a] = await this.db.select({ after: AE.after }).from(AE)
      .where(and(inArray(AE.act, Object.values(ALIGN_ACTS)), sql`${AE.after}->>'requestKey' = ${requestKey}`)).orderBy(desc(AE.at)).limit(1);
    const after = (a?.after ?? {}) as Record<string, unknown>;
    if (!cb && typeof after.changeBatchId !== 'string') return null;
    const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
    const review = Array.isArray(after.review) ? (after.review as Array<Record<string, unknown>>).flatMap((r): BatchReviewItem[] => {
      const id = typeof r.id === 'string' ? r.id : typeof r.itemId === 'string' ? r.itemId : null;
      return id && (r.kind === 'entity' || r.kind === 'attr') && (r.why === 'changed' || r.why === 'gone') ? [{ id, kind: r.kind, why: r.why }] : [];
    }) : [];
    // API가 남긴 지문 · 재검토 · 보낸 수(감사 after — collab이 그대로 합쳐 씀)
    const apiReview = Array.isArray(after.apiReview) ? (after.apiReview as StdAlignReviewItem[]).filter((r) => typeof r?.itemId === 'string') : [];
    // F-1212 · TP6G7A2-04 — 보낸 속성 id → 엔터티들(문자열 배열만 — 옛 행 · 형식이 틀리면 null)
    const rawEnts = after.ents;
    const ents = rawEnts && typeof rawEnts === 'object' && !Array.isArray(rawEnts)
      ? Object.fromEntries(Object.entries(rawEnts as Record<string, unknown>).map(([id, es]) => [id, Array.isArray(es) ? es.filter((e): e is string => typeof e === 'string') : []]))
      : null;
    const extra = { fp: typeof after.fp === 'string' ? after.fp : null, apiReview, n: num(after.n) ?? 0, ents };
    if (cb) return { changeBatchId: cb.id, seqFrom: cb.seqFrom, seqTo: cb.seqTo, applied: num(after.applied), review, ...extra };
    return { changeBatchId: after.changeBatchId as string, seqFrom: num(after.seqFrom), seqTo: num(after.seqTo), applied: num(after.applied), review, ...extra };
  }

  /** 적용 뒤 다시 판정한 상태별 수 — 새로 읽은 작업본(투영 아님) */
  private async countsNow(area: AreaRow, ver: number, dbms: Dbms): Promise<StdJudgeCounts> {
    return this.db.transaction(async (tx) => {
      const { model } = await loadWorkModel(tx, area.id, ver);
      const j = await judgeInput(tx, model, area.systemCode);
      return judgeCounts(await this.judge(tx, model, j, dbms));
    }, RR);
  }

  // ---- 이름 판정(PN-33)

  async judgeNames(actor: Actor, rawAreaId: string, rawVer: string, body: unknown, origin: WriteOrigin) {
    const area = await this.gate(actor, rawAreaId, 'model.edit', '이름 판정');
    const ver = parseVer(rawVer);
    const items = parseJudgeNames(body);
    const dbms = dbmsKey(await systemDbms(this.db, area.systemCode));
    return this.db.transaction(async (tx) => {
      await recheckActor(tx, actor, origin, [{ pid: 'model.edit', system: area.systemCode }]);
      await this.version(tx, actor, area.id, ver);
      const { model: cur } = await loadWorkModel(tx, area.id, ver);
      const domainOf = await this.domainOf(tx, cur);
      const entName = (id: string | undefined) => (id ? (cur.entities.find((e) => e.id === id)?.name ?? '') : '');
      // 이름마다 속성 하나 — 엔터티(제안 키 `엔터티명.속성명`)는 entityId의 지금 이름. 엔터티 행이 생기지 않게 물리명을 둔다
      const model = {
        entities: items.map((x, i) => ({ id: `_e${i}`, name: entName(x.entityId), phys: '_', desc: '', attrs: [{ id: `_a${i}`, name: x.name, phys: x.phys ?? '', type: null, len: null, scale: null, pk: false, nn: false, desc: '' }] })),
        relations: [],
      } as unknown as ModelCheckModel;
      const j = await judgeInput(tx, model, area.systemCode);
      const rows = await this.judge(tx, model, j, dbms);
      const terms = await alignTerms(tx, items.map((x) => x.name), []);
      const ctx = ctxOf(j);
      const basis = await basisNow(tx, (await loadWorkModel(tx, area.id, ver)).seq);
      return {
        basis,
        items: items.map((x, i) => {
          const r = rows.find((y) => y.ai === `_a${i}`)!;
          return {
            ...(x.entityId ? { entityId: x.entityId } : {}), name: x.name, st: r.st, code: r.code, reason: stdReasonOfRow(r),
            cand: r.cand ?? null, proposal: proposalOf({ kind: 'attr', name: x.name, termId: null, st: r.st }, terms, ctx, domainOf),
          };
        }),
      };
    }, RR);
  }

  // ---- 투영 재구축 요청(설정)

  async rebuild(actor: Actor, body: unknown, origin: WriteOrigin) {
    const p = parseRebuild(body);
    return this.db.transaction(async (tx) => {
      // 실행 직전 재검사 — 설정 권한(대상 없음)
      await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, actor.id)).for('share');
      const fresh = await loadActorRow(tx, actor.id);
      if (!fresh || origin.rev === null || fresh.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
      if (!canUser(rulesCtx(), fresh, 'settings')) throw fail('FORBIDDEN_STALE_PERMISSION');
      let sysCode: string | null = null;
      if (p.areaId) {
        const [a] = await tx.select({ systemCode: AREA.systemCode }).from(AREA).where(eq(AREA.id, p.areaId));
        if (!a) throw notFound();
        sysCode = a.systemCode;
      }
      const conds = [...(p.areaId ? [eq(JH.areaId, p.areaId)] : []), ...(p.ver !== null ? [eq(JH.ver, p.ver)] : [])];
      const heads = await tx.select().from(JH).where(conds.length ? and(...conds) : undefined).orderBy(asc(JH.areaId), asc(JH.ver)).for('update');
      let n = 0;
      for (const h of heads) {
        // 머리 기준 그대로 stale 표시 — 처리(다시 짓기)는 502. 같은 기준 다시 짓기는 502a
        const ok = await markJudgeHead(tx, h.areaId, h.ver, {
          basis: { srcKind: h.srcKind, srcSeq: h.srcSeq, snapHash: h.snapHash, gens: { dict: h.dictGen, type: h.typeGen, policy: h.policyGen }, rulesVer: h.rulesVer },
          state: 'stale',
        });
        if (ok) n++;
      }
      const scope = p.ver !== null ? ('version' as const) : p.areaId ? ('area' as const) : ('all' as const);
      const target = scope === 'all' ? '전체' : scope === 'area' ? `업무 영역 ${p.areaId}` : `업무 영역 ${p.areaId} v${p.ver}`;
      try {
        await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip: origin.ip, kind: 'admin', act: '판정 투영 재구축 요청', target, why: `투영 머리 ${n}개 다시 판정 대기`, sysCode, before: null, after: { scope, heads: n } });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '재구축 요청하' });
      }
      await tx.execute(sql`select pg_notify(${JUDGE_WAKE_CHANNEL}, ${'*'})`);
      return { scope, heads: n, requestedAt: new Date().toISOString() };
    });
  }
}

/** 요청한 화면의 변경 계산 — 용어 자동분석은 고른 분해로 맞춘다(rules wizardChanges). 표준 맞추기 고름에는 name_only가 없다(parsePick이 거른다) */
const changesOf = (source: AlignSource, rows: readonly StdJudgeRow[], model: ModelCheckModel, dict: AlignDict, picks: readonly StdAlignWizardPick[]): StdAlignWizardChange[] => {
  if (source === 'align') return alignChanges(rows, model, dict, picks as readonly StdAlignPick[]);
  // 도메인을 가린 용어 — 도메인을 적지 않은 것이지 ‘연결 끊기’가 아니다: 지금 연결을 그대로 둔다(타입은 도메인이 없어 rules가 이미 그대로 둔다)
  return wizardChanges(rows, model, dict, picks).map((c, i) => {
    if (!dict.noDomain.has(picks[i]!.termId ?? '') || !c.fields.domain) return c;
    const { domain: _keep, ...fields } = c.fields;
    return { ...c, fields };
  });
};

/** 자식 FK 전파(rules alignFkPlan)에 넘길 변경 — 다시 연결(relink)만 전파를 일으키고 그것은 표준 맞추기에만 있다(wizardActions). 용어 자동분석의 변경은 그대로 지나간다 */
const forFk = (changes: readonly StdAlignWizardChange[]) => changes as readonly StdAlignChange[];

/** 적용 직전 재검토(§13.1 316줄) — 최신본에서 안정 id로 찾은 지금 값과 pick.was(그 행의 비교 필드만) */
export function reviewPicks(model: ModelCheckModel, picks: readonly ApplyPick[]): { review: StdAlignReviewItem[]; keep: ApplyPick[] } {
  const review: StdAlignReviewItem[] = [];
  const keep: ApplyPick[] = [];
  for (const p of picks) {
    // F-1212 — (entityId, itemId) 쌍으로 견준다. entityId 없는 고름(서비스는 resolvePicks로 먼저 채운다)은 그 속성 id가 하나일 때만 그 엔터티, 아니면 ''(gone)
    const owners = p.kind === 'attr' && p.entityId === undefined ? alignAttrOwners(model, p.itemId) : [];
    const entityId = p.kind === 'entity' ? p.itemId : (p.entityId ?? (owners.length === 1 ? owners[0]! : ''));
    const cur = alignItemNow(model, p.kind, p.itemId, p.kind === 'attr' ? entityId : undefined);
    const s = alignStale(p, cur);
    if (s === 'gone') review.push({ itemId: p.itemId, kind: p.kind, entityId, why: 'gone' });
    else if (s === 'changed') review.push({ itemId: p.itemId, kind: p.kind, entityId, why: 'changed', fields: alignStaleFields(p.was, cur!) });
    else keep.push(p);
  }
  return { review, keep };
}

/** collab 묶음 결과(응답 또는 결과 불명 뒤 감사 행) — review는 collab 모양(BatchReviewItem) */
interface Committed {
  changeBatchId: string; seqFrom: number | null; seqTo: number | null; applied: number | null; review: BatchReviewItem[];
  /** 그 요청의 지문(감사 after.fp — 감사 행이 없거나 옛 행이면 null = 견줄 수 없음 → 다른 본문으로 봄) · API 재검토 · 보낸 수 */
  fp: string | null; apiReview: StdAlignReviewItem[]; n: number;
  /** 보낸 속성 id → 엔터티들(감사 after.ents — F-1212). 옛 행 · 응답에서 만든 것은 null */
  ents: Readonly<Record<string, readonly string[]>> | null;
}

/** 판정 행 보조 사유(@neodb/domain stdReasonOf) */
const stdReasonOfRow = (r: { code: Parameters<typeof stdReasonOf>[0]; entRow?: true }) => stdReasonOf(r.code, r.entRow === true);

