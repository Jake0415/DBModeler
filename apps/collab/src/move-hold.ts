// 엔터티 영역 이동 중 편집 막기(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove).
// 이동은 두 문서를 차례로 바꾸는 서버 묶음이다(move_out → move_in | move_revert). 그 사이 두 문서에서 그 엔터티(속성 · 관계 포함)를 건드린
// 사용자 쓰기는 reject 'moving'으로 받지 않는다 — 원본에서는 되돌리기(Ctrl+Z)로 지운 엔터티를 되살리는 편집이, 대상에서는 실체로 바뀔 참조 사본을
// 지우는 편집이 이동과 엇갈리지 않게. 막기는 이 프로세스 메모리(문서마다 쓰기 주인은 collab 하나)이고 기한(COLLAB_MOVE_HOLD_MS)이 지나면 저절로 풀린다
// (api가 move_in · move_revert를 보내지 못하고 멈춘 경우 — 원본은 빠진 채, 대상은 그대로: api가 결과 불명을 DB로 확인해 다시 보낸다).
// (F-1609 · F-1617) 메모리 막기는 DB 미완료 기록(빼기 행만 있는 이동)과 주기적으로 맞춘다 — MoveRecovery.syncHolds: 재시작 · 다른 인스턴스의 이동은
// 열린 원본 문서에 막기를 걸고, 다른 인스턴스가 끝낸 이동의 막기는 푼다(기한 없이 붙든 keep 막기 포함).

import * as Y from 'yjs';
import { relationsMap, viewsMap } from '@neodb/model-doc';

type AnyType = Y.AbstractType<unknown>;

/**
 * (수정 1 TP5103-03) 트랜잭션이 건드린 엔터티 — 항목 키(itemKeysOfTransaction)는 좌표를 보기 id로, 새 관계를 관계 id로만 센다.
 * 이동 막기는 엔터티 단위라 ① 보기 좌표(pos 맵의 엔터티 id — 보기나 pos 맵을 새로 만들었으면 그 안의 모든 좌표) ② 바뀐 관계(keys 가운데 관계 id)의 양 끝 엔터티를 더한다.
 * 관계 끝은 트랜잭션을 적용한 문서 기준(새로 잇는 관계 · 끝을 바꾼 관계 모두).
 */
export function moveTouchedEntities(tr: Y.Transaction, keys: readonly string[]): string[] {
  const views = viewsMap(tr.doc) as unknown as AnyType, rels = relationsMap(tr.doc);
  const out = new Set<string>();
  const addPos = (v: unknown): void => {
    const pos = v instanceof Y.Map ? v.get('pos') : undefined;
    if (pos instanceof Y.Map) pos.forEach((_p, id) => out.add(id));
  };
  const parentOf = (t: AnyType): unknown => t._item?.parent ?? null;
  for (const [type, subs] of tr.changed as Map<AnyType, Set<string | null>>) {
    if (type === views) { for (const k of subs) if (k !== null) addPos((views as unknown as Y.Map<unknown>).get(k)); continue; }
    // 보기 맵 안의 pos 칸을 통째로 넣음
    if (parentOf(type) === views) { if (subs.has('pos')) addPos(type); continue; }
    // pos 맵의 좌표 칸
    if (type._item?.parentSub === 'pos' && parentOf(parentOf(type) as AnyType) === views) for (const k of subs) if (k !== null) out.add(k);
  }
  for (const k of keys) {
    const r = rels.get(k);
    if (!(r instanceof Y.Map)) continue;
    for (const end of ['from', 'to']) { const v = r.get(end); if (typeof v === 'string') out.add(v); }
  }
  return [...out];
}

/** 막는 문서 하나 — name = 문서 이름(model:<영역>:<버전>), entity = 그 문서에서의 엔터티 id, keys = 막을 항목 키(엔터티 · 속성 · 관계 id) */
export interface MoveHoldDoc { name: string; entity: string; keys: readonly string[] }

interface Hold { docs: MoveHoldDoc[]; until: number }

export interface MoveHoldChange { name: string; entity: string; on: boolean; moveKey: string }

export class MoveHolds {
  private readonly holds = new Map<string, Hold>();

  constructor(private readonly ttlMs: number, private readonly now: () => number = () => Date.now()) {}

  /** 막기 시작(같은 moveKey면 문서 · 기한을 새로) — 알릴 변화(on). ttlMs = 이 막기만의 기한(T-P6-303 영역 작업본 막기 — AREA_HOLD_TTL_MS) */
  hold(moveKey: string, docs: readonly MoveHoldDoc[], ttlMs: number = this.ttlMs): MoveHoldChange[] {
    this.holds.set(moveKey, { docs: docs.map((d) => ({ ...d, keys: [...new Set(d.keys)] })), until: this.now() + ttlMs });
    return docs.map((d) => ({ name: d.name, entity: d.entity, on: true, moveKey }));
  }

  /** 막기 풀기 — 알릴 변화(off). 없으면 빈 목록 */
  release(moveKey: string): MoveHoldChange[] {
    const h = this.holds.get(moveKey);
    if (!h) return [];
    this.holds.delete(moveKey);
    return h.docs.map((d) => ({ name: d.name, entity: d.entity, on: false, moveKey }));
  }

  /**
   * (수정 2 TP5103-01) 원본 복구가 끝나지 않은 이동 — 기한 없이 붙든다(복구 move_revert 커밋 · release로만 풀림). 막기가 없으면 false
   */
  keep(moveKey: string): boolean {
    const h = this.holds.get(moveKey);
    if (!h) return false;
    h.until = Number.POSITIVE_INFINITY;
    return true;
  }

  has(moveKey: string): boolean { return this.holds.has(moveKey); }

  /** 지금 가진 막기의 이동 키(F-1617 — DB 대조용) */
  keys(): string[] { return [...this.holds.keys()]; }

  /** 기한이 지난 막기를 푼다 — 알릴 변화(off) */
  expire(): MoveHoldChange[] {
    const t = this.now();
    const out: MoveHoldChange[] = [];
    for (const [k, h] of [...this.holds]) if (h.until <= t) out.push(...this.release(k));
    return out;
  }

  /** 이 문서에서 keys 가운데 막힌 것이 있으면 그 이동 키, 없으면 null(기한 지난 막기는 보지 않는다) */
  blocked(name: string, keys: readonly string[]): string | null {
    const t = this.now();
    for (const [k, h] of this.holds) {
      if (h.until <= t) continue;
      // T-P6-303: keys ['*'] = 문서 전체 막기(영역 옮기기 · 복제 — area-hold 경로)
      for (const d of h.docs) if (d.name === name && keys.length > 0 && (d.keys.includes('*') || keys.some((x) => d.keys.includes(x)))) return k;
    }
    return null;
  }

  /** 이 문서에 지금 걸린 막기(접속 직후 알림용) */
  activeOn(name: string): MoveHoldChange[] {
    const t = this.now();
    const out: MoveHoldChange[] = [];
    for (const [k, h] of this.holds) if (h.until > t) for (const d of h.docs) if (d.name === name) out.push({ name, entity: d.entity, on: true, moveKey: k });
    return out;
  }

  get size(): number { return this.holds.size; }
}
