/**
 * 참조 엔터티(DG-R01 참조 몫 · T-P2-406c · G6F08) — 노드 태그 ‘<원본 영역> v<n> · 참조’(180) · 선택하면 안내 띠 + [원본 열기](248).
 * - 원본 판 = 문서 EntityRef.ver(602m). 원본 영역의 마지막 확정본(modelVersionsList.latestConfirmed — 601)이 더 새것이면
 *   태그 ‘· 원본 v<m> 확정 — 갱신’ · 패널 띠 경고 + [원본 v<m>로 갱신](편집할 수 있을 때만 — 목업 panel 1225 · refreshRef 3215).
 * - 갱신(T-P3-042): 원본의 마지막 확정본 사본을 읽어 model-doc refreshRefCopy로 통째 바꾼다(서버가 같은 확정본과 견줘 받는다 — T-P3-041).
 *   되돌리기 대상이 아니다(F-1144 — 출처 REF_REFRESH, 토스트에 [실행 취소] 없음).
 * - 참조 해제(217)는 406 엔터티 지움 창이 ‘참조 해제’로 나온다.
 */
import { Link } from 'react-router';
import { useEffect } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient, Area } from '@neodb/api-client';
import type * as Y from 'yjs';
import { liveItems, refSourceFromSnapshot, refreshRefCopy, type EntityRef, type EntitySnap, type RefSourceAttr, type RefSourceEntity } from '@neodb/model-doc';
import { useApi } from '../../../context';
import { failureText } from '../../../session/failure';
import { getSnapshot } from '../../model-confirm/modelVersionsPort';
import type { ModelCtx } from '../registry';
import { useAreas } from '../../system/useCatalog';
import { REF_REFRESH } from '../collabPort';
import { physFkMissing } from '../phys/physView';
import { live } from '../relations/relStore';

export const selectedRef = (ctx: ModelCtx): EntitySnap | null => {
  const e = ctx.items.entities.find((x) => x.id === ctx.selected);
  return e?.ref ? e : null;
};
export const areaNameOf = (areas: Area[] | undefined, id: string) => areas?.find((a) => a.id === id)?.name ?? id;

const latestQuery = (api: ApiClient, area: string | null) => ({
  queryKey: ['model-versions', area ?? ''],
  enabled: !!area,
  staleTime: 30_000,
  queryFn: async (): Promise<number | null> => {
    const r = await api.call('modelVersionsList', { path: { areaId: area! } }).catch(() => null);
    return r && r.ok ? r.data.latestConfirmed : null;
  },
});
/**
 * F-1173(04) 갱신 뒤 원본 판을 다시 읽는다 — 사본을 읽는 사이 원본 새 판이 확정됐으면 [원본 v<n>로 갱신]을 바로 다시 보인다(캐시 30초를 기다리지 않음).
 * 판 조회를 쓰는 훅이 이 QueryClient의 무효화를 걸어 두고, refreshRef가 갱신을 적용한 뒤 원본 영역으로 부른다.
 */
const onRefreshed = new Set<(area: string) => void>();
function useRefreshedInvalidation(): void {
  const qc = useQueryClient();
  useEffect(() => {
    const f = (a: string) => void qc.invalidateQueries({ queryKey: ['model-versions', a] });
    onRefreshed.add(f);
    return () => void onRefreshed.delete(f);
  }, [qc]);
}
/** 원본 영역의 마지막 확정 판(없거나 못 읽으면 null) */
export function useLatestConfirmed(area: string | null): number | null {
  useRefreshedInvalidation();
  return useQuery(latestQuery(useApi(), area)).data ?? null;
}
/** 여러 원본 영역의 마지막 확정 판(모델 트리 ‘갱신’ 메뉴 — BH-model-407) */
export function useLatestOf(areas: readonly string[]): ReadonlyMap<string, number | null> {
  useRefreshedInvalidation();
  const api = useApi();
  const qs = useQueries({ queries: areas.map((a) => latestQuery(api, a)) });
  return new Map(areas.map((a, i) => [a, qs[i]?.data ?? null]));
}

