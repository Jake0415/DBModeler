/**
 * 단어 이름 · 약어 변경이 그 단어를 쓰는 용어에 미치는 변경(목업 app.js 1105줄 wordCascade · 결정 Q1).
 * 쓰는 용어 = 단어 상세 relations.terms(서버가 분해로 찾은 용어). 용어 약어는 구분자 조각 중 옛 약어와 같은 조각을 바꾸고,
 * 조각이 없으면(손으로 만든 약어) 글자 바꾸기 — 목업과 같은 갈래.
 */
import type { DictKind } from '@neodb/domain';
import type { FieldChange } from './basket';
import type { Analysis } from './check';

export interface TermRef {
  id: string;
  kind: DictKind;
  name: string;
  abbr: string;
}
export interface CascadeRow {
  ref: TermRef;
  chg: Record<string, FieldChange>;
}

/** 용어 이름 분해(검사 포트 analyze — 문맥이 없으면 null) */
export type Analyze = (name: string, kind: 'term' | 'entity-term') => Pick<Analysis, 'parts' | 'abbr' | 'sfx'> | null;
export interface CascadeOpts {
  /** 약어 구분자(검수 기준 naming.sep) */
  sep?: string;
  /** 구성 단어로 나누는 함수 — 있으면 구성 단어 기준(목업 app.js 1104 ~ 1117줄), 없거나 못 나누면 글자 기준 */
  analyze?: Analyze;
}

/** 연쇄 계산 결과 — rows = 자동으로 담을 변경, manual = 나누지 못해 자동으로 바꾸지 않는 용어(사람이 직접 확인) */
export interface CascadeResult {
  rows: CascadeRow[];
  manual: TermRef[];
}

/**
 * word = 바꾸기 전 단어, nn · na = 바뀐 뒤 이름 · 약어(목업 app.js 1104 ~ 1117줄).
 * 용어 이름을 구성 단어로 나눠 **그 단어인 조각만** 바꾼다 — 미확인 조각이 섞여 있어도 같다(목업 decompose 1635 ~ 1639줄은 미확인 조각을 그대로 둔다).
 * 글자만 겹치는 다른 단어(고객 ⊂ 고객사)는 건드리지 않는다. 약어가 구성 단어 약어의 조합 그대로면 조각을 바꿔 다시 잇고, 손으로 만든 약어면 글자 바꾸기.
 * 분해 결과를 얻지 못한 용어(문맥 없음)는 자동으로 바꾸지 않는다 — 이름에 그 단어 글자가 있으면 manual(직접 확인)에 넣는다.
 */
export function cascadeOf(word: { name: string; abbr: string }, terms: readonly TermRef[], nn: string, na: string, opts: CascadeOpts = {}): CascadeResult {
  const sep = opts.sep ?? '_';
  const n1 = nn.trim() || word.name;
  const a1 = na.trim() || word.abbr;
  const res: CascadeResult = { rows: [], manual: [] };
  if (n1 === word.name && a1 === word.abbr) return res;
  for (const t of terms) {
    if (t.kind !== 'term' && t.kind !== 'entity-term') continue;
    const an = opts.analyze?.(t.name, t.kind) ?? null;
    if (!an || !an.parts.length) {
      if (t.name.includes(word.name)) res.manual.push(t);
      continue;
    }
    if (!an.parts.some((p) => !p.unknown && p.w === word.name)) continue;
    const mine = (p: Analysis['parts'][number]) => !p.unknown && p.w === word.name;
    const name = an.parts.map((p) => (mine(p) ? n1 : p.w)).join('') + (an.sfx ? an.sfx.w : '');
    const abbr =
      an.abbr === t.abbr
        ? an.parts.map((p) => (mine(p) ? a1 : p.abbr || '?')).join(sep) + (an.sfx ? sep + an.sfx.a : '')
        : a1 !== word.abbr && word.abbr
          ? t.abbr.split(word.abbr).join(a1)
          : t.abbr;
    const chg: Record<string, FieldChange> = {};
    if (name !== t.name) chg[t.kind === 'entity-term' ? '엔터티명' : '용어명'] = [t.name, name];
    if (abbr !== t.abbr) chg['영문약어명'] = [t.abbr, abbr];
    if (Object.keys(chg).length) res.rows.push({ ref: t, chg });
  }
  return res;
}
/** 자동으로 담을 변경만 */
export const wordCascade = (word: { name: string; abbr: string }, terms: readonly TermRef[], nn: string, na: string, opts: CascadeOpts = {}): CascadeRow[] => cascadeOf(word, terms, nn, na, opts).rows;

