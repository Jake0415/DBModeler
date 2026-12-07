/**
 * 확정본 · 제출 사본 열람 판정(목업 model.html 276 ~ 290 · 2700 · 2821 ~ 2850줄 — BH-model-004 ~ 008 · 123 · 124 · 499).
 * - ?snap= 빈 값 · 모델 문서 아님 · 없는(또는 존재를 숨긴 — 404 APPR_HIDDEN_ERROR) 문서 = ‘열 수 없음’(작업본으로 대신하지 않음)
 * - 다른 영역 문서 = 그 영역 주소로 바꿈(approvalsGet area)
 * - 숨겨진 문서 · 사본(404)은 없는 문서와 같은 ‘열 수 없음’(존재를 드러내지 않음 — F-449 계약), 403(권한 · 범위 밖)만 ‘열람 제한’
 * - 볼 수 있으면 modelVersionsGetSnapshot(문서의 snapshotId 우선 — 계약에 없으면 버전 목록에서 그 문서의 버전 · 사본)
 * - ?snap= 없이 검토 중 영역을 신청자 · 결재선이 아닌 사람(버전 snapshot = null)이 열면 마지막 확정본, 없으면 ‘열람 제한’
 * 캔버스 그리기는 406(조회 전용 — snapshot.body).
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { ApiClient } from '@neodb/api-client';
import { useApi } from '../../context';
import { isLive } from '../approvals/apprRules';
import type { SnapView } from './confirmRules';
import { getSnapshot, modelDocExtra, type ModelVersionList } from './modelVersionsPort';

export type SnapPlan = SnapView | { kind: 'redirect'; to: string };

class SnapLoadError extends Error {}

export async function loadSnapView(api: ApiClient, areaId: string, snap: string | null, list: ModelVersionList): Promise<SnapPlan> {
  const cur = list.items[0] ?? null;
  if (snap === null) {
    if (!cur || cur.state === 'edit') return { kind: 'work' };
    if (cur.state === 'review' && !cur.snapshot) {
      const base = list.latestConfirmed;
      const s = base ? await getSnapshot(api, areaId, base) : null;
      return { kind: 'reviewHidden', ver: cur.ver, base: s?.ok ? base : null, snapshot: s?.ok ? s.data : null };
    }
    const s = await getSnapshot(api, areaId, cur.ver, { snapshotId: cur.snapshot?.id ?? null });
    if (cur.state === 'confirmed') return { kind: 'confirmed', ver: cur.ver, docId: cur.docId, snapshot: s.ok ? s.data : null };
    const d = cur.docId ? await api.call('approvalsGet', { path: { id: cur.docId } }) : null;
    return { kind: 'review', ver: cur.ver, docId: cur.docId, step: d?.ok ? d.data.step : null, snapshot: s.ok ? s.data : null };
  }
  if (snap === '') return { kind: 'bad', value: '(빈 값)' };
  const d = await api.call('approvalsGet', { path: { id: snap } });
  if (!d.ok) {
    if (d.status === 404) return { kind: 'bad', value: snap };
    if (d.status === 403) return { kind: 'hidden', docId: snap, live: false };
    throw new SnapLoadError(d.error.message);
  }
  const doc = d.data;
  if (doc.type !== 'model') return { kind: 'bad', value: snap };
  if (doc.area && doc.area !== areaId) return { kind: 'redirect', to: `/model?area=${encodeURIComponent(doc.area)}&snap=${encodeURIComponent(snap)}` };
  const ex = modelDocExtra(doc);
  const item = list.items.find((x) => x.docId === snap);
  const ver = ex.ver ?? item?.ver;
  if (!ver) return { kind: 'unknown', docId: snap };
  const s = await getSnapshot(api, areaId, ver, { snapshotId: ex.snapshotId ?? item?.snapshot?.id ?? null, hash: ex.snapshotHash ?? null });
  if (!s.ok) {
    // 계약(F-449 · TP2601-05): 숨겨진 사본과 없는 사본은 같은 404 — 존재를 드러내지 않고 ‘열 수 없음’과 같게. 403은 공통 거절(권한 · 범위 밖)
    if (s.status === 404) return { kind: 'bad', value: snap };
    if (s.status === 403) return { kind: 'hidden', docId: snap, live: isLive(doc.step) };
    throw new SnapLoadError(s.error.message);
  }
  const latestDocId = list.items.find((x) => x.ver === list.latestConfirmed)?.docId ?? null;
  return { kind: 'snap', ver, docId: snap, done: doc.step === 'done', step: doc.step, snapshot: s.data, workVer: cur?.ver ?? ver, workState: cur?.state ?? null, latestDocId };
}

/** 화면용 — 버전 목록이 바뀌면(신청 · 회수 뒤 다시 읽기) 같이 다시 판정한다. 다른 영역 주소면 그 주소로 바꾼다(기록에 쌓지 않음) */
export function useSnapView(areaId: string, snap: string | null, list: ModelVersionList | null, listAt: number): SnapView {
  const api = useApi();
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ['model-snap', areaId, snap, listAt],
    queryFn: () => loadSnapView(api, areaId, snap, list!),
    enabled: !!list,
    staleTime: Infinity,
  });
  const plan = q.data;
  useEffect(() => {
    if (plan?.kind === 'redirect') void nav(plan.to, { replace: true });
  }, [plan, nav]);
  if (!plan || plan.kind === 'redirect') return q.isError ? { kind: 'bad', value: snap ?? '' } : { kind: 'loading' };
  return plan;
}
