/**
 * 실제 작업본 기록 포트(T-P2-406r2 — 406kb API · BH-model-519 ~ 523 · D-053).
 * 호출은 @neodb/api-client 생성 operation(api.call)만 — 직접 fetch 없음.
 *   목록 modelCheckpointsList(페이지를 끝까지 · 끝에 확정본) · 조회 modelCheckpointGet + modelCheckpointChanges(baseSeq = toSeq · 남이 바꿈)
 *   되돌리기 modelCheckpointRestore — 서버(collab 묶음 checkpoint_restore)가 문서를 바꾸고, 화면은 공동 편집 갱신으로 반영한다(로컬 transactAtomic 흉내 없음).
 * 멱등 키(F-318): 결과가 불명확(네트워크 · 5xx)한 동안 같은 본문은 같은 키, 결과가 확정되면 버린다(lib/idempotency).
 * 오류 문구: 404 = 목업 cpCompare ‘그 시점을 찾지 못했습니다 …’ · 409 결재 중(LOCK_HELD · CONFLICT_FROZEN) · 확정본(CONFLICT_STATE) = BH-model-523 문구 ·
 *   RESTORE_PLAN_CHANGED = 다시 비교(again) · 403 = 목업 편집 권한 문구 / 권한 바뀜 · 그 밖은 @neodb/domain 문구 표.
 */
import type { ApiClient, ClientError, CheckpointStats, ModelCheckpointDetail } from '@neodb/api-client';
import { ERRORS, MESSAGES, TYPE_CONFLICT_MSG, formatMessage, placeholdersOf, type MessageKey } from '@neodb/domain';
import { SCHEMA_VER, fromSnapshot, isSupportedSchemaVer, toSnapshot, type Snapshot } from '@neodb/model-doc';
import { idemKeyFor, idemOutcome, idemSettle, type IdemState } from '../../../lib/idempotency';
import { actorRefused } from '../../../session/actor';
import { CHECKPOINT_KIND_LABEL, CheckpointError, NOTHING_RESTORED, type Checkpoint, type CheckpointMeta, type CheckpointPort, type CheckpointUser, type RestoreResult } from './checkpointPort';

/** 목록 한 페이지 크기 · 최대 페이지(자동 시점은 하루 하나 + 일괄 직전 — 넘으면 앞쪽만) */
const PAGE = 100;
const MAX_PAGES = 10;

export const CP_MSG = {
  notFound: '그 시점을 찾지 못했습니다 — 보관 기간이 지났거나 지워졌습니다',
  review: '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요',
  confirmed: '확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요',
  /** 일시 고정(확정 신청 처리 중 — CONFLICT_FROZEN) = 잠시 뒤 재시도(F-622) */
  frozen: '확정 신청을 처리하는 중이라 지금은 되돌릴 수 없습니다 — 잠시 후 다시 시도하세요',
  /** 서버 적용 대기(CONFLICT_STATE collab_apply_pending — 공동 편집 적용 포트 없음, F-622) */
  applyPending: '지금은 서버에서 되돌리기를 적용할 수 없습니다 — 잠시 후 다시 시도하세요',
  noEdit: '이 영역을 편집할 권한이 없습니다(모델러 · 담당 시스템) — 권한이 바뀌었으면 새로고침하세요',
  noView: '이 영역을 볼 권한이 없습니다 — 권한이 바뀌었으면 새로고침하세요',
  idem: '되돌리지 않았습니다. 같은 되돌리기 요청이 처리 중이거나 이미 다른 내용으로 처리됐습니다. 다시 비교한 뒤 되돌리세요',
} as const;

const nOf = (s: CheckpointStats | null): CheckpointMeta['n'] => (s ? { E: s.entities, A: s.attrs, R: s.relations } : null);

/** 자리 값이 없는 문구만 표에서 — 아니면 서버 message, 그것도 없으면 일시 오류 */
function knownText(e: ClientError): string {
  const key = (ERRORS as Record<string, { key: MessageKey } | undefined>)[e.code]?.key;
  if (key && placeholdersOf(MESSAGES[key].text).length === 0) return formatMessage(key);
  return e.message || formatMessage('error.server.internal');
}

/** 목록 · 조회 실패 문구 */
export function readErrorText(status: number, e: ClientError): string {
  if (status === 404) return CP_MSG.notFound;
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return formatMessage('error.permission.changed');
  if (status === 403 && (e.code === 'FORBIDDEN' || e.code === 'FORBIDDEN_SCOPE')) return CP_MSG.noView;
  return knownText(e);
}

