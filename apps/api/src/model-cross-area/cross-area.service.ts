/**
 * 영역 넘나들기(T-P5-102) — 엔터티 다른 영역으로 옮기기(ERD-06: 계획 · 실행) · 참조 가져오기 후보(같은 시스템 · 원본 최신 확정본 기준 EntityRef).
 * 계약 조각 model-work-cross-area.openapi.json(T-P5-101) 그대로. 판정은 @neodb/domain entityMoveGate · refImportCandidates 하나(화면 105와 같은 함수).
 *
 * 옮기기 권한: 두 영역 모두 model.edit — 가드(@Can, 원본)와 이 서비스(원본 · 대상, 트랜잭션 안에서 실행자 행을 다시 읽어 한 번 더).
 * 실행 순서(F-422): 트랜잭션 A — 두 영역의 지금 버전 행을 영역 id 순으로 FOR UPDATE(동시 이동 · 결재 신청 · 작업 완료 표시와 직렬화) → 실행자 재검사 →
 * 잠근 뒤 상태로 다시 판정(결재 중 · 확정본 · 작업 완료 · 사용 중지 · 참조 엔터티) → 원본 저장 확인(baseSeq = 지금 원본 순번) → collab 요청을 만들고 커밋.
 * 그 뒤 collab(MODEL_MOVE_PORT — D-161)이 두 문서 · change_batches(kind move, 영역마다 한 행) · 감사를 한 단위로 쓴다. 포트가 없으면 409 CONFLICT_STATE(collab_apply_pending).
 */
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, like, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  ENTITY_MOVE_DENY, entityMoveGate, refImportCandidates,
  type Actor, type EntityMoveDenyReason, type MoveAreaState, type MoveSide, type RefCandidateArea, type RefSourceArea,
} from '@neodb/domain';
import { docFromBase, liveItems, type BatchFailure } from '@neodb/model-doc';
import { canUser, lookupDenyCode, type PermId } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { deny, recheckActor, type WriteOrigin } from '../model-imports/access.js';
import { collabFailureError } from '../model-imports/collab-apply.client.js';
import { loadActorRow, loadDoc, rulesCtx } from '../model-imports/plan-context.js';
import { moveImpact, refFollowsNow, type AreaRefDto, type EntityMoveImpactDto, type MoveDocItems, type OtherArea } from './move-impact.js';
import { MODEL_MOVE_PORT, moveIdemScope, moveKeyPrefix, moveRequestKey, moveTargetRequestKey, type EntityMoveRequestToCollab, type ModelMovePort } from './move-port.js';

type Q = Db | DbTx;
const AREA = schema.areas, MV = schema.modelVersions, CB = schema.changeBatches, SNAP = schema.snapshots;

export const MOVE_ACTION = '엔터티 옮기기';
export const MOVE_AUDIT_ACT = '엔터티 영역 이동';
const REF_ACTION = '참조 후보 조회';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuidOrNull = (v: unknown): string | null => (typeof v === 'string' && UUID_RE.test(v.trim()) ? v.trim().toLowerCase() : null);

interface AreaRow { id: string; name: string; systemCode: string; off: boolean }
/** 영역의 지금 버전 — 확정 아닌 최신(작업 중 · 결재 중), 없으면 최신 확정본(카탈로그 영역 version과 같은 고름) */
interface CurVer { ver: number; state: 'edit' | 'review' | 'confirmed'; workSt: string | null }

export interface EntityMovePlanDto {
  entity: { id: string; name: string; phys: string; attrs: number };
  baseSeq: number;
  targets: Array<{ areaId: string; name: string; ok: boolean; reason: EntityMoveDenyReason | null; msg: string | null }>;
  impact: EntityMoveImpactDto | null;
}
export interface EntityMoveResultDto {
  fromAreaId: string; toAreaId: string; entityId: string; newEntityId: string; cut: number; fkToPlain: number;
  refsFollowed: AreaRefDto[]; refsLater: AreaRefDto[]; batches: { source: string; target: string };
}

/** 문서 → 옮기기 계산 입력(살아 있는 엔터티 · 관계) */
export function docItemsOf(doc: Parameters<typeof liveItems>[0]): MoveDocItems {
  const it = liveItems(doc);
  return {
    entities: it.entities.map((e) => ({ id: e.id, name: e.name, phys: e.phys, attrs: e.attrs.map((a) => ({ id: a.id, name: a.name })), ref: e.ref ? { area: e.ref.area, id: e.ref.id } : null })),
    relations: it.relations.map((r) => ({ id: r.id, from: r.from, to: r.to, fk: r.fk })),
  };
}

