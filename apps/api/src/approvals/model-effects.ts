import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice, type Dbms, type ModelCheckItem, type ModelVersionState, type ModelVersionStateEvent } from '@neodb/domain';
import { versionTransition } from '@neodb/rules';
import { checkModelOf, physModelFor, runModelCheck } from '../model-versions/model-check.ctx.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { publishLibChanged } from '../entity-library/lib-changed.js';
import { fail } from '../common/errors.js';
import type { ApplyProblem } from './apply.port.js';

/**
 * 모델 문서 부수 효과 포트(T-P2-605 · domain approval.ts 효과 model.confirm · model.version_edit) — 결재 상태 머신(approvals.service)이 부른다.
 *
 * 전제 조건(부르는 쪽 = approvals.service가 보장 — apply.port.ts와 같은 꼴):
 *   1. 같은 트랜잭션 핸들(tx) — 포트는 트랜잭션을 열거나 커밋하지 않는다. 포트가 던지면 문서 전이 · 이력 · 감사 · outbox까지 모두 롤백된다.
 *   2. 업무 잠금을 이미 잡았다 — 버전 행(FOR UPDATE) → 문서 행(appr.documents FOR UPDATE), 설계 §13.4 한 순서(approvals.service 클래스 주석 · TP3005-R1-01). 포트가 버전 행을 다시 잠가도 바로 통과.
 *   3. 실행자 재검사 · apprTransition 판정이 끝났다(허용). 문서는 아직 쓰지 않았다(step · rev 그대로).
 *
 * 나눔:
 *   approvals.service: 문서 step · rev · 이력 · 감사 · appr.notify outbox.
 *   포트: model.model_versions 상태(review → edit | confirmed) · snapshot_id · pg_notify(model_version_state — collab이 DB를 다시 읽는 신호).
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

/** rulesVer = 판정에 실제로 쓴 검수 기준 판(판정하지 않았으면 없음) */
export type ModelRecheckResult = ({ ok: true } | { ok: false; problems: ApplyProblem[] }) & { rulesVer?: number };

export interface ModelEffectsPort {
  /**
   * 마지막 승인 직전 재검사(02-flows §5.7 · 설계 §13.7) — 실패면 부르는 쪽이 recheck_fail 이력만 남기고 409(단계 · rev 그대로, 사전 반영 포트와 같은 처리).
   * 기본 구현은 통과 — 602(확정 신청)가 rules.modelCheck로 이 자리를 묶는다.
   */
  recheckBeforeConfirm(tx: DbTx, doc: ModelEffectDoc): Promise<ModelRecheckResult>;
  /** model.confirm — 마지막 승인: 버전 review → confirmed(snapshot_id 그대로) + NOTIFY confirmed. 다음 작업 버전은 만들지 않는다(D-070 1 — 명시 시작만) */
  /** by = 마지막 승인한 사람(T-P5-404 — 공통 엔터티 변경 알림 model.lib_changed 본문, 받는 사람에서 빠진다). 없으면 'system' */
  confirm(tx: DbTx, doc: ModelEffectDoc, by?: string): Promise<{ ver: number }>;
  /** model.version_edit — 반려 · 회수: 버전 review → edit · snapshot_id 비움 + NOTIFY edit(편집 재개) */
  backToEdit(tx: DbTx, doc: ModelEffectDoc, act: 'reject' | 'withdraw'): Promise<{ ver: number }>;
  /**
   * model.version_review — 모델 반려 [실행 취소](T-P3-005 · F-690): 버전 edit → review · snapshot_id = 문서 사본 + NOTIFY review(편집 잠금 복원).
   * 반려 뒤 그대로일 때만 — 버전이 edit · 사본 없음 · 묶기(freeze) 없음 · 사본 순번 뒤 갱신 없음. 아니면 false(부르는 쪽이 UNDO_CHANGED — 전부 롤백).
   */
  backToReview(tx: DbTx, doc: ModelEffectDoc): Promise<boolean>;
}

const conflict = (reason: string, detail: Record<string, unknown> = {}) => fail('CONFLICT_STATE', { action: '처리' }, { detail: { reason, ...detail } });

/**
 * 승인을 막는 항목 — 막음에서 ‘표준 연결 끊김’(attrGone)을 뺀다(FB-4 F4-03 · BH-approvals-173): 결재 중에 사전에서 삭제된 용어는 경고만 하고, 승인하면 확정본에 그대로 남는다.
 * 확정 신청은 여전히 막는다(model-versions 신청 검사 — 미준수 0건).
 */
export const confirmBlocks = (items: readonly ModelCheckItem[]): ModelCheckItem[] => items.filter((i) => i.lvl === 'block' && i.code !== 'attrGone');
/** 검증 결과 → 재검사 실패 문제(막음만). grp = 검증 묶음 — 미동기화 나눔이 이것을 본다(F-1222) */
export const recheckProblemsOf = (items: readonly ModelCheckItem[]): ApplyProblem[] =>
  items.filter((i) => i.lvl === 'block').map((i) => ({ key: [i.en, i.a].filter(Boolean).join('.') || i.grp, message: i.msg, grp: i.grp }));

