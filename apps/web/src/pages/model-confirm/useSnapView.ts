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
import { getSnapshot, type ModelVersionList } from './modelVersionsPort';
import { HIDDEN_RETRY_MS, listAfterHidden, snapKeyPrefix, useHiddenAt } from './hiddenGate';

export type SnapPlan = SnapView | { kind: 'redirect'; to: string };

class SnapLoadError extends Error {}

export async function loadSnapView(api: ApiClient, areaId: string, snap: string | null, list: ModelVersionList): Promise<SnapPlan> {
  const cur = list.items[0] ?? null;
  if (snap === null) {
    if (!cur || cur.state === 'edit') return { kind: 'work' };
    if (cur.state === 'review' && !cur.snapshot) {
      const base = list.latestConfirmed;
      const s = base ? await getSnapshot(api, areaId, base) : null;
      // TP2604f-01(BH-model-008): 확정본 사본 조회의 일시 오류(503 · 네트워크 등)는 ‘확정본 없음’으로 굳히지 않는다 — 오류로 두어 다시 시도.
      // 없음(404) · 거절(403)만 ‘열람 제한’으로 확정
      if (s && !s.ok && s.status !== 404 && s.status !== 403) throw new SnapLoadError(s.error.message);
      return { kind: 'reviewHidden', ver: cur.ver, base: s?.ok ? base : null, snapshot: s?.ok ? s.data : null };
    }
    const s = await getSnapshot(api, areaId, cur.ver, { snapshotId: cur.snapshot?.id ?? null });
    if (cur.state === 'confirmed') {
      // D-063: 확정본 docId는 볼 수 없는 승인 문서일 수 있다 — 결재 문서를 못 보면 결재 링크만 숨긴다
      const c = cur.docId ? await api.call('approvalsGet', { path: { id: cur.docId } }) : null;
      return { kind: 'confirmed', ver: cur.ver, docId: cur.docId, snapshot: s.ok ? s.data : null, ...(c && !c.ok ? { docHidden: true } : {}) };
    }
    const d = cur.docId ? await api.call('approvalsGet', { path: { id: cur.docId } }) : null;
    return { kind: 'review', ver: cur.ver, docId: cur.docId, step: d?.ok ? d.data.step : null, snapshot: s.ok ? s.data : null };
  }
  if (snap === '') return { kind: 'bad', value: '(빈 값)' };
  const d = await api.call('approvalsGet', { path: { id: snap } });
  if (!d.ok) {
    if (d.status === 404 || d.status === 403) {
      // BH-model-007 · D-063: 승인된 확정본은 결재 문서를 못 봐도 모델 조회 범위로 열린다 — 버전 목록의 확정 버전(docId = 이 문서)과 사본 API로 판정, 결재 링크는 숨김.
      // 결재 중 · 반려 · 회수 사본은 목록에 확정 버전으로 이어지지 않으므로 지금처럼(D-061)
      const open = await confirmedCopy(api, areaId, snap, list);
      if (open) return open;
    }
    if (d.status === 404) return { kind: 'bad', value: snap };
    if (d.status === 403) return { kind: 'hidden', docId: snap, live: false };
    throw new SnapLoadError(d.error.message);
  }
  const doc = d.data;
  if (doc.type !== 'model') return { kind: 'bad', value: snap };
  if (doc.area && doc.area !== areaId) return { kind: 'redirect', to: `/model?area=${encodeURIComponent(doc.area)}&snap=${encodeURIComponent(snap)}` };
  const ex = doc;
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

/** 결재 문서를 볼 수 없을 때 — 목록에서 그 문서로 확정된 버전을 찾아 확정본 사본을 연다(없거나 사본이 확정본이 아니면 null) */
async function confirmedCopy(api: ApiClient, areaId: string, snap: string, list: ModelVersionList): Promise<SnapView | null> {
  const item = list.items.find((x) => x.docId === snap && x.state === 'confirmed' && x.snapshot);
  if (!item) return null;
  const s = await getSnapshot(api, areaId, item.ver, { snapshotId: item.snapshot!.id });
  if (!s.ok) {
    if (s.status === 404 || s.status === 403) return null;
    throw new SnapLoadError(s.error.message);
  }
  if (s.data.kind !== 'confirmed') return null;
  const cur = list.items[0] ?? null;
  const latestDocId = list.items.find((x) => x.ver === list.latestConfirmed)?.docId ?? null;
  return { kind: 'snap', ver: item.ver, docId: snap, done: true, step: 'done', snapshot: s.data, workVer: cur?.ver ?? item.ver, workState: cur?.state ?? null, latestDocId, docHidden: true };
}

/** 화면용 — 버전 목록이 바뀌면(신청 · 회수 뒤 다시 읽기) 같이 다시 판정한다. 다른 영역 주소면 그 주소로 바꾼다(기록에 쌓지 않음) */
export function useSnapView(areaId: string, snap: string | null, list: ModelVersionList | null, listAt: number): SnapView {
  const api = useApi();
  const nav = useNavigate();
  // TP2604f-03: 열람 거부(review-hidden) 뒤에는 거부 뒤에 받은 목록으로만 다시 판정한다 — 그 전 목록으로 제출본 사본이 캐시에 다시 들어오지 않게
  const hiddenAt = useHiddenAt(areaId);
  const q = useQuery({
    queryKey: [...snapKeyPrefix(areaId), snap, listAt],
    queryFn: () => loadSnapView(api, areaId, snap, list!),
    enabled: !!list && listAfterHidden(listAt, hiddenAt),
    staleTime: Infinity,
    // 작업본 주소(snap 없음)의 판정이 일시 오류면 목록 조회와 같은 간격으로 다시 시도(TP2604f-01) — 그동안 화면은 판정 대기(빈 캔버스)
    refetchInterval: (query) => (snap === null && query.state.status === 'error' ? HIDDEN_RETRY_MS : false),
    // 목록을 다시 읽는 동안(새 listAt 키) 같은 주소의 앞 판정을 유지 — 띠 · 버튼이 깜박여 사라지지 않게.
    // 단 열람 거부 전에 받은 목록의 판정(제출본을 보던 것)은 이어 쓰지 않는다(TP2604f-03)
    placeholderData: (prev, prevQuery) => {
      const k = prevQuery?.queryKey as readonly unknown[] | undefined;
      return k && k[2] === snap && listAfterHidden(Number(k[3]), hiddenAt) && listAfterHidden(listAt, hiddenAt) ? prev : undefined;
    },
  });
  const plan = q.data;
  useEffect(() => {
    if (plan?.kind === 'redirect') void nav(plan.to, { replace: true });
  }, [plan, nav]);
  if (!plan || plan.kind === 'redirect') return q.isError && snap !== null ? { kind: 'bad', value: snap } : { kind: 'loading' };
  return plan;
}
