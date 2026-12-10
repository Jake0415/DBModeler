/**
 * 다이어그램 보기(DG-R01 · T-P2-406g) 순수 판정 — 목업 model.html syncViewSel · setView 3142 ~ 3149 · vName 3162.
 * - 보기 = views 맵 항목, 배치 = pos에 그 엔터티가 있음. ‘전체’는 예약 보기 `all`(모든 엔터티), `phys`(406c 물리 배치)는 목록에서 거른다(406 조정자 결정 ⑥).
 */
import type { LiveItems } from '@neodb/model-doc';
import { ALL_VIEW, RESERVED_VIEWS } from '../edits';

export interface ViewEntry {
  id: string;
  name: string;
  count: number;
}

const userViews = (items: LiveItems) => items.views.filter((v) => !(v.id in RESERVED_VIEWS));

/** 목록 — ‘전체 · <엔터티 수>’ 다음 사용자 보기(목업 3143줄) */
export function viewList(items: LiveItems): ViewEntry[] {
  return [{ id: ALL_VIEW, name: RESERVED_VIEWS[ALL_VIEW]!, count: items.entities.length }, ...userViews(items).map((v) => ({ id: v.id, name: v.name, count: v.pos.length }))];
}

export const isUserView = (items: LiveItems, id: string): boolean => userViews(items).some((v) => v.id === id);

export function inView(items: LiveItems, viewId: string, eid: string): boolean {
  if (viewId === ALL_VIEW) return true;
  return !!items.views.find((v) => v.id === viewId)?.pos.some((p) => p.entity === eid);
}

/** 캔버스에 그릴 것 — 보기 안 엔터티 · 두 끝이 다 보기 안인 관계 · 그 보기 메모(전체면 그대로) */
export function itemsInView(items: LiveItems, viewId: string): LiveItems {
  if (viewId === ALL_VIEW) return items;
  const ids = new Set(items.views.find((v) => v.id === viewId)?.pos.map((p) => p.entity) ?? []);
  return {
    entities: items.entities.filter((e) => ids.has(e.id)),
    relations: items.relations.filter((r) => ids.has(r.from) && ids.has(r.to)),
    views: items.views,
    memos: items.memos.filter((m) => m.view === viewId),
  };
}

/** 캔버스에 실제로 그리는 것 — 물리 배치(예약 보기 phys)는 406c대로 모든 엔터티, 그 밖은 itemsInView(TP3017-R1-02) */
export function drawnItems(items: LiveItems, viewId: string): LiveItems {
  return viewId === 'phys' ? items : itemsInView(items, viewId);
}

/** 이 사용자 · 영역의 마지막 보기 기억 키 */
export const viewKey = (uid: string, area: string): string => `neodb-model-view-${uid}-${area}`;

/** 처음 보기 — 주소(?view=) → 기억 → 전체. 없거나 지운 보기 · 예약 보기는 전체(BH-model-011) */
export function initialView(items: LiveItems, url: string | null, stored: string | null): string {
  for (const id of [url, stored]) {
    if (!id) continue;
    return id === ALL_VIEW || isUserView(items, id) ? id : ALL_VIEW;
  }
  return ALL_VIEW;
}

/** 보기 이름 오류 — 빈 이름 · 겹침(자기 보기 제외 · ‘전체’ 포함)(BH-model-412) */
export function nameError(name: string, items: LiveItems, except?: string): string | null {
  const n = name.trim();
  if (!n) return '보기 이름을 입력하세요';
  if (viewList(items).some((v) => v.name === n && v.id !== except)) return `‘${n}’ 보기가 이미 있습니다`;
  return null;
}

/** 새 보기 기본 이름 ‘보기 <n>’(목업 V.length — 전체 포함 보기 수) */
export const newViewName = (items: LiveItems): string => `보기 ${viewList(items).length}`;

/** 보기 삭제 토스트(목업 model.html 3182 — BH-model-413). 단추는 [실행 취소] · [지운 항목 보기] */
export const viewDelToast = (name: string): string => `‘${name}’ 보기를 지웠습니다 · 엔터티는 그대로입니다 — 지운 항목에서 되살릴 수 있습니다`;