@Injectable()
export class ModelEffectsService implements ModelEffectsPort {
  /**
   * 마지막 승인 직전 재검사(T-P2-602 — 설계 §13.3 ‘원본에서 다시 계산’): 문서의 제출 사본 본문 + **지금 검수 기준 · 지금 사전**으로
   * rules stdJudge → modelCheck(editing false). 막음 > 0이거나 표준 판정을 못 하면(사전을 읽지 못함) 실패 — 부르는 쪽이 recheck_fail 이력 · 409(단계 · rev 그대로).
   * 사본 행이 없는 이전 판 문서(snapshot_legacy)는 다시 계산할 원본이 없어 통과(0009 이전 — 새 문서에는 생기지 않는다).
   */
  async recheckBeforeConfirm(tx: DbTx, doc: ModelEffectDoc): Promise<ModelRecheckResult> {
    if (!doc.snapshotId) return { ok: true };
    const { rows } = await tx.execute<{ area_id: string; body: Record<string, unknown>; dbms: Dbms | null }>(
      sql`select s.area_id, s.body, y.dbms from model.snapshots s left join catalog.areas a on a.id = s.area_id
        left join catalog.systems y on y.code = a.system_code where s.id = ${doc.snapshotId}::uuid`,
    );
    const s = rows[0];
    if (!s) return { ok: false, problems: [{ key: 'snapshot', message: '제출 사본을 찾지 못했습니다' }] };
    // 검수 기준은 최신(31 §5) — 조회 재검사(approvals modelRecheck)와 같은 판. 사본의 check_ver는 기록으로만
    const policy = await loadCheckPolicy(tx);
    // 사전 조회 SQL은 세이브포인트 안에서(TP2602-04) — 실패해도 트랜잭션이 살아 있어 부르는 쪽이 recheck_fail 이력 · 감사를 쓰고 409를 낸다
    const run = await runModelCheck(tx, checkModelOf(s.body), policy, s.dbms ?? undefined, { areaId: s.area_id, savepoint: true, phys: await physModelFor(tx, s.area_id, s.body) });
    if (!run.result.stdJudged) return { ok: false, problems: [{ key: 'std', message: '사전을 읽지 못해 표준 판정을 하지 못했습니다' }] };
    const blocks = confirmBlocks(run.result.items);
    if (!blocks.length) return { ok: true, rulesVer: policy.ver };
    return {
      ok: false,
      rulesVer: policy.ver,
      problems: recheckProblemsOf(blocks),
    };
  }

  async confirm(tx: DbTx, doc: ModelEffectDoc, by = 'system'): Promise<{ ver: number }> {
    const { area, ver } = await this.lockReview(tx, doc);
    const t = versionTransition('review', 'confirm');
    if (!t.ok) throw conflict('model_version_state');
    await tx.execute(sql`update model.model_versions set state = ${t.to}, rev = rev + 1, updated_at = now() where area_id = ${area}::uuid and ver = ${ver}`);
    // D-070 1 — 확정만 한다. 다음 작업 버전은 명시적 [v<n+1> 작업 시작](model-versions startNext · model.edit · 영역 범위)으로만 연다(BH-model-060 ~ 062 · 430)
    await this.notify(tx, doc, area, ver, 'confirmed', t.to);
    // T-P5-404 — 공통 엔터티 원본 새 확정본 → 옛 판을 참조하는 사용처 영역 알림(같은 트랜잭션 — 확정이 롤백되면 함께 사라진다, TP5402-01)
    await publishLibChanged(tx, area, ver, by);
    return { ver };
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

  async backToReview(tx: DbTx, doc: ModelEffectDoc): Promise<boolean> {
    if (!doc.area || doc.modelVer === null || !doc.snapshotId) return false;
    // ① 버전 행 잠금(이 문장만) — 잠금을 기다리는 사이 커밋된 편집을 ②가 보게 한다(TP3005-02: 한 문장이면 문장 시작 시점 스냅숏의 순번으로 판정한다)
    const { rows } = await tx.execute<{ state: ModelVersionState; snapshot_id: string | null; frozen_seq: string | number | null }>(
      sql`select v.state, v.snapshot_id, v.frozen_seq from model.model_versions v where v.area_id = ${doc.area}::uuid and v.ver = ${doc.modelVer} for update`,
    );
    const v = rows[0];
    if (!v || v.state !== 'edit' || v.snapshot_id !== null || v.frozen_seq !== null) return false;
    // ② 잠근 뒤 별도 문장(READ COMMITTED — 새 스냅숏)으로 사본 순번 · 최신 편집 순번
    const { rows: seqs } = await tx.execute<{ snap_seq: string | number | null; max_seq: string | number | null }>(
      sql`select (select s.seq from model.snapshots s where s.id = ${doc.snapshotId}::uuid) as snap_seq,
            (select max(u.seq) from model.ydoc_updates u where u.area_id = ${doc.area}::uuid and u.ver = ${doc.modelVer}) as max_seq`,
    );
    const q = seqs[0];
    if (!q || q.snap_seq === null) return false;
    // 반려 뒤 편집이 있었다(사본 순번 뒤 갱신) — 되돌리면 그 편집이 결재 사본과 어긋난다(부르는 쪽이 UNDO_CHANGED · 전부 롤백)
    if (q.max_seq !== null && Number(q.max_seq) > Number(q.snap_seq)) return false;
    await tx.execute(sql`update model.model_versions set state = 'review', snapshot_id = ${doc.snapshotId}::uuid, rev = rev + 1, updated_at = now() where area_id = ${doc.area}::uuid and ver = ${doc.modelVer}`);
    await this.notify(tx, doc, doc.area, doc.modelVer, 'review', 'review');
    return true;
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
