import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chosungOf } from '@neodb/rules';
import { chosung, convertCommon, describeLoad, editionFiles, formatPacked, packEdition, parseMockupSources, sourceHash, unpackEdition, type CommonEditionData } from '../src/dict-seed.js';

// T-P2-101 공통표준 판 변환 — 원본: docs/ux/mockups/assets/std-common.js(2025.11) · std-codes.js(행정표준코드 59종)
const asset = (f: string) => readFileSync(fileURLToPath(new URL(`../../../docs/ux/mockups/assets/${f}`, import.meta.url)), 'utf8');
const commonJs = asset('std-common.js');
const codesJs = asset('std-codes.js');
const src = parseMockupSources(commonJs, codesJs);
const data: CommonEditionData = convertCommon(src, sourceHash([commonJs, codesJs]));

describe('parseMockupSources — 목업 원본 읽기(node:vm, 새 의존성 없음)', () => {
  it('판 · 기준일 · 행 수', () => {
    expect(src.common.ver).toBe('2025.11');
    expect(src.common.at).toBe('2025-11-30');
    expect([src.common.W.length, src.common.T.length, src.common.D.length, src.codes.length]).toEqual([3284, 13176, 129, 59]);
  });
  it('전역 값이 없으면 이유를 보이며 실패', () => {
    expect(() => parseMockupSources('window.X = 1', codesJs)).toThrow(/STD_COMMON/);
    expect(() => parseMockupSources(commonJs, 'window.X = 1')).toThrow(/STD_CODES/);
  });
});

describe('convertCommon — 판 1개 = 표별 행', () => {
  it('[ST-R10] 적재 건수 = 단어 3,284 · 용어 13,176 · 도메인 129 · 코드 59종 · 엔터티 용어 0(원본에 엔터티 용어 행 없음)', () => {
    expect(data.edition).toMatchObject({ ver: '2025.11', round: 8, baseDate: '2025-11-30', words: 3284, terms: 13176, entityTerms: 0, domains: 129, codes: 59 });
    expect([data.words.length, data.terms.length, data.domains.length, data.codes.length, data.entityTerms.length]).toEqual([3284, 13176, 129, 59, 0]);
  });
  it('id는 목업과 같다(W-C0001 · T-C00001 · D-C001 · C-S001) · 모두 공통 출처 · 판 2025.11 · 버전 1', () => {
    expect(data.words[0]).toMatchObject({ id: 'W-C0001', src: 'common', editionVer: '2025.11', ver: 1, name: '1회섭취참고량', abbr: 'RAFOS' });
    expect(data.terms[0]).toMatchObject({ id: 'T-C00001', name: '1회섭취참고량명', abbr: 'RAFOS_NM' });
    expect(data.domains[0]).toMatchObject({ id: 'D-C001', name: '가격N9,2', dataType: 'NUMERIC', length: 9, scale: 2, unit: '원' });
    expect(data.codes[0]).toMatchObject({ id: 'C-S001', name: '가족관계', abbr: 'FAM_REL', codeType: '행정표준' });
    for (const r of [...data.words, ...data.terms, ...data.domains, ...data.codes]) expect(r.src).toBe('common');
  });
  it('[ST-R10] 금칙어 · 이음동의어 · 제정차수 · 폐기 상태를 옮긴다', () => {
    expect(data.words.filter((w) => w.forbidden.length > 0)).toHaveLength(19);
    expect(data.words.filter((w) => w.synonyms.length > 0)).toHaveLength(146);
    expect(data.terms[0]).toMatchObject({ synonyms: ['1회섭취참고량이름', '1회섭취참고량명칭'], enactRound: '5차(2022-07)' });
    expect(data.words.filter((w) => w.status === 'retired')).toHaveLength(2);
    expect(data.terms.filter((w) => w.status === 'retired')).toHaveLength(5);
  });
  it('[ST-R10] 도메인 보안 속성 칸이 있다(원본에 값이 없어 기본값 — 개인정보 아님 · 암호화 안 함)', () => {
    expect(data.domains[0]).toMatchObject({ personal: false, protectLevel: null, encrypted: false, encryptMethod: null });
  });
  it('[ST-R06] 속성 용어는 모두 도메인이 있다 — 같은 이름 도메인이 둘이면 ‘(폐기)’가 아닌 쪽', () => {
    const dom = new Map(data.domains.map((d) => [d.id, d]));
    for (const t of data.terms) expect(dom.has(t.domainId), t.name).toBe(true);
    const c9 = data.domains.filter((d) => d.name === '번호C9');
    expect(c9).toHaveLength(2);
    const live = c9.find((d) => !d.enactRound.includes('(폐기)'))!;
    const user = data.terms.find((t) => dom.get(t.domainId)!.name === '번호C9')!;
    expect(user.domainId).toBe(live.id);
    expect(live.dataType).toBe('CHAR');
  });
  it('도메인 그룹 8 · 분류 50 — 도메인 · 형식단어가 분류를 가리킨다', () => {
    expect(data.domainGroups).toHaveLength(8);
    expect(data.domainClasses).toHaveLength(50);
    const cls = new Set(data.domainClasses.map((c) => c.id));
    for (const d of data.domains) expect(cls.has(d.classId!)).toBe(true);
    const fmt = data.words.filter((w) => w.isFormat);
    expect(fmt).toHaveLength(545);
    for (const w of fmt) expect(cls.has(w.domainClassId!), w.name).toBe(true);
  });
  it('코드: 도메인 연결 · 코드값(앞자리 0 보존) 114건(원본 115 — 같은 코드값 중복 1건은 첫 값만) · 용어의 행정표준코드 연결 81건', () => {
    const dom = new Set(data.domains.map((d) => d.id));
    for (const c of data.codes) expect(dom.has(c.domainId!), c.name).toBe(true);
    expect(data.codeValues).toHaveLength(114);
    const dup = data.codeValues.filter((v) => v.codeId === 'C-S041' && v.value === '11103');
    expect(dup).toEqual([expect.objectContaining({ meaning: '과학기술정보통신부장관' })]);
    expect(new Set(data.codeValues.map((v) => v.codeId + '|' + v.value)).size).toBe(data.codeValues.length);
    expect(data.codeValues[0]).toMatchObject({ codeId: 'C-S001', value: '001', meaning: '본인', sort: 1, status: 'active' });
    expect(data.terms.filter((t) => t.codeId)).toHaveLength(81);
  });
  it('용어 구성 단어: 약어 조각 · 이름 이어 붙이기가 맞는 단어 순서(풀리지 않으면 빈 배열)', () => {
    const t = data.terms.find((x) => x.name === '1회섭취참고량명')!;
    const w = new Map(data.words.map((x) => [x.id, x]));
    expect(t.wordIds.map((id) => w.get(id)!.name)).toEqual(['1회섭취참고량', '명']);
    const solved = data.terms.filter((x) => x.wordIds.length > 0).length;
    expect(solved / data.terms.length).toBeGreaterThan(0.9);
    for (const x of data.terms.filter((y) => y.wordIds.length > 0)) expect(x.wordIds.map((id) => w.get(id)!.name).join('')).toBe(x.name);
  });
  it('초성 열 = @neodb/rules chosungOf(공통표준 전체 — db 사본 규칙이 같다)', () => {
    for (const r of [...data.words, ...data.terms, ...data.domains, ...data.codes]) expect(r.chosung).toBe(chosungOf(r.name));
    expect(chosung('닭갈비 A1')).toBe(chosungOf('닭갈비 A1'));
  });
});

