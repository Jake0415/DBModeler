// 시험용 공통표준 원본(xlsx) 만들기(T-P3-602a) — 운영 시드(packages/db/seed-data)의 2025.11 판을 행정안전부 원본과 같은 세 시트로.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unpackEdition, type CommonEditionData } from '../../../packages/db/src/dict-seed.js';
import { type CommonCurrentItem, type CommonSheet } from '@neodb/domain';
import { writeBook } from './xlsx-helpers.js';

export const seedEdition = (): CommonEditionData => unpackEdition(JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../../packages/db/seed-data/common-2025.11.json', import.meta.url)), 'utf8')) as Parameters<typeof unpackEdition>[0]);

export interface BookRows { word: unknown[][]; domain: unknown[][]; term: unknown[][] }
const heads: Record<CommonSheet, string[]> = {
  word: ['제정차수', '공통표준단어명', '공통표준단어영문약어명', '공통표준단어 영문명', '공통표준단어 설명', '형식단어 여부', '공통표준도메인분류명', '이음동의어 목록', '금칙어 목록'],
  domain: ['제정차수', '공통표준도메인그룹명', '공통표준도메인분류명', '공통표준도메인명', '공통표준도메인설명', '데이터타입', '데이터길이', '데이터소수점길이', '저장 형식', '표현 형식', '단위', '허용값'],
  // 저장 형식 · 표현 형식은 시드에 값이 없어 뺀다(원본에 없는 칸은 견주지 않는다)
  term: ['제정차수', '공통표준용어명', '공통표준용어설명', '공통표준용어영문약어명', '공통표준도메인명', '허용값', '행정표준코드명', '소관기관명', '용어 이음동의어 목록'],
};

/** 시드 → 시트 행. 코드의 원문 허용값 · 제정차수는 첫 용어에서 온다 */
export function bookRows(d: CommonEditionData): BookRows {
  const cls = new Map(d.domainClasses.map((x) => [x.id, x.name])), grp = new Map(d.domainGroups.map((x) => [x.id, x.name]));
  const dom = new Map(d.domains.map((x) => [x.id, x.name])), code = new Map(d.codes.map((x) => [x.id, x]));
  const j = (xs: readonly string[]) => xs.join(', ');
  return {
    word: d.words.map((w) => [w.enactRound, w.name, w.abbr, w.eng, w.description, w.isFormat ? 'Y' : 'N', w.domainClassId ? cls.get(w.domainClassId) : '', j(w.synonyms), j(w.forbidden)]),
    domain: d.domains.map((x) => [x.enactRound, x.groupId ? grp.get(x.groupId) : '', x.classId ? cls.get(x.classId) : '', x.name, x.description, x.dataType, x.length, x.scale, x.storeFmt, x.showFmt, x.unit, x.allowed]),
    term: d.terms.map((t) => { const c = t.codeId ? code.get(t.codeId) : undefined; return [t.enactRound, t.name, t.description, t.abbr, dom.get(t.domainId), t.allowed, c?.name ?? '-', c?.orgName ?? '', j(t.synonyms)]; }),
  };
}
export const writeCommonBook = (f: string, r: Partial<BookRows>): Promise<string> =>
  writeBook(f, { 안내: [['읽지 않는 시트']], 공통표준단어: [heads.word, ...(r.word ?? [])], 공통표준도메인: [heads.domain, ...(r.domain ?? [])], 공통표준용어: [heads.term, ...(r.term ?? [])] });

/** 시드 → 지금 공통 사전(비교 입력) */
export function seedCurrent(d: CommonEditionData): CommonCurrentItem[] {
  const cls = new Map(d.domainClasses.map((x) => [x.id, x.name])), grp = new Map(d.domainGroups.map((x) => [x.id, x.name]));
  const dom = new Map(d.domains.map((x) => [x.id, x.name])), code = new Map(d.codes.map((x) => [x.id, x.name]));
  const base = (x: { id: string; ver: number; name: string; abbr: string; status: string }) => ({ id: x.id, ver: x.ver, name: x.name, abbr: x.abbr, retired: x.status === 'retired' });
  return [
    ...d.words.map((w): CommonCurrentItem => ({ ...base(w), kind: 'word', values: { eng: w.eng, description: w.description, isFormat: w.isFormat, domainClass: w.domainClassId ? cls.get(w.domainClassId)! : null, synonyms: w.synonyms, forbidden: w.forbidden, enactRound: w.enactRound } })),
    ...d.domains.map((x): CommonCurrentItem => ({ ...base(x), kind: 'domain', values: { group: grp.get(x.groupId!)!, domainClass: cls.get(x.classId!)!, description: x.description, dataType: x.dataType, length: x.length, scale: x.scale, storeFmt: x.storeFmt, showFmt: x.showFmt, unit: x.unit, allowed: x.allowed, enactRound: x.enactRound } })),
    ...d.terms.map((t): CommonCurrentItem => ({ ...base(t), kind: 'term', values: { description: t.description, domain: dom.get(t.domainId)!, allowed: t.allowed, storeFmt: t.storeFmt, showFmt: t.showFmt, code: t.codeId ? code.get(t.codeId)! : null, synonyms: t.synonyms, enactRound: t.enactRound } })),
    ...d.codes.map((c): CommonCurrentItem => ({
      ...base(c), kind: 'code',
      values: { domain: c.domainId ? dom.get(c.domainId)! : null, orgName: c.orgName, enactRound: c.enactRound, allowedRaw: c.allowedRaw, values: d.codeValues.filter((v) => v.codeId === c.id).map((v) => ({ value: v.value, meaning: v.meaning, sort: v.sort, parentValue: v.parentValue, status: v.status, validFrom: v.validFrom, validTo: v.validTo })) },
    })),
  ];
}