/** 되돌리기 실패 → 창에 남길 문구 · 다시 비교 여부 */
export function restoreErrorOf(status: number, e: ClientError): { why: string; again?: boolean; plan?: boolean; quiet?: true } {
  // 행위자 거절은 셸이 한 번 안내한다 — 업무 409(결재 중 · 확정본)로 해석하지 않는다(TP3003-02)
  if (actorRefused({ status, error: e })) return { why: '', quiet: true };
  if (status === 404) return { why: CP_MSG.notFound };
  if (status === 409) {
    if (e.code === 'RESTORE_PLAN_CHANGED') return { why: formatMessage('error.restore.planChanged'), again: true, plan: true };
    if (e.code === 'LOCK_HELD') return { why: CP_MSG.review };
    if (e.code === 'CONFLICT_FROZEN') return { why: CP_MSG.frozen };
    if (e.code === 'CONFLICT_STATE') {
      // 사유별(F-622) — 확정본(confirmed · 사유 없음) · 서버 적용 대기 · 그 밖은 서버 문구
      const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
      if (reason === undefined || reason === 'confirmed') return { why: CP_MSG.confirmed };
      if (reason === 'collab_apply_pending') return { why: CP_MSG.applyPending };
      // 수정 1 TP6G7B-03: 시점이 사용 중지한 타입을 다시 씀 — 타입 중지 거절과 같은 문구
      if (reason === 'retired') return { why: TYPE_CONFLICT_MSG.retired };
      return { why: knownText(e) };
    }
    if (e.code === 'CONFLICT_DUPLICATE') return { why: CP_MSG.idem, again: true };
  }
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { why: formatMessage('error.permission.changed') };
  if (status === 403 && (e.code === 'FORBIDDEN' || e.code === 'FORBIDDEN_SCOPE')) return { why: CP_MSG.noEdit };
  // 400 VALIDATION_REQUIRED_SELECT — 고른 것이 없음(창이 먼저 막지만 서버 판정도 같은 문구)
  if (e.code === 'VALIDATION_REQUIRED_SELECT') return { why: '되돌릴 항목을 고르세요' };
  return { why: knownText(e) };
}

/**
 * 확정본 원시 본문 → Snapshot(TP2406r2-03) — collab docFromBase · confirmedSnapshot과 같은 규칙(서버가 되돌릴 때 같은 문서로 비교하도록).
 * 정규화 제출본(@neodb/rules submissionOf)은 schemaVer · meta · imp가 없고 참조 엔터티는 { id, ref }만(attrs 없음) — 빈 칸을 채우고 문서로 한 번 만들어 toSnapshot.
 * 지원하지 않는 schemaVer · 모양이 틀린 본문이면 null.
 */
function confirmedSnapshot(body: Record<string, unknown>, meta: Snapshot['meta']): Snapshot | null {
  const hasVer = body.schemaVer !== undefined;
  if (hasVer && !isSupportedSchemaVer(body.schemaVer as number)) return null;
  type E = Record<string, unknown> & { attrs?: unknown[] };
  const fill = (xs: unknown[], d: Record<string, unknown>) => xs.map((x) => ({ ...d, ...(x as Record<string, unknown>) }));
  try {
    return toSnapshot(
      fromSnapshot({
        schemaVer: hasVer ? (body.schemaVer as number) : SCHEMA_VER,
        meta,
        entities: (body.entities as E[]).map((e) => ({ name: '', phys: '', desc: '', ref: null, imp: null, ...e, attrs: Array.isArray(e.attrs) ? e.attrs : [] })),
        relations: fill(body.relations as unknown[], { imp: null, fk: [] }),
        views: fill(body.views as unknown[], { imp: null, pos: [] }),
        memos: fill(body.memos as unknown[], { imp: null, view: null }),
      } as unknown as Snapshot),
    );
  } catch {
    return null;
  }
}

/** 서버 Snapshot(본문 unknown) → model-doc Snapshot — 모양이 아니면 null. 확정본은 서버와 같은 규칙으로 정규화 */
function snapshotOf(d: ModelCheckpointDetail['snapshot'], confirmed: boolean, meta: Snapshot['meta']): Snapshot | null {
  const s = d as Partial<Snapshot>;
  if (!(Array.isArray(s.entities) && Array.isArray(s.relations) && Array.isArray(s.views) && Array.isArray(s.memos))) return null;
  return confirmed ? confirmedSnapshot(d, meta) : (d as unknown as Snapshot);
}

/** 같은 멱등 키의 앞 요청이 아직 처리 중인가(apps/api idempotency.interceptor detail.reason) */
const inProgress = (r: { ok: boolean; status: number; error?: ClientError }): boolean =>
  !r.ok && r.status === 409 && r.error?.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | undefined)?.reason === 'idempotency_in_progress';

