// 엔터티 영역 이동 중 편집 막기(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove).
// 이동은 두 문서를 차례로 바꾸는 서버 묶음이다(move_out → move_in | move_revert). 그 사이 두 문서에서 그 엔터티(속성 · 관계 포함)를 건드린
// 사용자 쓰기는 reject 'moving'으로 받지 않는다 — 원본에서는 되돌리기(Ctrl+Z)로 지운 엔터티를 되살리는 편집이, 대상에서는 실체로 바뀔 참조 사본을
// 지우는 편집이 이동과 엇갈리지 않게. 막기는 이 프로세스 메모리(문서마다 쓰기 주인은 collab 하나)이고 기한(COLLAB_MOVE_HOLD_MS)이 지나면 저절로 풀린다
// (api가 move_in · move_revert를 보내지 못하고 멈춘 경우 — 원본은 빠진 채, 대상은 그대로: api가 결과 불명을 DB로 확인해 다시 보낸다).

/** 막는 문서 하나 — name = 문서 이름(model:<영역>:<버전>), entity = 그 문서에서의 엔터티 id, keys = 막을 항목 키(엔터티 · 속성 · 관계 id) */
export interface MoveHoldDoc { name: string; entity: string; keys: readonly string[] }

interface Hold { docs: MoveHoldDoc[]; until: number }

export interface MoveHoldChange { name: string; entity: string; on: boolean; moveKey: string }

export class MoveHolds {
  private readonly holds = new Map<string, Hold>();

  constructor(private readonly ttlMs: number, private readonly now: () => number = () => Date.now()) {}

  /** 막기 시작(같은 moveKey면 문서 · 기한을 새로) — 알릴 변화(on) */
  hold(moveKey: string, docs: readonly MoveHoldDoc[]): MoveHoldChange[] {
    this.holds.set(moveKey, { docs: docs.map((d) => ({ ...d, keys: [...new Set(d.keys)] })), until: this.now() + this.ttlMs });
    return docs.map((d) => ({ name: d.name, entity: d.entity, on: true, moveKey }));
  }

  /** 막기 풀기 — 알릴 변화(off). 없으면 빈 목록 */
  release(moveKey: string): MoveHoldChange[] {
    const h = this.holds.get(moveKey);
    if (!h) return [];
    this.holds.delete(moveKey);
    return h.docs.map((d) => ({ name: d.name, entity: d.entity, on: false, moveKey }));
  }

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
      for (const d of h.docs) if (d.name === name && keys.some((x) => d.keys.includes(x))) return k;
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