/** 새 확정본 판(참조 판보다 새것일 때만) */
export const staleVer = (ref: EntityRef, latest: number | null): number | null => (latest !== null && (ref.ver ?? 0) < latest ? latest : null);

/** 노드 머리 위 태그(180) — 원본 영역 이름은 catalog 영역 목록에서 */
export function RefTag({ e }: { e: EntitySnap }) {
  const areas = useAreas(live.ctx?.system.code ?? null).data;
  const latest = useLatestConfirmed(e.ref?.area ?? null);
  if (!e.ref) return null;
  const st = staleVer(e.ref, latest);
  return (
    <span className={`rtag reft${st ? ' stale' : ''}`} title={`${areaNameOf(areas, e.ref.area)}${e.ref.ver ? ` v${e.ref.ver}` : ''} 확정본을 조회 전용으로 가져온 참조`}>
      {areaNameOf(areas, e.ref.area)}
      {e.ref.ver ? ` v${e.ref.ver}` : ''} · 참조{st ? ` · 원본 v${st} 확정 — 갱신` : ''}
    </span>
  );
}

/**
 * 원본 확정본 사본에서 그 엔터티(속성 포함) — 없거나 원본도 참조 사본이면 null.
 * T-P5-403 수정 2(TP5403-03 · D-169 §3): 변환은 서버(collab sourceEntity)와 같은 model-doc refSourceFromSnapshot(REF_COPY_* 칸 전부 — cls · lv · ty · uks · ix ·
 * sec · codeId 포함)을 그대로 쓴다. 속성마다 원본 속성 id를 덧붙인다(화면 표시용 — 사본 쓰기 · 대조는 REF_COPY_* 칸만 본다).
 */
export function refSource(body: Record<string, unknown>, id: string): (Omit<RefSourceEntity, 'attrs'> & { attrs: Array<RefSourceAttr & { id: string }> }) | null {
  const ents = Array.isArray(body.entities) ? (body.entities as Array<Record<string, unknown>>) : [];
  const e = ents.find((x) => x.id === id);
  const ent = e ? refSourceFromSnapshot(e) : null;
  if (!e || !ent) return null;
  const raw = e.attrs as unknown[];
  return { ...ent, attrs: ent.attrs.map((a, i) => { const r = raw[i] as { id?: unknown } | null; return { id: typeof r?.id === 'string' ? r.id : '', ...a }; }) };
}

const IF_GONE = ' — 원본에서 지워졌다면 [참조 해제]를 검토하세요';
/**
 * [원본 v<m>로 갱신] · 트리 ‘갱신’ 한 동작(BH-model-249 · 407 — 목업 refreshRef 3238 ~ 3248). 편집 판정은 부르는 쪽이 먼저 하고,
 * 원본을 읽는 사이 막힐 수 있으므로 쓰기 직전에 guard로 다시 본다. src = 원본 영역 이름.
 */