const labelOf =(kind: Checkpoint['kind'], label: string | null) => label ?? CHECKPOINT_KIND_LABEL[kind];

export function apiCheckpointPort(api: ApiClient): CheckpointPort {
  let idem: IdemState = null;
  return {
    async list(areaId, ver) {
      const out: CheckpointMeta[] = [];
      let tail: CheckpointMeta | null = null;
      let cursor: string | undefined;
      for (let i = 0; i < MAX_PAGES; i++) {
        const r = await api.call('modelCheckpointsList', { path: { areaId, ver }, query: { limit: PAGE, ...(cursor ? { cursor } : {}) } });
        if (!r.ok) throw new CheckpointError(readErrorText(r.status, r.error), r.status);
        for (const c of r.data.items) out.push({ id: c.id, kind: c.kind, kindLabel: CHECKPOINT_KIND_LABEL[c.kind], label: labelOf(c.kind, c.label), at: c.at, by: c.by, byName: c.byName, n: nOf(c.stats) });
        const cf = r.data.confirmed;
        if (cf) tail = { id: cf.id, kind: 'confirmed', kindLabel: `v${cf.baseVer} 확정본`, label: `v${cf.baseVer} 확정본 — 마지막 확정본으로`, at: cf.at, by: null, byName: null, n: nOf(cf.stats) };
        if (!r.data.nextCursor) break;
        cursor = r.data.nextCursor;
      }
      return tail ? [...out, tail] : out;
    },
    async get(areaId, ver, cpId) {
      const path = { areaId, ver, cpId };
      const [d, ch] = await Promise.all([api.call('modelCheckpointGet', { path }), api.call('modelCheckpointChanges', { path })]);
      if (!d.ok) {
        if (d.status === 404) return null;
        throw new CheckpointError(readErrorText(d.status, d.error), d.status);
      }
      if (!ch.ok) {
        if (ch.status === 404) return null;
        throw new CheckpointError(readErrorText(ch.status, ch.error), ch.status);
      }
      const doc = snapshotOf(d.data.snapshot, d.data.kind === 'confirmed', { systemCode: '', area: areaId, ver });
      if (!doc) throw new CheckpointError(formatMessage('error.server.internal'), 500);
      const c = d.data;
      const changes = new Map<string, readonly CheckpointUser[]>(ch.data.items.map((it) => [it.itemKey, it.users]));
      const confirmed = c.kind === 'confirmed';
      return {
        id: c.id,
        kind: c.kind,
        kindLabel: confirmed ? labelOf(c.kind, c.label) : CHECKPOINT_KIND_LABEL[c.kind],
        label: labelOf(c.kind, c.label),
        at: c.at,
        by: c.by,
        byName: c.byName,
        n: nOf(c.stats),
        doc,
        baseSeq: ch.data.toSeq,
        changes,
      };
    },
    async restore(req): Promise<RestoreResult> {
      const body = req.keys === 'all' ? { mode: 'all' as const, keys: [], baseSeq: req.baseSeq } : { mode: 'pick' as const, keys: [...req.keys], baseSeq: req.baseSeq };
      const sig = JSON.stringify([req.area, req.ver, req.cp.id, body]);
      const k = idemKeyFor(idem, sig);
      idem = k.state;
      const r = await api.call('modelCheckpointRestore', { path: { areaId: req.area, ver: req.ver, cpId: req.cp.id }, body, headers: { 'Idempotency-Key': k.key } });
      // 앞 요청이 아직 처리 중(409 CONFLICT_DUPLICATE · idempotency_in_progress)이면 결과가 확정되지 않았다 — 키를 유지해 같은 본문은 같은 키로 다시 보낸다(TP2406r2-05).
      // 같은 키 · 다른 본문(idempotency_key_reused)과 그 밖의 확정 응답만 키를 버린다
      // 그사이 계정 정체가 바뀌어 다른 키가 들어섰으면(TP3003-03) 늦게 온 이 응답은 그 키를 지우지도, 앞 계정의 키를 되살리지도 않는다 —
      // 키는 계정 정체 epoch에 묶여 있어 다음 요청이 새 키를 받는다(lib/idempotency idemKeyFor)
      if (idem === k.state) idem = inProgress(r) ? idem : idemSettle(idem, idemOutcome(r));
      if (r.ok) return r.data.applied > 0 ? { ok: true, n: r.data.applied } : { ok: false, why: NOTHING_RESTORED };
      return { ok: false, ...restoreErrorOf(r.status, r.error) };
    },
  };
}
