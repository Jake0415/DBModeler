import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  checkTrashPurgeBody, collabEditErrorOf, isSnapshotHash,
  type Actor, type CollabPurgeRefusal, type CollabReflectRefusal, type PhysBasisInfo, type TrashGroupNow, type TrashPurgeBody, type TrashPurgedGroup,
} from '@neodb/domain';
import { canUser, trashPurgeRequestKey } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail, type AppError } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { areaFor, type AreaInfo, type SystemInfo } from '../outputs/basis.js';
import { COLLAB_EDIT_RPC, type CollabEditRpc } from './collab-edit.client.js';
import { CollabRpcError } from './collab-rpc.client.js';
import { malformed, parseVer } from './model-versions-input.js';
import { versionRow } from './model-versions.sql.js';
import type { WriteOrigin } from './model-versions.service.js';

const U = schema.users, AREA = schema.areas, CB = schema.changeBatches, PB = schema.physBases, MV = schema.modelVersions, SYS = schema.systems;

export interface EditOrigin extends WriteOrigin { ua: string | null }
export interface TrashPurgeResultDto { seq: number; at: string; group: TrashPurgedGroup }
export interface PhysReflectResultDto { seq: number; basis: PhysBasisInfo | null; same: boolean }

/** 오류 문구의 조치 이름 — scope는 ‘{action}하지 않았습니다 · 모델러만 {action}할 수 있습니다’, state는 상태 충돌 문구(조각 예시) */
const PURGE = { scope: '지운 항목을 삭제', state: '삭제' } as const;
const REFLECT = { scope: '물리에 반영', state: '반영' } as const;
type Action = typeof PURGE | typeof REFLECT;

type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);

/** 멱등 지문에 넣을 본문 — 항목 키는 순서가 뜻이 없다(계약: 순서 무관 — rules trashPurgeFingerprint와 같은 규칙) */
export function purgeFingerprintBody(v: unknown): unknown {
  return isObj(v) && Array.isArray(v.itemKeys) && v.itemKeys.every((k) => typeof k === 'string') ? { ...v, itemKeys: [...(v.itemKeys as string[])].sort() } : v;
}

const PURGE_LABEL: Record<string, string> = { grp: '지운 묶음', itemKeys: '항목 목록' };
export function parsePurge(v: unknown): TrashPurgeBody {
  if (!isObj(v)) throw malformed();
  const r = checkTrashPurgeBody(v);
  if (r.ok) return r.body;
  const label = PURGE_LABEL[r.field];
  throw label ? fail('VALIDATION_FORMAT', { label }, { field: r.field }) : malformed(r.field);
}

export interface ReflectInput { expectHash: string | null; undoTo?: string | null }
export function parseReflect(v: unknown): ReflectInput {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (k !== 'expectHash' && k !== 'undoTo') throw malformed(k);
  const hash = (k: 'expectHash' | 'undoTo'): string | null => {
    const x = v[k];
    if (x === null || (typeof x === 'string' && isSnapshotHash(x))) return x;
    throw fail('VALIDATION_FORMAT', { label: '물리 기준' }, { field: k });
  };
  return { expectHash: hash('expectHash'), ...(v.undoTo !== undefined ? { undoTo: hash('undoTo') } : {}) };
}

/** collab 거부 사유 → 응답 오류(계약 조각 TrashPurgeConflict · PhysReflectConflict). state = 지금 버전 상태(not_edit), group = 지금 묶음(group_changed) */
export function collabRefusalError(reason: CollabPurgeRefusal | CollabReflectRefusal, o: { action: string; state: string | null; group: TrashGroupNow | null; seq?: number }): AppError {
  const code = collabEditErrorOf(reason);
  switch (reason) {
    case 'not_edit': return fail(code, { action: o.action }, { detail: { reason, state: o.state } });
    case 'review': return fail(code, undefined, { detail: { reason } });
    case 'revoked': return fail(code, undefined, { detail: { reason: 'stale' } });
    case 'key_reused': return fail(code, { label: '요청' }, { detail: { reason: 'idempotency_key_reused' } });
    // seq(F-1160) — collab이 판정한 저장 순번이 있을 때만(화면의 확인 기준)
    case 'group_gone': return fail(code, undefined, { detail: { reason: 'gone', group: null, ...seqOf(o.seq) } });
    case 'group_changed': return fail(code, undefined, { detail: { reason: 'changed', group: o.group, ...seqOf(o.seq) } });
    case 'basis_changed': return fail(code, undefined, { detail: { reason } });
    default: return fail(code);
  }
}