describe('sourceHash · 압축 형식', () => {
  it('줄 끝(CRLF · LF)이 달라도 같은 해시(Windows 체크아웃) · 내용이 다르면 다른 해시', () => {
    const lf = sourceHash(['a\nb', 'c']);
    expect(sourceHash(['a\r\nb', 'c'])).toBe(lf);
    expect(sourceHash(['a\nb', 'd'])).not.toBe(lf);
    expect(lf).toMatch(/^[0-9a-f]{64}$/);
  });
  it('pack → unpack 하면 같은 데이터', () => {
    expect(unpackEdition(JSON.parse(JSON.stringify(packEdition(data))))).toEqual(data);
  });
  it('형식 번호가 다르거나 열이 다르면 이유를 보이며 실패', () => {
    const p = packEdition(data);
    expect(() => unpackEdition({ ...p, format: 99 })).toThrow(/형식/);
    expect(() => unpackEdition({ ...p, tables: { ...p.tables, words: { cols: ['id'], rows: [] } } })).toThrow(/words/);
  });
});

describe('seed-data 파일 글 · 파일 이름 · 적재 결과 문구', () => {
  it('formatPacked 글을 JSON으로 읽으면 pack과 같고 · 행마다 한 줄', () => {
    const p = packEdition(data);
    const txt = formatPacked(p);
    expect(JSON.parse(txt)).toEqual(JSON.parse(JSON.stringify(p)));
    expect(txt.split('\n').length).toBeGreaterThan(data.terms.length);
  });
  it('editionFiles: common-<판>.json만 판 이름 순', () => {
    expect(editionFiles(['common-2026.05.json', 'x.json', 'common-2025.11.json', 'common-..json.bak'])).toEqual(['common-2025.11.json', 'common-2026.05.json']);
  });
  it('describeLoad: 적재 · 건너뜀 문구', () => {
    const counts = { words: 3284, terms: 13176, entityTerms: 0, domains: 129, codes: 59 };
    expect(describeLoad({ status: 'loaded', ver: '2025.11', counts })).toBe('공통표준 판 2025.11을 적재했습니다 — 단어 3,284 · 용어 13,176 · 엔터티 용어 0 · 도메인 129 · 코드 59종');
    expect(describeLoad({ status: 'skipped', ver: '2025.11', counts })).toContain('건너뜀');
  });
});
