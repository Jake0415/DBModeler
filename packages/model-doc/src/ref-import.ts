// 참조 가져오기 편집(T-P5-103 · 101 계약 modelRefsListCandidates — 가져오기 자체는 공동 편집 문서 편집).
// 같은 시스템 다른 영역의 최신 확정본 엔터티를 참조 사본으로 넣는다: ref = EntityRef { area: 원본 영역, id: 원본 엔터티, ver: 원본 확정본 판 },
// 내용 = 그 확정본의 엔터티(RefSource — ref-refresh와 같은 모양). 가져올 수 있는지 · 로컬 id는 @neodb/domain refImportJudge가 판정한다(화면 · 서버 같은 함수).
// 쓰기 검증: collab은 사용자 갱신에 ValidateOptions.newRefs를 켜고, 서버가 원본 확정본에서 읽은 RefSource와 같은 새 참조 사본만 통과시킨다(validate.ts).
import * as Y from 'yjs';
import { addEntity, addView, entitiesMap, viewsMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { RESERVED_VIEWS, nextEntitySeq } from './edits.js';
import { isRefVer } from './mark-values.js';
import { isLive } from './snapshot.js';
import { newId, type AttrInput } from './schema.js';
import { refAttrFields, refEntityInput, type RefSource } from './ref-refresh.js';

/** 가져올 것 하나 — localId = 이 문서에 넣을 엔터티 id(domain refImportJudge가 준 값 · 생략하면 원본 id), x · y = 놓을 자리(view 생략 = ‘전체’) */
export interface RefImportItem { source: RefSource; localId?: string; x: number; y: number; view?: string }
export type RefImportFailReason = 'format' | 'same-area' | 'already-ref' | 'id-taken';
export type RefImportResult = { ok: true; ids: string[] } | { ok: false; reason: RefImportFailReason; id: string };
export interface RefImportOptions { newId?: () => string }

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 참조 사본 속성 — 원본 확정본 속성 칸 그대로(ref-refresh REF_COPY_ATTR_KEYS — refContentPrint가 견주는 칸), 순번 1, 2, … */
function refAttrs(src: RefSource, mk: () => string): AttrInput[] {
  return src.entity.attrs.map((a, i) => {
    const f = refAttrFields(a);
    return { ...(f as Omit<AttrInput, 'id'>), id: mk(), ord: i + 1, imp: null, defaultValue: (f.defaultValue as string | undefined) ?? null };
  });
}

/**
 * 참조 사본 여러 개를 한 갱신으로 넣는다(한 되돌리기 단위 — createModelUndo.step). 하나라도 막히면 아무것도 넣지 않고 그 이유:
 * format 근거 형식 오류(판 · 내용 · 좌표) · same-area 이 문서 영역의 원본 · already-ref 같은 원본(영역 + id)을 이미 참조함(같은 호출 안 중복 포함) ·
 * id-taken 넣을 id가 이미 문서에 있음(지운 엔터티 포함 — 안정 id는 한 번만).
 */
export function importRefCopies(doc: Y.Doc, items: readonly RefImportItem[], opts: RefImportOptions = {}, origin?: unknown): RefImportResult {
  if (!items.length) return { ok: true, ids: [] };
  const here = String(doc.getMap('meta').get('area') ?? '');
  const refs = new Set<string>();
  entitiesMap(doc).forEach((e) => {
    const r = isLive(e) ? (e.get('ref') as { area?: unknown; id?: unknown } | null | undefined) : null;
    if (r && typeof r === 'object') refs.add(JSON.stringify([r.area, r.id]));
  });
  const used = new Set<string>();
  for (const it of items) {
    const s = it.source;
    const id = it.localId ?? s?.id;
    if (!s || typeof s.area !== 'string' || typeof s.id !== 'string' || !isRefVer(s.ver) || !s.entity || typeof s.entity.name !== 'string' || !Array.isArray(s.entity.attrs)
      || typeof id !== 'string' || !id || !fin(it.x) || !fin(it.y)) return { ok: false, reason: 'format', id: String(id ?? '') };
    if (s.area === here) return { ok: false, reason: 'same-area', id };
    const k = JSON.stringify([s.area, s.id]);
    if (refs.has(k)) return { ok: false, reason: 'already-ref', id };
    if (entitiesMap(doc).has(id) || used.has(id)) return { ok: false, reason: 'id-taken', id };
    refs.add(k);
    used.add(id);
  }
  const mk = opts.newId ?? newId;
  return transactAtomic(doc, (w) => {
    const ids: string[] = [];
    for (const it of items) {
      const s = it.source;
      const attrs = refAttrs(s, mk);
      const id = addEntity(w, {
        id: it.localId ?? s.id, name: s.entity.name, phys: s.entity.phys, desc: s.entity.desc, imp: null,
        ref: { area: s.area, id: s.id, ver: s.ver }, attrs, seq: nextEntitySeq(w),
        ...refEntityInput(s.entity, attrs.map((a) => a.id!)), // TP5403-03 단계 · 유형 · 분류 · UK · 인덱스(D-169 §3)
      });
      const viewId = it.view ?? 'all';
      let v = viewsMap(w).get(viewId);
      if (!(v instanceof Y.Map)) {
        const name = Object.prototype.hasOwnProperty.call(RESERVED_VIEWS, viewId) ? RESERVED_VIEWS[viewId] : undefined;
        if (!name) throw new Error(`보기 ${viewId}가 없습니다`);
        addView(w, { id: viewId, name });
        v = viewsMap(w).get(viewId)!;
      }
      (v.get('pos') as Y.Map<{ x: number; y: number }>).set(id, { x: it.x, y: it.y });
      ids.push(id);
    }
    return { ok: true as const, ids };
  }, origin);
}