export async function refreshRef(o: {
  api: ApiClient;
  doc: Y.Doc;
  eid: string;
  me: string;
  src: string;
  toast: (text: string, type: 'success' | 'info' | 'danger') => void;
  guard: () => boolean;
}): Promise<void> {
  const find = () => liveItems(o.doc).entities.find((e) => e.id === o.eid);
  const ref = find()?.ref;
  if (!ref) return;
  const vs = await o.api.call('modelVersionsList', { path: { areaId: ref.area } }).catch(() => undefined);
  if (!vs?.ok) return o.toast(failureText('참조를 갱신', vs?.error), 'danger');
  const ver = vs.data.latestConfirmed;
  if (ver === null) return o.toast(`${o.src}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다${IF_GONE}`, 'danger');
  if ((ref.ver ?? 0) >= ver) return o.toast(`이미 원본 v${ver} 확정본과 같습니다`, 'info');
  const snap = await getSnapshot(o.api, ref.area, ver).catch(() => undefined);
  if (!snap?.ok) return o.toast(failureText('참조를 갱신', snap?.error), 'danger');
  const entity = refSource(snap.data.body, ref.id);
  if (!entity) return o.toast(`${o.src} v${ver} 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다${IF_GONE}`, 'danger');
  const before = find();
  if (!before?.ref || !o.guard()) return;
  const r = refreshRefCopy(o.doc, o.eid, { area: ref.area, id: ref.id, ver, entity }, { by: o.me }, REF_REFRESH);
  if (!r.ok) {
    if (r.reason === 'not-newer') o.toast(`이미 원본 v${before.ref.ver ?? ver} 확정본과 같습니다`, 'info');
    return;
  }
  for (const f of onRefreshed) f(ref.area); // F-1173(04) 읽는 사이 확정된 새 판이 있으면 바로 다시 알린다
  const items = liveItems(o.doc);
  const after = items.entities.find((e) => e.id === o.eid)!;
  const pkOf = (e: EntitySnap) => e.attrs.filter((a) => a.pk).map((a) => a.phys).join(',');
  const pkChg = pkOf(before) !== pkOf(after);
  const miss = pkChg ? items.relations.filter((x) => x.from === o.eid && x.kind !== 'mn' && !x.noFk && physFkMissing(items, x) !== null).length : 0;
  const pkText = pkChg ? ` · 원본 PK가 바뀌었습니다${miss ? ` — 자식 FK ${miss}건이 누락이 됐으니 [FK 만들기]로 맞추세요` : ''}` : '';
  o.toast(`‘${after.name}’ 참조를 v${before.ref.ver ?? '?'} → v${ver} 확정본으로 갱신했습니다${pkText}`, miss ? 'danger' : 'success');
}
/** 패널 안 참조 띠(248 · 249 — 목업 panel 1225 ~ 1227) */
export function RefPanelBanner({ ctx, e }: { ctx: ModelCtx; e: EntitySnap }) {
  const api = useApi();
  const areas = useAreas(ctx.system.code).data;
  const latest = useLatestConfirmed(e.ref?.area ?? null);
  if (!e.ref) return null;
  const ref = e.ref;
  const src = areaNameOf(areas, ref.area);
  const st = staleVer(ref, latest);
  const canEdit = ctx.access.state === 'show';
  const refresh = () => {
    if (!ctx.actions.guard()) return;
    void refreshRef({ api, doc: ctx.doc, eid: e.id, me: ctx.me.id, src, toast: ctx.actions.toast, guard: ctx.actions.guard });
  };
  return (
    <div className={`banner${st ? ' warning' : ''} u-mb-12`} id="rp-ref">
      <div className="grow">
        <b>
          {src} v{ref.ver ?? '?'} 확정본의 참조
        </b>
        입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.
        {st && (
          <>
            <br />
            <b>원본 v{st} 확정본</b>이 나왔습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다.
          </>
        )}
        <div className="flex u-gap-8 u-mt-8">
          <Link className="btn sm" to={`/model?area=${encodeURIComponent(ref.area)}&focus=${encodeURIComponent(ref.id)}`}>
            원본 열기
          </Link>
          {st && canEdit && (
            <button type="button" className="btn sm primary" id="ref-up" onClick={refresh}>
              원본 v{st}로 갱신
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function RefBanner({ ctx }: { ctx: ModelCtx }) {
  const areas = useAreas(ctx.system.code).data;
  const e = selectedRef(ctx);
  if (!e?.ref) return null;
  const src = areaNameOf(areas, e.ref.area);
  return (
    <div className="banner info" id="ban-ref" style={{ display: 'flex' }}>
      <div className="grow">
        {src}
        {e.ref.ver ? ` v${e.ref.ver}` : ''} 확정본의 참조입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.
      </div>
      <Link className="btn sm" id="ref-open" to={`/model?area=${encodeURIComponent(e.ref.area)}&focus=${encodeURIComponent(e.ref.id)}`}>
        원본 열기
      </Link>
    </div>
  );
}
