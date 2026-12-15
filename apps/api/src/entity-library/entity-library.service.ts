import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { LIBRARY_AUDIT, LIBRARY_REF_COPY, LIBRARY_RULE, freezeStateOf, type Actor, type LibraryEntry } from '@neodb/domain';
import { canUser, libraryUnregisterBlock, lookupDenyCode } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { deny, recheckActor, systemGate, type WriteOrigin } from '../model-imports/access.js';
import { rulesCtx } from '../model-imports/plan-context.js';
import { LIB_FLAG_PORT, type LibFlagPort } from './lib-flag.port.js';
import { areaVers, libraryRows, libraryStateOf, libraryStateText, systemAreas, w2EntitiesOfBody, workState, type LibAreaRow, type LibraryState } from './library-read.js';

/**
 * 공통 엔터티 라이브러리(T-P5-404 · RP-R03 · 33 §2 · §3-2) — 계약 조각 model-w2(T-P5-402) · D-169.
 * - 목록: model.view + 시스템 열람 범위(범위 밖 403 FORBIDDEN_SCOPE). 이 시스템의 영역 가운데 호출자가 볼 수 있는 영역만 행 계산에 넣는다(영역 ↔ 시스템 연결을 넘겨 알리지 않음).
 * - 등록 · 해제: 원본 영역 model.edit — 가드(@Can) + 서비스 재검사 두 번(① 영역 판정 lookupDenyCode ② 실행 직전 recheckActor — 세션 rev · 지금 권한, D-169 ①).
 *   편집 가능 판정(whyNoEdit와 같음): 보관 영역(off) 409 CONFLICT_STATE archived(TP5404-01), 작업 판 없음(확정본) · 결재 중 409 LOCK_HELD, 확정 신청 고정 409 CONFLICT_FROZEN.
 *   쓰기는 collab 묶음(lib_flag — 감사는 collab이 같은 트랜잭션), 포트 없음 · 연결 실패 503 SERVER_UNAVAILABLE.
 *   이미 원하는 값이면 쓰지 않고 지금 상태(두 번 누름 · 재시도 안전).
 */
type Q = Db | DbTx;
const AREA = schema.areas, MV = schema.modelVersions;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EntityLibraryDto { systemCode: string; rule: typeof LIBRARY_RULE; refCopy: typeof LIBRARY_REF_COPY; items: LibraryEntry[] }
export interface LibraryRegisterResultDto { areaId: string; entityId: string; lib: boolean; state: LibraryState }

const LIST_ACTION = '공통 엔터티 라이브러리 조회';
const actionOf = (lib: boolean) => (lib ? '공통 엔터티 등록' : '공통 엔터티 등록 해제');

/** 경로 엔터티 id — 1 ~ 128자(계약 EntityId). 틀리면 400 VALIDATION_MALFORMED */
export function parseEntityId(v: string | undefined): string {
  if (typeof v !== 'string' || !v.length || v.length > 128) throw fail('VALIDATION_MALFORMED', undefined, { field: 'entityId' });
  return v;
}

@Injectable()
export class EntityLibraryService {
  constructor(@InjectDb() private readonly db: Db, @Optional() @Inject(LIB_FLAG_PORT) private readonly port?: LibFlagPort | null) {}

  /** 시스템의 영역 가운데 호출자가 model.view로 볼 수 있는 영역(열람 범위) */
  private async visibleAreas(db: Q, actor: Actor, code: string): Promise<LibAreaRow[]> {
    const rows = await systemAreas(db, code);
    const ctx = rulesCtx(Object.fromEntries(rows.map((r) => [r.id, r.systemCode])));
    return rows.filter((r) => canUser(ctx, actor, 'model.view', { area: r.id }));
  }

  async list(actor: Actor, code: string): Promise<EntityLibraryDto> {
    await systemGate(this.db, actor, ['model.view'], code, LIST_ACTION);
    const items = await libraryRows(this.db, await this.visibleAreas(this.db, actor, code));
    return { systemCode: code, rule: LIBRARY_RULE, refCopy: LIBRARY_REF_COPY, items };
  }

