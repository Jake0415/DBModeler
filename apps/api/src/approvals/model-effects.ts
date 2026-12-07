import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice, type ModelVersionState, type ModelVersionStateEvent } from '@neodb/domain';
import { nextModelVersion, versionTransition } from '@neodb/rules';
import { fail } from '../common/errors.js';
import type { ApplyProblem } from './apply.port.js';

/**
 * 모델 문서 부수 효과 포트(T-P2-605 · domain approval.ts 효과 model.confirm · model.version_edit) — 결재 상태 머신(approvals.service)이 부른다.
 *
 * 전제 조건(부르는 쪽 = approvals.service가 보장 — apply.port.ts와 같은 꼴):
 *   1. 같은 트랜잭션 핸들(tx) — 포트는 트랜잭션을 열거나 커밋하지 않는다. 포트가 던지면 문서 전이 · 이력 · 감사 · outbox까지 모두 롤백된다.
 *   2. 문서 행 업무 잠금을 이미 잡았다(appr.documents FOR UPDATE) → 그다음 버전 행을 잠근다(잠금 순서: 문서 → 버전 — 교착 없음).
 *   3. 실행자 재검사 · apprTransition 판정이 끝났다(허용). 문서는 아직 쓰지 않았다(step · rev 그대로).
 *
 * 나눔:
 *   approvals.service: 문서 step · rev · 이력 · 감사 · appr.notify outbox.
 *   포트: model.model_versions 상태(review → edit | confirmed) · snapshot_id · 다음 작업 버전 · pg_notify(model_version_state — collab이 DB를 다시 읽는 신호).
 *   문서(appr.documents.snapshot_id · hash)는 바꾸지 않는다 — 반려 · 회수 뒤에도 문서는 제출 사본을 계속 가리킨다(0009 · 601 조각).
 *
 * 버전 행이 review가 아니면(다른 경로가 이미 바꿈) 409 CONFLICT_STATE — 전부 롤백. 바인딩: approvals.module.ts { provide: APPR_MODEL_EFFECTS, useClass: ModelEffectsService }.
 */
export const APPR_MODEL_EFFECTS = Symbol('APPR_MODEL_EFFECTS');

/** 잠근 모델 문서 — 문서 행 그대로(전이 전 값) */
export interface ModelEffectDoc {
  id: string;
  /** 업무 영역(catalog.areas.id) */
  area: string | null;
  /** 제출한 모델 버전 */
  modelVer: number | null;
  snapshotId: string | null;
  snapshotHash: string | null;
}

export type ModelRecheckResult = { ok: true } | { ok: false; problems: ApplyProblem[] };

export interface ModelEffectsPort {
  /**
   * 마지막 승인 직전 재검사(02-flows §5.7 · 설계 §13.7) — 실패면 부르는 쪽이 recheck_fail 이력만 남기고 409(단계 · rev 그대로, 사전 반영 포트와 같은 처리).
   * 기본 구현은 통과 — 602(확정 신청)가 rules.modelCheck로 이 자리를 묶는다.
   */
  recheckBeforeConfirm(tx: DbTx, doc: ModelEffectDoc): Promise<ModelRecheckResult>;
  /** model.confirm — 마지막 승인: 버전 review → confirmed(snapshot_id 그대로) + 다음 작업 버전(ver + 1 · edit) + NOTIFY confirmed. 만든 다음 버전을 돌려준다 */
  confirm(tx: DbTx, doc: ModelEffectDoc): Promise<{ ver: number; nextVer: number }>;
  /** model.version_edit — 반려 · 회수: 버전 review → edit · snapshot_id 비움 + NOTIFY edit(편집 재개) */
  backToEdit(tx: DbTx, doc: ModelEffectDoc, act: 'reject' | 'withdraw'): Promise<{ ver: number }>;
}

const conflict = (reason: string, detail: Record<string, unknown> = {}) => fail('CONFLICT_STATE', { action: '처리' }, { detail: { reason, ...detail } });

@Injectable()
export class ModelEffectsService implements ModelEffectsPort {
  async recheckBeforeConfirm(_tx: DbTx, _doc: ModelEffectDoc): Promise<ModelRecheckResult> {
    // 602가 rules.modelCheck로 묶음 — 모델 문서는 602(확정 신청) 전에는 만들어지지 않아 이 자리가 열려 있는 동안 실제 경로는 없다
    return { ok: true };
  }

  async confirm(tx: DbTx, doc: ModelEffectDoc): Promise<{ ver: number; nextVer: number }> {
    const { area, ver } = await this.lockReview(tx, doc);
    const t = versionTransition('review', 'confirm');
    if (!t.ok) throw conflict('model_version_state');
    await tx.execute(sql`update model.model_versions set state = ${t.to}, rev = rev + 1, updated_at = now() where area_id = ${area}::uuid and ver = ${ver}`);
    // 확정본은 바뀌지 않는다 — 편집 재개는 다음 ver를 edit로(02-flows §5.7 · rules nextModelVersion). 내용 채우기는 602c(collab) 몫
    const n = nextModelVersion({ ver, state: t.to });
    if (!n.ok) throw conflict('model_version_state');
    await tx.execute(sql`insert into model.model_versions (area_id, ver, state, base_ver) values (${area}::uuid, ${n.ver}, ${n.state}, ${n.baseVer})`);
    await this.notify(tx, doc, area, ver, 'confirmed', t.to);
    return { ver, nextVer: n.ver };
  }

  async backToEdit(tx: DbTx, doc: ModelEffectDoc, act: 'reject' | 'withdraw'): Promise<{ ver: number }> {
    const { area, ver } = await this.lockReview(tx, doc);
    const t = versionTransition('review', act);
    if (!t.ok) throw conflict('model_version_state');
    // edit ⇔ snapshot_id 없음(model_versions_snapshot_ck) — 문서는 계속 그 스냅샷을 가리킨다
    await tx.execute(sql`update model.model_versions set state = ${t.to}, snapshot_id = null, rev = rev + 1, updated_at = now() where area_id = ${area}::uuid and ver = ${ver}`);
    await this.notify(tx, doc, area, ver, 'edit', t.to);
    return { ver };
  }

  /** 문서의 (영역, 버전) 행을 잠그고 review인지 — 없거나 다른 상태면 409(전부 롤백) */
  private async lockReview(tx: DbTx, doc: ModelEffectDoc): Promise<{ area: string; ver: number }> {
    if (!doc.area || doc.modelVer === null) throw conflict('model_version_missing');
    const { rows } = await tx.execute<{ state: ModelVersionState; snapshot_id: string | null }>(
      sql`select state, snapshot_id from model.model_versions where area_id = ${doc.area}::uuid and ver = ${doc.modelVer} for update`,
    );
    const v = rows[0];
    if (!v) throw conflict('model_version_missing');
    if (v.state !== 'review') throw conflict('model_version_state', { state: v.state });
    return { area: doc.area, ver: doc.modelVer };
  }

  private async notify(tx: DbTx, doc: ModelEffectDoc, area: string, ver: number, event: ModelVersionStateEvent, state: ModelVersionState) {
    const payload = encodeModelVersionStateNotice({ areaId: area, ver, event, state, seq: null, hash: doc.snapshotHash, docId: doc.id, at: new Date().toISOString() });
    await tx.execute(sql`select pg_notify(${MODEL_VERSION_STATE_CHANNEL}, ${payload})`);
  }
}