/**
 * 아직 열지 않은 작업 판의 내용 — apps/collab store.baseSnapshot과 같은 고름(그 판이 edit이고 base_ver, 없으면 그보다 앞선 마지막 확정 판의 사본)을
 * collab 첫 적재와 같은 함수(docFromBase)로 읽는다. 기준이 없거나(첫 판) collab이 열지 못하는 본문이면 null(빈 문서 — collab도 그 판을 열지 못한다)
 */
export async function unopenedItems(db: Q, areaId: string, ver: number): Promise<MoveDocItems | null> {
  const r = await db.execute<{ body: Record<string, unknown> }>(sql`
    select s.body from ${MV} v
      join ${MV} b on b.area_id = v.area_id and b.state = 'confirmed'
       and b.ver = coalesce(v.base_ver, (select max(p.ver) from ${MV} p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
      join ${SNAP} s on s.id = b.snapshot_id
     where v.area_id = ${areaId} and v.ver = ${ver} and v.state = 'edit'`);
  const row = (r.rows ?? (r as unknown as Array<{ body: Record<string, unknown> }>))[0];
  if (!row?.body) return null;
  let d: ReturnType<typeof docFromBase>;
  try {
    d = docFromBase(row.body, { systemCode: '', area: areaId, ver });
  } catch {
    return null;
  }
  try {
    return docItemsOf(d);
  } finally {
    d.destroy();
  }
}

/** 옮기기 본문 — { to: uuid, baseSeq: 정수 ≥ 0 } */
export function parseMoveBody(body: unknown): { to: string; baseSeq: number } {
  if (!isObj(body)) throw fail('VALIDATION_MALFORMED');
  for (const k of Object.keys(body)) if (k !== 'to' && k !== 'baseSeq') throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  if (body.to === undefined || body.to === null || body.to === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: '대상 업무 영역' }, { field: 'to' });
  const to = uuidOrNull(body.to);
  if (!to) throw fail('VALIDATION_FORMAT', { label: '대상 업무 영역' }, { field: 'to' });
  if (body.baseSeq === undefined || body.baseSeq === null) throw fail('VALIDATION_REQUIRED_INPUT', { label: '원본 순번' }, { field: 'baseSeq' });
  if (typeof body.baseSeq !== 'number' || !Number.isInteger(body.baseSeq) || body.baseSeq < 0) throw fail('VALIDATION_FORMAT', { label: '원본 순번' }, { field: 'baseSeq' });
  return { to, baseSeq: body.baseSeq };
}

/** collab 실패의 detail.reason(103 수정 1이 더하는 칸 — 지금 BatchFailure 타입에는 없어 모양만 보고 읽는다) */
export function failureReason(f: BatchFailure | null | undefined): string | null {
  const d = (f as { detail?: unknown } | null | undefined)?.detail;
  if (isObj(d) && typeof d.reason === 'string') return d.reason;
  return f?.message?.split(' ')[0] ?? null;
}

/** 판정 거절 → 계약 오류(ENTITY_MOVE_DENY 코드 · detail { reason, side, areaId, msg }) */
export function moveDenyError(reason: EntityMoveDenyReason, side: MoveSide, areaId: string, msg: string): AppError {
  const code = ENTITY_MOVE_DENY[reason].code;
  const detail = { reason, side, areaId, msg };
  switch (code) {
    case 'NOT_FOUND': return fail('NOT_FOUND', undefined, { detail });
    case 'VALIDATION_FORMAT': return fail('VALIDATION_FORMAT', { label: '대상 업무 영역' }, { field: 'to', detail });
    case 'FORBIDDEN': return fail('FORBIDDEN', { roles: '모델러 · 관리자', action: MOVE_ACTION }, { detail: { ...detail, perm: 'model.edit' } });
    case 'LOCK_HELD': return fail('LOCK_HELD', undefined, { detail });
    case 'CONFLICT_STALE_REVISION': return fail('CONFLICT_STALE_REVISION', undefined, { detail });
    default: return fail('CONFLICT_STATE', { action: MOVE_ACTION }, { detail });
  }
}