  /** 등록(lib = true) · 해제(lib = false) */
  async setLib(actor: Actor, rawAreaId: string, rawEntityId: string | undefined, lib: boolean, origin: WriteOrigin): Promise<LibraryRegisterResultDto> {
    const action = actionOf(lib);
    const entityId = parseEntityId(rawEntityId);
    const areaId = UUID_RE.test(rawAreaId) ? rawAreaId.toLowerCase() : null;
    const [area] = areaId ? await this.db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode }).from(AREA).where(and(eq(AREA.id, areaId), isNull(AREA.deletedAt))) : [];
    // ① 영역 판정 — 없음 404 · 범위 밖 403 FORBIDDEN_SCOPE(detail 없음 — 영역 ↔ 시스템 연결을 알리지 않음, TP5402-02) · 권한 없음 403
    const d = lookupDenyCode(rulesCtx(area ? { [area.id]: area.systemCode } : {}), actor, 'model.edit', { area: areaId ?? rawAreaId }, !!area);
    if (d) throw deny(d, action, 'model.edit');
    // ② 실행 직전 재검사 + 편집 가능 · 대상 판정(짧은 읽기 트랜잭션 — 커밋한 뒤 collab을 부른다)
    const pre = await this.db.transaction(async (tx) => {
      await recheckActor(tx, actor, origin, [{ pid: 'model.edit', system: area!.systemCode }]);
      // 보관 영역(off) — 작업본이 있어도 편집 제한(33 §3-5 · model-edit ready와 같은 409 CONFLICT_STATE archived). 영역 행을 다시 읽어 RPC 전에 거부(TP5404-01)
      const [now] = await tx.select({ off: AREA.off }).from(AREA).where(eq(AREA.id, area!.id)).for('share');
      if (now?.off) throw fail('CONFLICT_STATE', { action }, { detail: { reason: 'archived' } });
      const v = await areaVers(tx, area!.id);
      const [wv] = v.work ? await tx.select({ state: MV.state, frozenSeq: MV.frozenSeq, frozenHash: MV.frozenHash, frozenAt: MV.frozenAt, frozenBy: MV.frozenBy, freezeKey: MV.freezeKey, freezeExpiresAt: MV.freezeExpiresAt }).from(MV).where(and(eq(MV.areaId, area!.id), eq(MV.ver, v.work.ver))).for('share') : [];
      if (!v.work || !wv) throw fail('LOCK_HELD', undefined, { detail: { reason: 'confirmed' } });
      if (wv.state === 'review') throw fail('LOCK_HELD', undefined, { detail: { reason: 'review' } });
      if (freezeStateOf(wv, new Date()) === 'frozen') throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'frozen' } });
      const w = await workState(tx, area!.id, v);
      const e = w.entities.find((x) => x.id === entityId);
      if (!e) {
        if (w.deleted.has(entityId)) throw fail('VALIDATION_FORMAT', { label: '엔터티' }, { field: 'entityId', detail: { reason: 'deleted' } });
        throw fail('NOT_FOUND');
      }
      if (e.ref) throw fail('VALIDATION_FORMAT', { label: '엔터티' }, { field: 'entityId', detail: { reason: 'ref' } });
      const reg = w2EntitiesOfBody(v.base?.body).some((x) => x.id === entityId && x.lib === true && !x.ref);
      // 해제 — 다른 영역 작업본이 참조 중이면 막는다(사용처는 열람 범위와 상관없이 이 시스템 전체 — 참조가 남은 채 해제되지 않게)
      if (!lib && !!e.lib) {
        const row = (await libraryRows(tx, await systemAreas(tx, area!.systemCode))).find((r) => r.areaId === area!.id && r.entityId === entityId);
        const block = row ? libraryUnregisterBlock(row) : null;
        if (block) throw fail('LIBRARY_IN_USE', { count: block.count }, { detail: { count: block.count, areas: [...new Set(row!.uses.map((u) => u.areaId))] } });
      }
      return { ver: v.work.ver, seq: w.seq, entity: e, reg, same: !!e.lib === lib };
    });
    const result = (): LibraryRegisterResultDto => ({ areaId: area!.id, entityId, lib, state: libraryStateOf(lib, pre.reg) });
    if (pre.same) return result();
    if (!this.port) throw fail('SERVER_UNAVAILABLE');
    const st = libraryStateOf(lib, pre.reg);
    await this.port.setLib({
      areaId: area!.id, ver: pre.ver, baseSeq: pre.seq, entityId, lib,
      actor: { id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 }, origin: { ip: origin.ip, ua: origin.ua ?? null, requestId: origin.requestId ?? null },
      audit: {
        act: lib ? LIBRARY_AUDIT.register : LIBRARY_AUDIT.unregister, kind: 'work', target: `${area!.name} › ${pre.entity.name}(${pre.entity.phys})`,
        why: `${lib ? '공통 엔터티로 등록' : '공통 엔터티 등록 해제'} — ${libraryStateText(st)}`, sysCode: area!.systemCode,
        before: { lib: !lib }, after: { lib, state: st },
      },
    });
    return result();
  }
}
