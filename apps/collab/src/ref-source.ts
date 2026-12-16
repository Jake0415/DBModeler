// 참조 사본 → 원본 새 판 갱신의 근거(T-P3-041 · F-757 · BH-model-249).
// 쓰기 검증(model-doc newIssuesSince)은 서버가 원본 확정본에서 읽은 RefSource와 같은 내용일 때만 참조 사본 고침을 통과시킨다.
// 여기서는 ① 거부된 고침 가운데 원본을 읽어 볼 만한 것(원본 새 판으로 올림)을 고르고 ② 확정본 본문의 엔터티를 RefSource 모양으로 읽는다. DB 조회는 Store.refSources.
import * as Y from 'yjs';
import { refSourceFromSnapshot, type Issue, type RefSource, type RefSourceEntity, type StructureBaseline } from '@neodb/model-doc';

/** 읽을 원본 — 업무 영역 · 원본 엔터티 · 확정본 판 */
export interface RefWant { area: string; id: string; ver: number }
/** 서버가 읽은 원본 + 원본 영역의 시스템(열람 판정용 — 적용 직전에 본다) */
export interface FoundSource { systemCode: string; source: RefSource }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_MAX = 2_147_483_647;

/**
 * 막는 문제가 모두 ‘같은 원본의 다른 판으로 바꾼 참조 사본’이면 읽을 원본들(중복 없음), 하나라도 아니면 빈 목록 — 원본을 읽어도 어차피 거부라 조회하지 않는다.
 * 더 높은 판 = 원본 새 판 갱신, 더 낮은 판 = 그 갱신의 실행 취소(수정 1 TP5403-04 — 옛 판 확정본을 읽어 돌아온 내용과 견준다).
 * 값은 편집자가 보낸 것이므로 DB 칸 모양(uuid · integer)에 맞지 않으면 없는 원본으로 본다.
 */
export function refWants(base: StructureBaseline, after: Y.Doc, blocking: readonly Issue[]): RefWant[] {
  const out = new Map<string, RefWant>();
  for (const i of blocking) {
    if (i.code !== 'ref-modified' || !i.path.startsWith('entities.')) return [];
    const eid = i.path.slice('entities.'.length);
    const orig = base.refOrig?.get(eid);
    const e = after.getMap('entities').get(eid);
    const ref = (e instanceof Y.Map ? e.get('ref') : null) as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
    // T-P5-103 참조 가져오기 — 기준선에 없던 새 참조 사본도 그 원본 확정본을 읽어 다시 판정한다
    const fresh = !base.refs.has(eid);
    if ((!orig && !fresh) || !ref || typeof ref !== 'object') return [];
    const { area, id, ver } = ref;
    if (typeof area !== 'string' || typeof id !== 'string' || typeof ver !== 'number' || !Number.isInteger(ver) || ver < 1) return [];
    // 수정 2 D-170: 일반 편집의 판 내리기는 어떤 근거로도 받지 않는다 — 낮은 판은 읽지 않는다(새 판 갱신만)
    if (orig && (area !== orig.area || id !== orig.id || ver <= orig.ver)) return [];
    if (!UUID.test(area) || ver > INT_MAX) return [];
    out.set(JSON.stringify([area, id, ver]), { area, id, ver });
  }
  return [...out.values()];
}

/**
 * D-175(951 P5A-2) 같은 시스템 판정 대상 — 기준선에 없던 참조 사본(ref 칸이 비어 있지 않음)과 그 원본 영역 id.
 * 수정 1 TP5412-01: 지운 상태로 들어온 새 사본도 넣는다 — 저장되면 기준선에 들어가 뒤의 복원은 새 사본이 아니어서 검사를 건너뛰기 때문(첫 저장 때 판정).
 * 영역 값은 편집자가 보낸 것이므로 uuid 형식이 아니면 area = null(조회하지 않고 거부). id 순.
 */
export function newRefAreas(base: StructureBaseline, after: Y.Doc): { id: string; area: string | null }[] {
  const ents = after.getMap('entities');
  const out: { id: string; area: string | null }[] = [];
  for (const id of [...ents.keys()].sort()) {
    const e = ents.get(id);
    if (base.refs.has(id) || !(e instanceof Y.Map)) continue;
    const ref = e.get('ref') as { area?: unknown } | null | undefined;
    if (ref == null) continue;
    const area = typeof ref === 'object' && typeof ref.area === 'string' && UUID.test(ref.area) ? ref.area : null;
    out.push({ id, area });
  }
  return out;
}

/**
 * 확정본 본문의 엔터티 하나 → RefSource 내용. 원본도 참조 사본이면(제출본에 속성이 없음) · 모양이 틀리면 null.
 * 읽는 칸은 model-doc 사본 칸 목록(REF_COPY_ENTITY_KEYS · REF_COPY_ATTR_KEYS — 수정 1 TP5403-03, D-169 §3 확정본 엔터티 전체) — 복사 · 대조와 같은 목록.
 */
export function sourceEntity(raw: unknown): RefSourceEntity | null {
  return refSourceFromSnapshot(raw);
}
