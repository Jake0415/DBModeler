/**
 * 참조 엔터티(DG-R01 참조 몫 · T-P2-406c) — 노드 태그 ‘<원본 영역> · 참조’(180) · 선택하면 안내 띠 + [원본 열기](248).
 * 참조 해제(217)는 406 엔터티 지움 창이 ‘참조 해제’로 나온다. 원본 확정본 판 · [원본 v<m>로 갱신] · 참조 가져오기는 601 대기(다른 영역 확정본 조회 API 없음).
 * 문서 EntityRef에는 원본 판이 없어 태그에 v<n>을 쓰지 않는다.
 */
import { Link } from 'react-router';
import type { Area } from '@neodb/api-client';
import type { EntitySnap } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';
import { useAreas } from '../../system/useCatalog';
import { live } from '../relations/relStore';

export const selectedRef = (ctx: ModelCtx): EntitySnap | null => {
  const e = ctx.items.entities.find((x) => x.id === ctx.selected);
  return e?.ref ? e : null;
};
export const areaNameOf = (areas: Area[] | undefined, id: string) => areas?.find((a) => a.id === id)?.name ?? id;
/** 노드 머리 위 태그(180) — 원본 영역 이름은 catalog 영역 목록에서 */
export function RefTag({ e }: { e: EntitySnap }) {
  const areas = useAreas(live.ctx?.system.code ?? null).data;
  if (!e.ref) return null;
  return (
    <span className="rtag reft" title="원본 영역의 확정본을 조회 전용으로 가져온 참조">
      {areaNameOf(areas, e.ref.area)} · 참조
    </span>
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
        {src} 확정본의 참조입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.
      </div>
      <Link className="btn sm" id="ref-open" to={`/model?area=${encodeURIComponent(e.ref.area)}&focus=${encodeURIComponent(e.ref.id)}`}>
        원본 열기
      </Link>
    </div>
  );
}
