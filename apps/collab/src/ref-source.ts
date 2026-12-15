// 참조 사본 → 원본 새 판 갱신의 근거(T-P3-041 · F-757 · BH-model-249).
// 쓰기 검증(model-doc newIssuesSince)은 서버가 원본 확정본에서 읽은 RefSource와 같은 내용일 때만 참조 사본 고침을 통과시킨다.
// 여기서는 ① 거부된 고침 가운데 원본을 읽어 볼 만한 것(원본 새 판으로 올림)을 고르고 ② 확정본 본문의 엔터티를 RefSource 모양으로 읽는다. DB 조회는 Store.refSources.
import * as Y from 'yjs';
import { type Issue, type RefSource, type RefSourceAttr, type RefSourceEntity, type StructureBaseline } from '@neodb/model-doc';

/** 읽을 원본 — 업무 영역 · 원본 엔터티 · 확정본 판 */
export interface RefWant { area: string; id: string; ver: number }
/** 서버가 읽은 원본 + 원본 영역의 시스템(열람 판정용 — 적용 직전에 본다) */
export interface FoundSource { systemCode: string; source: RefSource }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_MAX = 2_147_483_647;

/**
 * 막는 문제가 모두 ‘같은 원본의 더 높은 판으로 올린 참조 사본’이면 읽을 원본들(중복 없음), 하나라도 아니면 빈 목록 — 원본을 읽어도 어차피 거부라 조회하지 않는다.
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
    if (orig && (area !== orig.area || id !== orig.id || ver <= orig.ver)) return [];
    if (!UUID.test(area) || ver > INT_MAX) return [];
    out.set(JSON.stringify([area, id, ver]), { area, id, ver });
  }
  return [...out.values()];
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/** 확정본 본문의 엔터티 하나 → RefSource 내용. 원본도 참조 사본이면(제출본에 속성이 없음) · 모양이 틀리면 null */
export function sourceEntity(raw: unknown): RefSourceEntity | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (e.ref || typeof e.name !== 'string' || !Array.isArray(e.attrs)) return null;
  const attrs = (e.attrs as Record<string, unknown>[]).map((a) => ({
    name: str(a.name), phys: str(a.phys), type: strOrNull(a.type), len: numOrNull(a.len), scale: numOrNull(a.scale), pk: a.pk === true, nn: a.nn === true,
    dom: strOrNull(a.dom), desc: str(a.desc), ...(typeof a.defaultValue === 'string' ? { defaultValue: a.defaultValue } : {}),
  }) as RefSourceAttr);
  return { name: e.name, phys: str(e.phys), desc: str(e.desc), attrs };
}
