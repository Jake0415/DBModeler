import type { DictKind, DictLife, DictRef } from '@neodb/domain';

/**
 * 연관 항목 재진단(T-P3-201 · MD-35 · 목업 dictionary.html related) — 순수.
 *
 * 무엇이 바뀌면 무엇을 다시 진단하나: 항목 X가 바뀌면(추가 · 변경 · 사용 중지 · 삭제 · 영구 삭제) X 자신과 X에 이어진 항목 —
 *   단어 → 그 단어를 구성에 쓰는 용어 · 엔터티 용어, 도메인 → 그 도메인의 용어 · 코드, 코드 → 같은 도메인의 용어, 용어 → 구성 단어 · 도메인.
 * 공표는 차수 칸만 바꾸므로 다시 진단하지 않는다. 모델 쪽(표준 맞추기 판정)은 판정 투영의 세대 트리거가 이미 한다.
 */
export const DICT_RELATED_MAX = 200;

export interface DictRelItem { id: string; kind: DictKind; name: string; abbr: string; life: DictLife }
export interface DictRelatedInput {
  item: DictRelItem;
  /** 단어 · 도메인 · 코드: 이어진 용어 */
  terms?: readonly DictRelItem[];
  /** 용어 · 엔터티 용어: 이름을 나눈 조각(순서) — word null = 사전에 없음 */
  parts?: ReadonlyArray<{ name: string; word: DictRelItem | null }>;
  /** 용어: 도메인(null = 사전에 없음). 엔터티 용어는 넣지 않는다 */
  domain?: DictRelItem | null;
  domainName?: string;
  /** 도메인이 없을 때 같은 이름의 도메인 후보 */
  domainCandidates?: readonly DictRelItem[];
}
export interface DictRelatedRow { relation: string; id: string | null; kind: DictKind; name: string; abbr: string; /** 재검토 사유 — null이면 정상 */ why: string | null }
export interface DictRelatedResult { items: DictRelatedRow[]; total: number; bad: number; domainCandidates: DictRelItem[] }

const down = (label: string, life: DictLife): string | null => (life === 'retired' ? `${label} 사용 중지` : life === 'archived' ? `${label} 삭제 보관` : null);

/** 연관 목록 — 재검토가 먼저, 그다음 이름 순(용어의 구성 단어는 이름 순서 그대로). DICT_RELATED_MAX건까지 싣고 total · bad는 전부 센다 */
export function dictRelated(x: DictRelatedInput): DictRelatedResult {
  const it = x.item, rows: DictRelatedRow[] = [];
  const add = (relation: string, r: DictRelItem, why: string | null) => rows.push({ relation, id: r.id, kind: r.kind, name: r.name, abbr: r.abbr, why });
  if (it.kind === 'term' || it.kind === 'entity-term') {
    for (const p of x.parts ?? []) {
      if (p.word) add('구성 단어', p.word, down('단어가', p.word.life));
      else rows.push({ relation: '구성 단어', id: null, kind: 'word', name: p.name, abbr: '', why: '사전에 없는 단어' });
    }
    if (x.domain) add('도메인', x.domain, down('도메인이', x.domain.life));
    else if (x.domain === null) rows.push({ relation: '도메인', id: null, kind: 'domain', name: x.domainName ?? '', abbr: '', why: '도메인이 사전에 없음' });
  } else {
    const relation = it.kind === 'word' ? '이 단어를 쓰는 용어' : it.kind === 'domain' ? '이 도메인의 용어' : '같은 도메인의 코드 용어';
    for (const t of [...(x.terms ?? [])].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      let why: string | null = null;
      if (it.kind === 'word') {
        const d = down('단어가', it.life);
        why = d ? `${d} — 용어 재검토` : t.abbr && !t.abbr.split('_').includes(it.abbr) ? `약어 ${it.abbr}가 용어 약어에 없음` : null;
      } else if (it.kind === 'domain') why = down('도메인이', it.life);
      add(relation, t, why);
    }
  }
  const sorted = [...rows.filter((r) => r.why), ...rows.filter((r) => !r.why)];
  return { items: sorted.slice(0, DICT_RELATED_MAX), total: rows.length, bad: rows.filter((r) => r.why).length, domainCandidates: x.domain === null ? [...(x.domainCandidates ?? [])].slice(0, 3) : [] };
}

/** 다시 진단할 항목 — 바뀐 것 먼저, 이어진 것 다음(겹침 없이) */
export function rediagTargets(changed: readonly DictRef[], linked: readonly DictRef[]): DictRef[] {
  const seen = new Set<string>();
  return [...changed, ...linked].filter((x) => {
    const k = `${x.kind}|${x.id}`;
    return !seen.has(k) && !!seen.add(k);
  });
}
