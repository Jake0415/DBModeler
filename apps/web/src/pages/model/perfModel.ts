/**
 * 속도 측정 모델 — 주소 ?perf=<엔터티 수>&rels=<관계 수>(목업 model.html 285 · 395줄): 메모리에 만든 모델 · 저장 안 함.
 * 엔터티마다 PK 1 + 일반 속성 7, 관계는 앞 엔터티 → 뒤 엔터티(비식별, 자식 FK 1개). 같은 입력이면 같은 모델(id 고정).
 */
import type { Snapshot } from '@neodb/model-doc';
import { autoPos } from './canvas/toFlow';

const KINDS = ['nonid', 'id', 'one', 'nonid'] as const;
const CARDS = ['0n', '1n', '01', '0n'] as const;

export function makePerfSnapshot(n: number, rels: number, area = 'perf'): Snapshot {
  const entities: Snapshot['entities'] = [];
  for (let i = 0; i < n; i++) {
    const id = `pe${String(i).padStart(4, '0')}`;
    const attrs: Snapshot['entities'][number]['attrs'] = [
      { id: `${id}-k`, name: `엔터티${i}번호`, phys: `ENT${i}_NO`, type: 'V', len: 10, scale: null, pk: true, nn: true, dom: '번호V10', desc: '', imp: null },
    ];
    for (let j = 0; j < 7; j++)
      attrs.push({ id: `${id}-a${j}`, name: `속성${j}명`, phys: `ATTR${j}_NM`, type: j % 3 === 0 ? 'N' : 'V', len: j % 3 === 0 ? 15 : 100, scale: j % 3 === 0 ? 2 : null, pk: false, nn: j === 0, dom: null, desc: '', imp: null });
    entities.push({ id, name: `엔터티${i}`, phys: `ENT_${i}`, desc: '', ref: null, imp: null, attrs });
  }
  const relations: Snapshot['relations'] = [];
  for (let r = 0; r < rels && n > 1; r++) {
    const from = r % n;
    const to = (from + 1 + (Math.floor(r / n) % (n - 1))) % n;
    const p = entities[from]!, c = entities[to]!;
    const fkId = `${c.id}-fk${r}`;
    c.attrs.push({ id: fkId, name: `${p.name}번호`, phys: `ENT${from}_NO`, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: '번호V10', desc: '', imp: null });
    relations.push({ id: `pr${r}`, from: p.id, to: c.id, kind: KINDS[r % 4]!, name: '', card: CARDS[r % 4]!, opt: 'must', onDelete: 'none', imp: null, fk: [{ child: fkId, parent: `${p.id}-k` }] });
  }
  return {
    schemaVer: 1,
    meta: { systemCode: 'PERF', area, ver: 1 },
    entities,
    relations,
    views: [{ id: 'all', name: '전체', imp: null, pos: entities.map((e, i) => ({ entity: e.id, ...autoPos(i, n) })) }],
    memos: [],
  };
}
