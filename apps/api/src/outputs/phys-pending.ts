/**
 * 작업본 DDL의 물리 기준(T-P3-014b — BH-ddl-042 · 044 · ERD-03). 작업본 DDL · 점검 · 변경분은 마지막 [물리에 반영] 물리 모델로 그린다(목업 app.js physicalModel 2006줄 — 모델 화면 물리 보기와 같은 집합).
 * 확정본 · 제출 사본은 그 사본 그대로라 여기를 지나지 않는다. DB를 읽지 않는 순수 함수.
 */
import { fkOf, type DdlLine, type DdlResult } from '@neodb/rules';
import type { BasisModel } from './basis.js';

type Ent = BasisModel['entities'][number];
type Attr = Ent['attrs'][number];
type Rel = BasisModel['relations'][number];

/** 물리 모델을 정하는 속성 칸(목업 SIG_A — 반영 전에는 물리에 나가지 않는다). FK는 관계의 짝(fk)으로 정해진다 */
const ATTR_SIG = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'nn', 'defaultValue'] as const;
/** 엔터티 칸 — 이름 · 테이블명 · UK(목업 physEntity) */
const ENT_SIG = ['name', 'phys', 'uks'] as const;

/** 지금 값(cur)에서 keys만 반영본(was) 값으로 — 반영본에 없는 칸은 뺀다 */
function backTo<T extends object>(cur: T, was: T, keys: readonly string[]): T {
  const out = { ...cur } as Record<string, unknown>;
  const w = was as Record<string, unknown>;
  for (const k of keys) if (k in w) out[k] = w[k]; else delete out[k];
  return out as T;
}

export interface PhysicalModel {
  model: BasisModel;
  /** 논리에서 지웠지만 물리에는 남은 것(반영 대기) */
  ghostEntities: ReadonlySet<string>;
  ghostRelations: ReadonlySet<string>;
}

/** 지금 작업본 + 마지막 반영본 → 지금 물리 모델: 논리에서 바꾼 것은 반영본 값, 추가한 것은 빠지고, 지운 것은 남는다 */
export function physicalModel(model: BasisModel, phys: BasisModel): PhysicalModel {
  const pe = new Map(phys.entities.filter((e) => !e.ref && !e.del).map((e) => [e.id, e]));
  const pr = new Map(phys.relations.filter((r) => !r.del).map((r) => [r.id, r]));
  const live = model.entities.filter((e) => !e.del);
  const liveRels = model.relations.filter((r) => !r.del);
  const ids = new Set(live.map((e) => e.id)), relIds = new Set(liveRels.map((r) => r.id));
  const entities: Ent[] = [];
  for (const e of live) {
    const was = e.ref ? undefined : pe.get(e.id);
    if (e.ref) entities.push(e);
    if (!was) continue;
    const attrs = was.attrs.filter((a) => !a.del).map((a): Attr => {
      const cur = e.attrs.find((x) => x.id === a.id && !x.del);
      return cur ? backTo(cur, a, ATTR_SIG) : a;
    });
    entities.push({ ...backTo(e, was, ENT_SIG), attrs });
  }
  const ghostE = [...pe.values()].filter((e) => !ids.has(e.id)), ghostR = [...pr.values()].filter((r) => !relIds.has(r.id));
  const relations: Rel[] = [...liveRels.flatMap((r) => { const was = pr.get(r.id); return was ? [{ ...r, ...was }] : []; }), ...ghostR];
  return {
    model: { ...model, entities: [...entities, ...ghostE], relations },
    ghostEntities: new Set(ghostE.map((e) => e.id)), ghostRelations: new Set(ghostR.map((r) => r.id)),
  };
}

const GHOST_TABLE = ' · 논리에서 지움 — 물리에 반영 대기(반영하면 이 테이블이 빠집니다)';
const GHOST_FK = ' -- 논리에서 지움 — 물리에 반영 대기';

/** 반영 대기 관계의 FK 줄 번호 — rules ddl()은 줄에 관계 id를 싣지 않으므로 자식 · FK 컬럼 · 부모로 찾는다(같은 짝의 관계가 여럿이면 관계 id 순 — ddl()이 번호를 매기는 순서) */
function ghostFkLines(lines: readonly DdlLine[], p: PhysicalModel, schema: string): Set<number> {
  const out = new Set<number>();
  if (!p.ghostRelations.size) return out;
  const byId = new Map(p.model.entities.map((e) => [e.id, e]));
  const groups = new Map<string, { child: string; tail: string; rels: string[] }>();
  for (const r of p.model.relations) {
    const f = fkOf(r, byId, p.model.extra ?? {});
    if (f.st !== 'ok') continue;
    const tail = ` FOREIGN KEY (${f.cols.join(', ')}) REFERENCES ${schema}.${byId.get(r.from)!.phys} (${f.pcols.join(', ')})`;
    const k = JSON.stringify([r.to, tail]);
    const g = groups.get(k) ?? { child: r.to, tail, rels: [] };
    g.rels.push(r.id);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    const at = lines.flatMap((l, i) => (l.entityId === g.child && l.text.startsWith('ALTER TABLE ') && l.text.includes(g.tail) ? [i] : []));
    g.rels.sort().forEach((id, k) => { if (p.ghostRelations.has(id) && at[k] !== undefined) out.add(at[k]!); });
  }
  return out;
}

/** rules ddl() 결과에 반영 대기 주석을 단다 — 머리 둘째 줄(건수) · 지운 테이블 주석 · 지운 관계의 FK 줄 끝 */
export function pendingDdl(result: DdlResult, p: PhysicalModel, o: { pending: number; schema: string }): DdlResult {
  const seen = new Set<string>();
  const fk = ghostFkLines(result.lines, p, o.schema);
  const lines = result.lines.map((l, i): DdlLine => {
    const first = l.entityId !== undefined && !seen.has(l.entityId);
    if (l.entityId !== undefined) seen.add(l.entityId);
    if (first && p.ghostEntities.has(l.entityId!)) return { ...l, text: l.text + GHOST_TABLE };
    return fk.has(i) ? { ...l, text: l.text + GHOST_FK } : l;
  });
  if (o.pending > 0) lines.splice(1, 0, { text: `-- 논리 변경 ${o.pending}건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다(마지막 [물리에 반영] 기준)`, kind: 'comment' });
  return { ...result, lines, text: lines.map((l) => l.text).join('\n'), lineCount: lines.length };
}