const seqOf = (seq: number | undefined) => (seq === undefined ? {} : { seq });

/** requestKeyOf = 이미 실행한 요청이면 보관 확인을 건너뛸 멱등 키, check = 실행자 재검사보다 앞서 하는 명령별 DB 확인 */
interface ReadyOptions { requestKeyOf?: (areaId: string) => string; check?: (tx: DbTx, areaId: string) => Promise<void> }
interface Ready { area: AreaInfo; system: SystemInfo; ver: number; actor: { id: string; name: string; sessRev: number } }

/**
 * 작업본을 고치는 명령 둘(T-P3-014a — 계약 조각 model-p3.openapi.json): 지운 항목 완전히 지우기 · 물리에 반영.
 * 문서 주인은 collab이다 — 여기서는 부르기 직전에 실행자(세션 · model.edit · 영역 범위)를 지금 DB로 다시 보고 내부 RPC를 부른다(F-422 — 트랜잭션을 잡은 채 기다리지 않는다).
 * 버전 상태 · 고정 · 묶음은 collab이 버전 잠금 아래에서 판정한다. 같은 키 재응답은 상태보다 먼저라(collab-edit.ts) 여기서 상태로 먼저 막지 않는다.
 */
@Injectable()
export class ModelEditService {
  private readonly log = new Logger('ModelEdit');

  constructor(@InjectDb() private readonly db: Db, @Inject(COLLAB_EDIT_RPC) private readonly rpc: CollabEditRpc) {}

  /** 멱등 키 차지 · 재생 전 범위 검사(@IdempotencyScope) */
  async assertPurgeScope(actor: Actor, areaId: string): Promise<void> {
    await this.scope(this.db, actor, areaId, PURGE);
  }

  async purgeTrash(actor: Actor, areaId: string, rawVer: string, key: string, raw: unknown, origin: EditOrigin): Promise<TrashPurgeResultDto> {
    const ver = parseVer(rawVer);
    const body = parsePurge(raw);
    const r = await this.ready(actor, areaId, ver, origin, PURGE, { requestKeyOf: (id) => trashPurgeRequestKey(id, ver, actor.id, key) });
    const reply = await this.call(() => this.rpc.purgeTrash({
      areaId: r.area.id, ver, grp: body.grp, itemKeys: body.itemKeys, requestKey: trashPurgeRequestKey(r.area.id, ver, r.actor.id, key),
      actor: r.actor, origin: this.originOf(origin), audit: { sysName: r.system.name, areaName: r.area.name },
    }, origin.requestId), r, 'purgeTrash');
    if (!reply.ok) throw await this.refused(r, PURGE, reply.reason, reply.group, reply.seq);
    return { seq: reply.seq, at: reply.at, group: reply.group };
  }

  async reflectPhys(actor: Actor, areaId: string, rawVer: string, raw: unknown, origin: EditOrigin): Promise<PhysReflectResultDto> {
    const ver = parseVer(rawVer);
    const input = parseReflect(raw);
    const { undoTo } = input;
    const r = await this.ready(actor, areaId, ver, origin, REFLECT, {
      check: async (tx, id) => {
        if (!undoTo) return;
        // 실행 취소는 그 영역에 저장된 기준으로만(계약 — 아니면 400)
        const [has] = await tx.select({ hash: PB.hash }).from(PB).where(and(eq(PB.areaId, id), eq(PB.hash, undoTo)));
        if (!has) throw fail('VALIDATION_FORMAT', { label: '물리 기준' }, { field: 'undoTo' });
      },
    });
    const reply = await this.call(() => this.rpc.reflectPhys({ areaId: r.area.id, ver, ...input, actor: r.actor, origin: this.originOf(origin) }, origin.requestId), r, 'reflectPhys');
    if (!reply.ok) throw await this.refused(r, REFLECT, reply.reason, null);
    return { seq: reply.seq, basis: reply.basis, same: reply.same };
  }

