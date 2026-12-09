/**
 * 모델 결재 문서의 사본 정보 — 버전 · 비교 기준 · 사본 해시 · 일시 · 이전 판 · 변경 수.
 * ApprovalSummary/Detail에 ver · snapshotId · snapshotHash가 없어(계약에 없는 칸 — D-042 ②) 있으면 그것을 먼저,
 * 없으면 영역 버전 목록(modelVersionsList — 그 문서를 가리키는 버전)과 제출 사본 항목 첫 쪽(changed=true · limit 1 — total · snapshotHash · baseVer · baseHash)에서 읽는다.
 */
import { useQuery } from '@tanstack/react-query';
import type { ApprovalDetail } from '@neodb/api-client';
import { useApi } from '../../../context';
import { listSnapshotItems } from '../../model-confirm/modelVersionsPort';
import { fetchVersions, versionsKey } from '../../model-confirm/useConfirmCtl';

export interface ModelDocInfo {
  ver: number | null;
  base: number | null;
  baseHash: string | null;
  /** sha256: 접두 꼴 그대로 */
  hash: string | null;
  /** 제출 일시 */
  at: string | null;
  legacy: boolean;
  /** 비교 기준 대비 변경 줄 수 — 모르면 null */
  changed: number | null;
  /** 제출 사본 항목을 볼 수 없음(404) */
  gone: boolean;
}

/** 비교 기준 대비 변경 줄 수 — 직전 확정본이 없으면 짝지을 대상이 없어 0(목업 siRows 566줄: !prev → same), 모르면 null */
export const changedOf = (page: { baseVer: number | null; total: number } | null): number | null => (page ? (page.baseVer ? page.total : 0) : null);

export function useModelDocInfo(d: ApprovalDetail | null | undefined): ModelDocInfo | null {
  const api = useApi();
  const model = d && d.type === 'model' ? d : null;
  const area = model?.area ?? '';
  const vq = useQuery({ queryKey: versionsKey(area), queryFn: () => fetchVersions(api, area), enabled: !!model && !!area, retry: false });
  const cq = useQuery({
    queryKey: ['snap-items-changed', model?.id ?? ''],
    queryFn: async () => {
      const r = await listSnapshotItems(api, model!.id, { changed: true, limit: 1 });
      return r.ok ? { ok: true as const, page: r.data } : { ok: false as const, status: r.status };
    },
    enabled: !!model,
  });
  if (!model) return null;
  const ex = model;
  const item = vq.data?.items.find((x) => x.docId === model.id);
  const sm = item?.snapshot ?? null;
  const page = cq.data?.ok ? cq.data.page : null;
  return {
    ver: ex.ver ?? item?.ver ?? null,
    base: page ? page.baseVer : (sm?.baseVer ?? null),
    baseHash: page ? page.baseHash : (sm?.baseHash ?? null),
    hash: ex.snapshotHash ?? page?.snapshotHash ?? sm?.hash ?? null,
    at: sm?.at ?? model.createdAt,
    legacy: !!ex.snapshotLegacy || sm?.origin === 'legacy',
    changed: changedOf(page),
    gone: cq.data?.ok === false && cq.data.status === 404,
  };
}