@Injectable()
export class CrossAreaService {
  constructor(@InjectDb() private readonly db: Db, @Optional() @Inject(MODEL_MOVE_PORT) private readonly port?: ModelMovePort | null) {}

  // ---- 공통 읽기

  private async area(db: Q, id: string | null): Promise<AreaRow | null> {
    if (!id) return null;
    const [a] = await db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode, off: AREA.off }).from(AREA).where(and(eq(AREA.id, id), isNull(AREA.deletedAt)));
    return a ?? null;
  }

  /** 영역 판정(없음 · 범위 밖 · 권한 없음) — model-imports areaGate와 같은 규칙. 지운 영역은 없음 */
  private async gateArea(db: Q, actor: Actor, pid: PermId, rawId: string, action: string): Promise<AreaRow> {
    const id = uuidOrNull(rawId);
    const a = await this.area(db, id);
    const d = lookupDenyCode(rulesCtx(a ? { [a.id]: a.systemCode } : {}), actor, pid, { area: id ?? rawId }, !!a);
    if (d) throw deny(d, action, pid);
    return a!;
  }

  private async curVer(db: Q, areaId: string, lock = false): Promise<CurVer | null> {
    const q = db.select({ ver: MV.ver, state: MV.state, workSt: MV.workSt }).from(MV).where(eq(MV.areaId, areaId))
      .orderBy(desc(sql`${MV.state} <> 'confirmed'`), desc(MV.ver)).limit(1);
    const [v] = lock ? await q.for('update') : await q;
    return v ?? null;
  }

  private stateOf(a: AreaRow, v: CurVer | null, actor: Actor): MoveAreaState {
    return {
      areaId: a.id, name: a.name, systemCode: a.systemCode, archived: a.off,
      canEdit: canUser(rulesCtx({ [a.id]: a.systemCode }), actor, 'model.edit', { area: a.id }),
      lock: v?.state ?? 'confirmed', workDone: v?.state === 'edit' && v.workSt === 'done',
    };
  }

  private async items(db: Q, areaId: string, ver: number | undefined): Promise<{ items: MoveDocItems; seq: number } | null> {
    if (ver === undefined) return null;
    const d = await loadDoc(db, areaId, ver);
    if (d) return { items: docItemsOf(d.doc), seq: d.seq };
    // 아직 아무도 열지 않은 판(체크포인트 · 갱신 없음) — collab이 처음 열 때 쓸 직전 확정본으로 읽는다(TP5102-03). 순번은 seq 0
    return { items: (await unopenedItems(db, areaId, ver)) ?? { entities: [], relations: [] }, seq: 0 };
  }

  /** 같은 시스템의 다른 영역 — 호출자 열람 범위 안(model.view), 이름 순 */
  private async siblings(db: Q, actor: Actor, a: AreaRow): Promise<AreaRow[]> {
    const rows = await db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode, off: AREA.off }).from(AREA)
      .where(and(eq(AREA.systemCode, a.systemCode), isNull(AREA.deletedAt))).orderBy(asc(AREA.name), asc(AREA.id));
    const ctx = rulesCtx(Object.fromEntries(rows.map((r) => [r.id, r.systemCode])));
    return rows.filter((r) => r.id !== a.id && canUser(ctx, actor, 'model.view', { area: r.id }));
  }

  // ---- 옮기기 계획(GET move-plan)

  async movePlan(actor: Actor, rawAreaId: string, entityId: string, rawTo: unknown): Promise<EntityMovePlanDto> {
    const src = await this.gateArea(this.db, actor, 'model.edit', rawAreaId, MOVE_ACTION);
    let to: string | null = null;
    if (rawTo !== undefined && rawTo !== '') {
      to = uuidOrNull(rawTo);
      if (!to) throw fail('VALIDATION_FORMAT', { label: '대상 업무 영역' }, { field: 'to' });
    }
    const sv = await this.curVer(this.db, src.id);
    const sd = await this.items(this.db, src.id, sv?.ver);
    const ent = sd?.items.entities.find((e) => e.id === entityId);
    if (!sd || !ent) throw fail('NOT_FOUND');
    const from = this.stateOf(src, sv, actor);
    const sibs = await this.siblings(this.db, actor, src);
    const states = new Map<string, { row: AreaRow; v: CurVer | null; st: MoveAreaState }>();
    for (const r of sibs) { const v = await this.curVer(this.db, r.id); states.set(r.id, { row: r, v, st: this.stateOf(r, v, actor) }); }
    const targets = sibs.map((r) => {
      const g = entityMoveGate({ from, to: states.get(r.id)!.st, entity: { id: ent.id, ref: !!ent.ref }, sourceSaved: true });
      return { areaId: r.id, name: r.name, ok: g.ok, reason: g.ok ? null : g.reason, msg: g.ok ? null : g.msg };
    });
    let impact: EntityMoveImpactDto | null = null;
    if (to) {
      // 대상은 같은 시스템 · 열람 범위 안의 다른 영역만(다른 시스템 · 같은 영역 · 모르는 영역은 400 field to — 있는지 드러내지 않는다)
      const t = states.get(to);
      if (!t) throw fail('VALIDATION_FORMAT', { label: '대상 업무 영역' }, { field: 'to' });
      if (!ent.ref) {
        const others: OtherArea[] = [];
        for (const s of states.values()) {
          if (s.row.id === to) continue;
          others.push({ state: s.st, items: (await this.items(this.db, s.row.id, s.v?.ver))?.items ?? null });
        }
        impact = moveImpact({ srcAreaId: src.id, src: sd.items, entityId: ent.id, toAreaId: to, tgt: (await this.items(this.db, to, t.v?.ver))?.items ?? null, others });
      }
    }
    return { entity: { id: ent.id, name: ent.name, phys: ent.phys, attrs: ent.attrs.length }, baseSeq: sd.seq, targets, impact };
  }

  /** 멱등 키 차지 · 재생 전 범위 검사 — 원본 영역 model.edit(대상은 실행 때 다시 본다) */
  async assertMoveScope(actor: Actor, rawAreaId: string): Promise<void> {
    await this.gateArea(this.db, actor, 'model.edit', rawAreaId, MOVE_ACTION);
  }

  // ---- 옮기기(POST move)

  async move(actor: Actor, rawAreaId: string, entityId: string, body: unknown, origin: WriteOrigin, idemKey?: string | null): Promise<EntityMoveResultDto> {
    const p = parseMoveBody(body);
    const src = await this.gateArea(this.db, actor, 'model.edit', rawAreaId, MOVE_ACTION);
    // 대상 — 없음 404 · 다른 시스템 · 같은 영역 400 · 범위 밖 403 FORBIDDEN_SCOPE · 편집 권한 없음 403 FORBIDDEN(no_edit · target)
    const tgt = await this.area(this.db, p.to);
    if (!tgt) throw moveDenyError('not_found', 'target', p.to, ENTITY_MOVE_DENY.not_found.target);
    if (tgt.systemCode !== src.systemCode) throw moveDenyError('other_system', 'target', p.to, ENTITY_MOVE_DENY.other_system.target);
    if (tgt.id === src.id) throw moveDenyError('same_area', 'target', p.to, ENTITY_MOVE_DENY.same_area.target);
    const tctx = rulesCtx({ [tgt.id]: tgt.systemCode });
    if (!canUser(tctx, actor, 'model.view', { area: tgt.id })) throw deny('FORBIDDEN_SCOPE', MOVE_ACTION, 'model.edit');
    if (!canUser(tctx, actor, 'model.edit', { area: tgt.id })) throw moveDenyError('no_edit', 'target', tgt.id, ENTITY_MOVE_DENY.no_edit.target);

    const req = await this.db.transaction(async (tx) => {
      // 두 영역의 지금 버전 행을 영역 id 순으로 잠근다(동시 이동 A→B · B→A 교착 없음) — 결재 신청 · 작업 완료 표시 · 다른 이동과 직렬화
      const order = [src, tgt].sort((a, b) => (a.id < b.id ? -1 : 1));
      const vers = new Map<string, CurVer | null>();
      for (const a of order) vers.set(a.id, await this.curVer(tx, a.id, true));
      const fresh = await loadActorRow(tx, actor.id);
      await recheckActor(tx, actor, origin, [{ pid: 'model.edit', system: src.systemCode }]);
      const me = fresh ?? actor;
      const [s2, t2] = [await this.area(tx, src.id), await this.area(tx, tgt.id)];
      if (!s2) throw fail('NOT_FOUND');
      if (!t2) throw moveDenyError('not_found', 'target', tgt.id, ENTITY_MOVE_DENY.not_found.target);
      const sv = vers.get(src.id) ?? null, tv = vers.get(tgt.id) ?? null;
      const sd = await this.items(tx, src.id, sv?.ver);
      // 키 = 처음 요청의 Idempotency-Key(사용자 범위) + 원본 · 엔터티 · 대상 · 원본 순번(TP5102-02 — 판과 무관: 응답 유실 뒤 판이 바뀌어도 같은 키 재시도가 처음 기록을 찾는다).
      // 키 없이 부르면(계약상 필수라 인터셉터가 막는다 — 서비스 직접 호출만) 잠근 두 판을 범위로 쓴다
      const scope = idemKey ? moveIdemScope(actor.id, idemKey) : `v${sv?.ver ?? 0}.${tv?.ver ?? 0}`;
      const key = moveRequestKey(scope, src.id, entityId, tgt.id, p.baseSeq);
      // 결과 불명 뒤 같은 제출을 다시 보냄(원본 순번이 이미 움직임 · 판이 바뀌었을 수 있음) — collab이 같은 키로 반영한 기록(원본 행 · 대상 행 = 그때 잠근 두 판 ·
      // 두 묶음 ID)이 있으면 판정 없이 그 기록의 판으로 다시 보내 같은 결과를 받는다. 같은 범위의 다른 키 기록 = 같은 Idempotency-Key · 다른 본문 → 409(인터셉터와 같은 규칙)
      const doneRows = await tx.select({ id: CB.id, areaId: CB.areaId, ver: CB.ver, key: CB.requestKey }).from(CB)
        .where(and(eq(CB.kind, 'move'), like(CB.requestKey, `${moveKeyPrefix(scope)}%`)));
      const doneSrc = doneRows.find((x) => x.key === `${key}:out` && x.areaId === src.id) ?? null;
      const doneTgt = doneRows.find((x) => x.key === moveTargetRequestKey(key) && x.areaId === tgt.id) ?? null;
      if (!doneSrc && idemKey && doneRows.length) {
        throw fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });
      }
      const ent = sd?.items.entities.find((e) => e.id === entityId) ?? null;
      if (!doneSrc) {
        const g = entityMoveGate({
          from: this.stateOf(s2, sv, me), to: this.stateOf(t2, tv, me),
          entity: ent ? { id: ent.id, ref: !!ent.ref } : null, sourceSaved: !!sd && sd.seq === p.baseSeq,
        });
        if (!g.ok) throw moveDenyError(g.reason, g.side, g.side === 'source' ? src.id : tgt.id, g.msg);
      }
      if (!this.port) throw fail('CONFLICT_STATE', { action: MOVE_ACTION }, { detail: { reason: 'collab_apply_pending' } });
      let targetVer = doneTgt?.ver ?? tv!.ver;
      if (doneSrc && !doneTgt) {
        // 되돌린 이동은 :in 행이 없다. 본문 지문을 재현하려면 처음 빼기 때의 대상 판을 사용한다.
        const [event] = await tx.select({ ver: sql<number>`(${schema.auditEvents.after}->>'toVer')::int` })
          .from(schema.auditEvents).where(and(eq(schema.auditEvents.actorId, actor.id),
            sql`${schema.auditEvents.after}->>'changeBatchId' = ${doneSrc.id}`)).limit(1);
        targetVer = event?.ver ?? targetVer;
      }
      // 처음 본 참조의 판과 순번을 빼기 감사에 남겨 응답 유실 후에도 같은 문서에만 반영한다.
      const refsFollow: Array<AreaRefDto & { ver: number; baseSeq: number }> = [];
      const refsLater: AreaRefDto[] = [];
      if (!doneSrc) {
        for (const a of await this.siblings(tx, me, src)) {
          if (a.id === tgt.id) continue;
          const v = await this.curVer(tx, a.id);
          const d = await this.items(tx, a.id, v?.ver);
          if (!d || !d.items.entities.some((e) => e.ref?.area === src.id && e.ref.id === entityId)) continue;
          const area = { areaId: a.id, name: a.name };
          if (v && refFollowsNow(this.stateOf(a, v, me))) refsFollow.push({ ...area, ver: v.ver, baseSeq: d.seq });
          else refsLater.push(area);
        }
      }
      const r: EntityMoveRequestToCollab = {
        kind: 'move', requestKey: key,
        from: { areaId: src.id, ver: doneSrc?.ver ?? sv!.ver, baseSeq: p.baseSeq }, to: { areaId: tgt.id, ver: targetVer }, entityId,
        actor: { id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 },
        origin: { ip: origin.ip, ua: origin.ua ?? null, requestId: origin.requestId ?? null },
        audit: {
          act: MOVE_AUDIT_ACT, kind: 'work', target: `${ent?.name ?? entityId} (${entityId})`, sysCode: src.systemCode,
          why: `${s2.name} → ${t2.name}`, after: { fromAreaId: src.id, toAreaId: tgt.id, toVer: targetVer, entityId, baseSeq: p.baseSeq, refsFollow, refsLater },
        },
      };
      return r;
    });
    // 트랜잭션을 커밋한 뒤 collab을 부른다(F-422 — 버전 행 잠금을 쥔 채 기다리지 않는다). collab이 잠금 아래에서 순번 · 상태를 다시 본다
    const o = await this.port!.move(req);
    if (o.kind === 'ok') return { fromAreaId: src.id, toAreaId: tgt.id, entityId, ...o.reply };
    // 확인된 되돌림(TP6205-02) — collab이 대상 실패 뒤 원본을 되돌렸다(아무것도 남지 않음): 결과 불명이 아니다. 계약 X-01대로 500 SERVER_INTERNAL —
    //  409 collab_unavailable이면 화면(movePort isUnknown)이 같은 키로 자동 재시도한다
    if (o.kind === 'unknown' && o.why === 'reverted') throw fail('SERVER_INTERNAL', undefined, { detail: { reason: 'move_reverted', reverted: true } });
    // 결과 불명(F-1754) — 시간 초과 · 연결 끊김 · 503(되돌림 아님): 커밋됐을 수 있다 — 같은 Idempotency-Key로 다시 보내면 반영됐으면 같은 결과, 아니면 다시 이동(retry same_key)
    if (o.kind === 'unknown') throw fail('CONFLICT_STATE', { action: MOVE_ACTION }, { detail: { reason: 'collab_unavailable', retry: 'same_key' } });
    // collab이 같은 requestKey에 다른 본문을 거절(103 수정 1 — stale + detail.reason request_key_reused) — 원본 미저장이 아니다
    if (o.failure?.code === 'stale' && failureReason(o.failure) === 'request_key_reused') {
      throw fail('CONFLICT_STATE', { action: MOVE_ACTION }, { detail: { reason: 'request_key_reused' } });
    }
    if (o.failure?.code === 'stale') throw moveDenyError('source_unsaved', 'source', src.id, ENTITY_MOVE_DENY.source_unsaved.source);
    throw collabFailureError(o.status, o.failure, MOVE_ACTION);
  }

  // ---- 참조 가져오기 후보(GET ref-candidates)

  async refCandidates(actor: Actor, rawAreaId: string): Promise<{ areaId: string; items: RefCandidateArea[] }> {
    const here = await this.gateArea(this.db, actor, 'model.view', rawAreaId, REF_ACTION);
    const hv = await this.curVer(this.db, here.id);
    const hd = await this.items(this.db, here.id, hv?.ver);
    const ents = hd?.items.entities ?? [];
    const sibs = await this.siblings(this.db, actor, here);
    const confirmed = sibs.length
      ? await this.db.select({ areaId: MV.areaId, ver: sql<number>`max(${MV.ver})` }).from(MV)
        .where(and(inArray(MV.areaId, sibs.map((s) => s.id)), eq(MV.state, 'confirmed'))).groupBy(MV.areaId)
      : [];
    const baseVer = new Map(confirmed.map((c) => [c.areaId, Number(c.ver)]));
    const sources: RefSourceArea[] = [];
    for (const s of sibs) {
      const v = baseVer.get(s.id) ?? null;
      const d = v === null ? null : await this.items(this.db, s.id, v);
      sources.push({ areaId: s.id, name: s.name, systemCode: s.systemCode, baseVer: v, entities: (d?.items.entities ?? []).map((e) => ({ id: e.id, name: e.name, phys: e.phys, ref: !!e.ref })) });
    }
    const items = refImportCandidates({
      areaId: here.id, systemCode: here.systemCode,
      refs: ents.filter((e) => e.ref).map((e) => ({ area: e.ref!.area, id: e.ref!.id, localId: e.id })),
      own: ents.filter((e) => !e.ref).map((e) => ({ id: e.id, phys: e.phys, name: e.name })),
    }, sources);
    return { areaId: here.id, items };
  }
}