  private originOf(o: EditOrigin) {
    return { ip: o.ip, ua: o.ua, requestId: o.requestId };
  }

  private async scope(q: Db | DbTx, actor: Actor, areaId: string, action: Action) {
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me) throw fail('FORBIDDEN_STALE_PERMISSION');
    return areaFor(q, { ctx, actor: me }, areaId, 'model.edit', action.scope);
  }

  /**
   * 부르기 직전 확인(짧은 트랜잭션) — 영역 범위(403) → 버전 있음(404) → 보관된 영역 아님(409) → 명령별 DB 확인(check) → 실행자 재검사(사용자 행 FOR SHARE 뒤 다시 읽기 — 세션 회수 401 · 권한 회수 403).
   * 실행자 재검사가 마지막이다 — 이 뒤 RPC까지 DB 조회를 두지 않는다(그 사이 회수된 권한으로 부르게 된다).
   * 보관 확인은 같은 키로 이미 실행한 요청(change_batches.request_key)이면 건너뛴다 — 첫 결과를 돌려받아야 한다.
   */
  private async ready(actor: Actor, areaId: string, ver: number, origin: EditOrigin, action: Action, o: ReadyOptions): Promise<Ready> {
    return this.db.transaction(async (tx) => {
      const { area, system } = await this.scope(tx, actor, areaId, action);
      const v = await versionRow(tx, area.id, ver);
      if (!v) throw fail('NOT_FOUND');
      // 영역이 꺼졌거나 그 시스템이 사용 중지 · 삭제면 보관(TP6408-02 · D-195 ① — 사용 중지 시스템 아래 다시 켠 영역도 조회 전용)
      const [a] = await tx.select({ off: AREA.off, sysOff: SYS.off, sysDeletedAt: SYS.deletedAt }).from(AREA).innerJoin(SYS, eq(SYS.code, AREA.systemCode)).where(eq(AREA.id, area.id));
      if (a && (a.off || a.sysOff || a.sysDeletedAt !== null)) {
        const [done] = o.requestKeyOf ? await tx.select({ id: CB.id }).from(CB).where(eq(CB.requestKey, o.requestKeyOf(area.id))) : [];
        if (!done) throw fail('CONFLICT_STATE', { action: action.state }, { detail: { reason: 'archived', state: v.state } });
      }
      await o.check?.(tx, area.id);
      await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
      const { ctx, users } = await loadRulesCtx(tx);
      const me = users.get(actor.id);
      if (!me) throw fail('FORBIDDEN_STALE_PERMISSION');
      if (origin.rev === null || me.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
      if (!canUser(ctx, me, 'model.edit', { area: area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
      return { area, system, ver, actor: { id: me.id, name: me.name, sessRev: origin.rev } };
    });
  }

  /** RPC 호출 — 감사 실패(500 audit_failed)는 SERVER_AUDIT_FAILED, 그 밖의 전송 실패(시간 초과 · 연결 실패 · 200 아님 · 모양 틀림)는 503(바꾸지 않았거나 결과를 모름 — 같은 요청을 다시 보내면 안전) */
  private async call<T>(fn: () => Promise<T>, r: Ready, op: string): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof CollabRpcError)) throw e;
      this.log.warn(`${op} 실패 — ${r.area.id} v${r.ver}: ${e.message}`);
      // 감사를 남기지 못해 collab이 전부 되돌렸다 — 결과를 모르는 전송 실패와 다르다
      if (e.outcome.kind === 'http' && e.outcome.status === 500 && e.code === 'audit_failed') throw fail('SERVER_AUDIT_FAILED', { verb: '바꾸' });
      throw fail('SERVER_UNAVAILABLE');
    }
  }

  private async refused(r: Ready, action: Action, reason: CollabPurgeRefusal | CollabReflectRefusal, group: TrashGroupNow | null, seq?: number): Promise<AppError> {
    const [v] = reason === 'not_edit' ? await this.db.select({ state: MV.state }).from(MV).where(and(eq(MV.areaId, r.area.id), eq(MV.ver, r.ver))) : [];
    return collabRefusalError(reason, { action: action.state, state: v?.state ?? null, group, ...(seq === undefined ? {} : { seq }) });
  }
}