/** ‘직접 확인’ 안내 글(칸 안내 · 알림 공용) — 없으면 빈 글 */
export const manualText = (manual: readonly TermRef[], tense: '않습니다' | '않았습니다' = '않습니다'): string =>
  manual.length ? `분해하지 못한 용어 ${manual.length}건(${manual.slice(0, 3).map((t) => t.name).join(', ')}${manual.length > 3 ? ' …' : ''})은 자동으로 바꾸지 ${tense} — 직접 확인하세요` : '';

/** 변경 폼 칸 아래 안내(목업 openChg note 548 ~ 553줄) — 단어명 · 영문약어명 · 형식단어 */
export function chgNote(
  d: { kind: DictKind; name: string; abbr: string },
  label: string,
  v: string,
  opts: { clash: boolean; terms: readonly TermRef[]; eunNeun: (w: string) => string; cascade?: CascadeOpts; /** 참조 용어 총수 — 읽은 것(terms)보다 많으면 잘린 것 */ total?: number; /** 이 항목을 쓰는 모델 사용처 수(상세 usageTotal) */ use?: number },
): string {
  const nameLabel = { word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명' }[d.kind];
  const cut = d.kind === 'word' && (opts.total ?? 0) > opts.terms.length ? ` · 쓰는 용어 ${opts.total}건 중 ${opts.terms.length}건만 읽었습니다 — 나머지는 함께 담기지 않으니 직접 확인하세요` : '';
  if (label === nameLabel) {
    if (opts.clash) return `‘${v}’${opts.eunNeun(v)} 이미 있습니다`;
    const cr = d.kind === 'word' ? cascadeOf(d, opts.terms, v, d.abbr, opts.cascade) : { rows: [], manual: [] };
    const casc = cr.rows;
    const man = manualText(cr.manual);
    return `‘${d.name}’${opts.eunNeun(d.name)} 과거 이름으로 남아 검색됩니다${man ? ` · ${man}` : ''}${
      casc.length ? ` · 이 단어를 쓰는 용어 ${casc.length}건(${casc.slice(0, 3).map((c) => c.ref.name).join(', ')}${casc.length > 3 ? ' …' : ''})의 이름도 같은 신청에 함께 담깁니다` : ''
    }${cut}`;
  }
  if (label === '영문약어명' && d.kind === 'word') {
    const cr = cascadeOf(d, opts.terms, d.name, v, opts.cascade);
    const casc = cr.rows;
    const man = manualText(cr.manual);
    // 자동으로 담기는 것 · 분해하지 못한 것 · 읽지 못한 것(잘림)은 서로 다른 사실 — 해당하는 것을 모두 보인다(TPG6F03-R2-02)
    const auto = casc.length
      ? `이 단어를 쓰는 용어 ${casc.length}건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: ${casc
          .slice(0, 2)
          .map((c) => (c.chg['영문약어명'] ? `${c.chg['영문약어명'][0]} → ${c.chg['영문약어명'][1]}` : c.ref.name))
          .join(', ')}`
      : '';
    return [auto, man, cut.slice(3)].filter(Boolean).join(' · ');
  }
  // 타입이 바뀌는 칸(목업 dictionary.html 552 · BH-dictionary-109)
  if (label === '물리 타입' || label === '도메인') return opts.use ? `사용처 ${opts.use}곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토` : '';
  if (label === '형식단어') return v === 'Y' ? '형식단어가 되면 도메인분류와 연결할 수 있습니다(도메인 그룹 · 분류 화면)' : '형식단어를 해제하면 이 단어로 끝나는 용어는 ‘형식단어로 끝나지 않음’ 경고를 받습니다';
  return '';
}
