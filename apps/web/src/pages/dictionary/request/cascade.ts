/**
 * 단어 이름 · 약어 변경이 그 단어를 쓰는 용어에 미치는 변경(목업 app.js 1105줄 wordCascade · 결정 Q1).
 * 쓰는 용어 = 단어 상세 relations.terms(서버가 분해로 찾은 용어). 용어 약어는 구분자 조각 중 옛 약어와 같은 조각을 바꾸고,
 * 조각이 없으면(손으로 만든 약어) 글자 바꾸기 — 목업과 같은 갈래.
 */
import type { DictKind } from '@neodb/domain';
import type { FieldChange } from './basket';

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

/** word = 바꾸기 전 단어, nn · na = 바뀐 뒤 이름 · 약어 */
export function wordCascade(word: { name: string; abbr: string }, terms: readonly TermRef[], nn: string, na: string, sep = '_'): CascadeRow[] {
  const n1 = nn.trim() || word.name;
  const a1 = na.trim() || word.abbr;
  if (n1 === word.name && a1 === word.abbr) return [];
  const out: CascadeRow[] = [];
  for (const t of terms) {
    if (t.kind !== 'term' && t.kind !== 'entity-term') continue;
    if (!t.name.includes(word.name)) continue;
    const name = n1 === word.name ? t.name : t.name.replace(word.name, n1);
    let abbr = t.abbr;
    if (a1 !== word.abbr && word.abbr) {
      const seg = sep ? t.abbr.split(sep) : [t.abbr];
      abbr = seg.includes(word.abbr) ? seg.map((s) => (s === word.abbr ? a1 : s)).join(sep) : t.abbr.split(word.abbr).join(a1);
    }
    const chg: Record<string, FieldChange> = {};
    if (name !== t.name) chg[t.kind === 'entity-term' ? '엔터티명' : '용어명'] = [t.name, name];
    if (abbr !== t.abbr) chg['영문약어명'] = [t.abbr, abbr];
    if (Object.keys(chg).length) out.push({ ref: t, chg });
  }
  return out;
}

/** 변경 폼 칸 아래 안내(목업 openChg note 548 ~ 553줄) — 단어명 · 영문약어명 · 형식단어 */
export function chgNote(
  d: { kind: DictKind; name: string; abbr: string },
  label: string,
  v: string,
  opts: { clash: boolean; terms: readonly TermRef[]; eunNeun: (w: string) => string },
): string {
  const nameLabel = { word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명' }[d.kind];
  if (label === nameLabel) {
    if (opts.clash) return `‘${v}’${opts.eunNeun(v)} 이미 있습니다`;
    const casc = d.kind === 'word' ? wordCascade(d, opts.terms, v, d.abbr) : [];
    return `‘${d.name}’${opts.eunNeun(d.name)} 과거 이름으로 남아 검색됩니다${
      casc.length ? ` · 이 단어를 쓰는 용어 ${casc.length}건(${casc.slice(0, 3).map((c) => c.ref.name).join(', ')}${casc.length > 3 ? ' …' : ''})의 이름도 같은 신청에 함께 담깁니다` : ''
    }`;
  }
  if (label === '영문약어명' && d.kind === 'word') {
    const casc = wordCascade(d, opts.terms, d.name, v);
    return casc.length
      ? `이 단어를 쓰는 용어 ${casc.length}건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: ${casc
          .slice(0, 2)
          .map((c) => (c.chg['영문약어명'] ? `${c.chg['영문약어명'][0]} → ${c.chg['영문약어명'][1]}` : c.ref.name))
          .join(', ')}`
      : '';
  }
  if (label === '형식단어') return v === 'Y' ? '형식단어가 되면 도메인분류와 연결할 수 있습니다(도메인 그룹 · 분류 화면)' : '형식단어를 해제하면 이 단어로 끝나는 용어는 ‘형식단어로 끝나지 않음’ 경고를 받습니다';
  return '';
}
