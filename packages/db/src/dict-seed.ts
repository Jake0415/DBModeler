import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { eq, sql } from 'drizzle-orm';
import type { Db } from './index.js';
import { codes, codeValues, commonEditions, domainClasses, domainGroups, domains, entityTerms, terms, words } from './schema-dict.js';

/**
 * 공통표준 판 적재(운영 시드 — 개발 · 시험 시드와 섞지 않음, T-P2-101).
 *   1) parseMockupSources: 목업 원본(docs/ux/mockups/assets/std-common.js · std-codes.js — 공공데이터 공통표준 2025.11)을 node:vm으로 읽는다(새 의존성 없음)
 *   2) convertCommon: 표별 행으로 바꾼다(id는 목업과 같다 — W-C0001 · T-C00001 · D-C001 · C-S001)
 *   3) packEdition → packages/db/seed-data/common-<판>.json (scripts/convert-common.ts)
 *   4) loadCommonEdition: 시드(scripts/seed.ts)가 seed-data를 읽어 한 트랜잭션으로 적재 — 같은 판 · 같은 해시면 건너뛴다(다시 실행 안전)
 */

/** 목업 원본 한 판 — 압축 행(std-common.js 머리 주석의 칸 순서) */
export interface MockupCommon {
  ver: string;
  at: string;
  /** [그룹, 분류, 도메인명, 설명, 타입, 길이, 소수점, 단위, 허용값, 제정차수, 폐기, 저장형식, 표현형식] */
  D: Array<[string, string, string, string, string, number | '', number | '', string, string, string, number, string, string]>;
  /** [단어명, 영문약어명, 영문명, 설명, 형식단어, 도메인분류, 이음동의어, 금칙어, 제정차수, 폐기] */
  W: Array<[string, string, string, string, number, string, string[], string[], string, number]>;
  /** [용어명, 영문약어명, 설명, 도메인명, 허용값, 이음동의어, 행정표준코드명, 제정차수, 폐기] */
  T: Array<[string, string, string, string, string, string[], string, string, number]>;
}
export interface MockupCode {
  id: string;
  st: string;
  name: string;
  abbr: string;
  dom: string;
  eng: string;
  desc: string;
  scope: string;
  ctype: string;
  org: string;
  cha: string;
  syn: string[];
  forbid: string[];
  partial?: boolean;
  allowRaw?: string;
  vals: Array<{ v: string; nm: string; ord: number; st: string }>;
}
export interface MockupSources {
  common: MockupCommon;
  codes: MockupCode[];
}

type Status = 'active' | 'retired';
interface ItemBase {
  id: string;
  src: 'common' | 'org';
  editionVer: string | null;
  status: Status;
  ver: number;
  name: string;
  abbr: string;
  chosung: string;
  eng: string;
  description: string;
  synonyms: string[];
  forbidden: string[];
  enactRound: string;
}
export interface EditionRow { ver: string; round: number; baseDate: string; words: number; terms: number; entityTerms: number; domains: number; codes: number; sourceHash: string }
export interface GroupRow { id: string; src: 'common' | 'org'; name: string; description: string; status: Status }
export interface ClassRow { id: string; src: 'common' | 'org'; groupId: string; name: string; status: Status }
export interface WordRow extends ItemBase { isFormat: boolean; domainClassId: string | null; entityWord: boolean; entitySuffix: string | null; dupReason: string | null }
export interface DomainRow extends ItemBase {
  groupId: string | null; classId: string | null; dataType: string; length: number | null; scale: number | null; unit: string; allowed: string;
  storeFmt: string; showFmt: string; personal: boolean; protectLevel: string | null; encrypted: boolean; encryptMethod: string | null;
}
export interface TermRow extends ItemBase { domainId: string; wordIds: string[]; allowed: string; storeFmt: string; showFmt: string; codeId: string | null }
export interface EntityTermRow extends ItemBase { wordIds: string[] }
export interface CodeRow extends ItemBase {
  scope: 'common' | 'system'; targetSystem: string | null; structure: 'flat' | 'tree'; codeType: string; orgName: string; domainId: string | null; partial: boolean; allowedRaw: string;
}
export interface CodeValueRow { codeId: string; value: string; meaning: string; parentValue: string | null; sort: number; validFrom: string | null; validTo: string | null; status: Status }

export interface CommonEditionData {
  edition: EditionRow;
  domainGroups: GroupRow[];
  domainClasses: ClassRow[];
  domains: DomainRow[];
  codes: CodeRow[];
  codeValues: CodeValueRow[];
  words: WordRow[];
  terms: TermRow[];
  entityTerms: EntityTermRow[];
}

/** 원본 두 파일을 실행해 전역 값을 꺼낸다 — 원본은 저장소의 목업 데이터(신뢰 경계 안), 그래도 빈 문맥 · 시간 제한으로 */
export function parseMockupSources(commonJs: string, codesJs: string): MockupSources {
  const run = (code: string) => {
    const ctx = { window: {} as Record<string, unknown> };
    runInNewContext(code, ctx, { timeout: 10_000 });
    return ctx.window;
  };
  const common = run(commonJs).STD_COMMON as MockupCommon | undefined;
  if (!common || !Array.isArray(common.W)) throw new Error('std-common.js에 window.STD_COMMON(판 · D · W · T)이 없습니다');
  const list = run(codesJs).STD_CODES as MockupCode[] | undefined;
  if (!Array.isArray(list)) throw new Error('std-codes.js에 window.STD_CODES(행정표준코드 목록)가 없습니다');
  return { common, codes: list };
}

/** 원본 해시 — 줄 끝을 LF로 맞춘 뒤 파일 순서대로 SHA-256(Windows 체크아웃의 CRLF로 해시가 바뀌지 않게) */
export function sourceHash(texts: readonly string[]): string {
  const h = createHash('sha256');
  for (const t of texts) h.update(t.replace(/\r\n/g, '\n'), 'utf8').update('\u0000');
  return h.digest('hex');
}

/**
 * 초성 — @neodb/rules chosungOf와 같은 규칙(worktree 접합 때문에 db는 rules를 import하지 않는다 · 의존성도 없음).
 * 두 쪽이 같은지는 test/dict-seed.test.ts가 공통표준 전체로 확인한다.
 */
const CHOSUNG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export function chosung(name: string): string {
  let out = '';
  for (const ch of name.normalize('NFC')) {
    const n = ch.codePointAt(0)! - 0xac00;
    out += n >= 0 && n < 11172 ? CHOSUNG[Math.floor(n / 588)] : ch;
  }
  return out;
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');
const num = (v: number | '' | undefined): number | null => (typeof v === 'number' ? v : null);
/** 제정차수 원문의 ‘(폐기)’ — ‘(폐기후 제정)’은 아니다 */
const retiredRound = (cha: string) => /\(폐기\)/.test(cha);

/** 용어 구성 단어 — 약어를 _ 로 나눈 조각마다 그 약어의 단어를 골라 이름을 이어 붙였을 때 용어명과 같은 첫 순서 */
function composeWords(name: string, abbr: string, byAbbr: Map<string, WordRow[]>): string[] {
  const parts = abbr.split('_');
  const walk = (i: number, rest: string): string[] | null => {
    if (i === parts.length) return rest === '' ? [] : null;
    for (const w of byAbbr.get(parts[i]!) ?? []) {
      if (!rest.startsWith(w.name)) continue;
      const tail = walk(i + 1, rest.slice(w.name.length));
      if (tail) return [w.id, ...tail];
    }
    return null;
  };
  return walk(0, name) ?? [];
}

/** 목업 원본 → 표별 행. hash = sourceHash(원본 두 파일) */
export function convertCommon(src: MockupSources, hash: string): CommonEditionData {
  const S = src.common;
  const ver = S.ver;
  const base = (id: string, name: string, abbr: string, extra: Partial<ItemBase>): ItemBase => ({
    id, src: 'common', editionVer: ver, status: 'active', ver: 1, name, abbr, chosung: chosung(name), eng: '', description: '', synonyms: [], forbidden: [], enactRound: '', ...extra,
  });

  const domainGroups: GroupRow[] = [];
  const domainClasses: ClassRow[] = [];
  const groupId = new Map<string, string>();
  const classId = new Map<string, string>();
  for (const r of S.D) {
    if (!groupId.has(r[0])) {
      const id = `DG-C${pad(groupId.size + 1, 2)}`;
      groupId.set(r[0], id);
      domainGroups.push({ id, src: 'common', name: r[0], description: '', status: 'active' });
    }
    if (!classId.has(r[1])) {
      const id = `DC-C${pad(classId.size + 1, 3)}`;
      classId.set(r[1], id);
      domainClasses.push({ id, src: 'common', groupId: groupId.get(r[0])!, name: r[1], status: 'active' });
    }
  }

  const domains: DomainRow[] = S.D.map((r, i) => ({
    ...base(`D-C${pad(i + 1, 3)}`, r[2], '', { description: r[3], enactRound: r[9], status: r[10] ? 'retired' : 'active' }),
    groupId: groupId.get(r[0])!, classId: classId.get(r[1])!, dataType: r[4], length: num(r[5]), scale: num(r[6]), unit: r[7], allowed: r[8],
    storeFmt: r[11], showFmt: r[12], personal: false, protectLevel: null, encrypted: false, encryptMethod: null,
  }));
  // 도메인 이름 → id. 같은 이름이 둘이면(번호C9 등 — 폐기된 VARCHAR판 · 다시 제정된 CHAR판) ‘(폐기)’가 아닌 쪽
  const domainByName = new Map<string, DomainRow>();
  for (const d of domains) {
    const cur = domainByName.get(d.name);
    if (!cur || (retiredRound(cur.enactRound) && !retiredRound(d.enactRound))) domainByName.set(d.name, d);
  }
  const domainOf = (name: string, who: string): string => {
    const d = domainByName.get(name);
    if (!d) throw new Error(`${who}: 도메인 ‘${name}’이 원본 도메인 목록에 없습니다`);
    return d.id;
  };

  const codeRows: CodeRow[] = [];
  const codeValueRows: CodeValueRow[] = [];
  for (const c of src.codes) {
    codeRows.push({
      ...base(c.id, c.name, c.abbr, { eng: c.eng, description: c.desc, enactRound: c.cha, synonyms: [...c.syn], forbidden: [...c.forbid], status: c.st === '사용' ? 'active' : 'retired' }),
      scope: 'common', targetSystem: null, structure: 'flat', codeType: c.ctype, orgName: c.org, domainId: c.dom ? domainOf(c.dom, `코드 ${c.id}`) : null,
      partial: !!c.partial, allowedRaw: c.allowRaw ?? '',
    });
    const seen = new Set<string>();
    for (const v of c.vals) {
      // 원본 허용값이 같은 코드값을 두 뜻으로 싣는 경우(직업분류 11103 장관 · 차관) — 첫 값만(코드값은 코드 안에서 하나)
      if (seen.has(v.v)) continue;
      seen.add(v.v);
      codeValueRows.push({ codeId: c.id, value: v.v, meaning: v.nm, parentValue: null, sort: v.ord, validFrom: null, validTo: null, status: v.st === '사용' ? 'active' : 'retired' });
    }
  }
  const codeId = new Map(codeRows.map((c) => [c.name, c.id]));

  const wordRows: WordRow[] = S.W.map((r, i) => ({
    ...base(`W-C${pad(i + 1, 4)}`, r[0], r[1], { eng: r[2], description: r[3], synonyms: [...r[6]], forbidden: [...r[7]], enactRound: r[8], status: r[9] ? 'retired' : 'active' }),
    isFormat: !!r[4], domainClassId: r[5] ? (classId.get(r[5]) ?? null) : null, entityWord: false, entitySuffix: null, dupReason: null,
  }));
  const byAbbr = new Map<string, WordRow[]>();
  for (const w of wordRows) byAbbr.set(w.abbr, [...(byAbbr.get(w.abbr) ?? []), w]);

  const termRows: TermRow[] = S.T.map((r, i) => ({
    ...base(`T-C${pad(i + 1, 5)}`, r[0], r[1], { description: r[2], synonyms: [...r[5]], enactRound: r[7], status: r[8] ? 'retired' : 'active' }),
    domainId: domainOf(r[3], `용어 ${r[0]}`), wordIds: composeWords(r[0], r[1], byAbbr), allowed: r[4], storeFmt: '', showFmt: '',
    codeId: r[6] ? (codeId.get(r[6]) ?? null) : null,
  }));

  const rounds = [...S.W, ...S.T].map((r) => Number(/^(\d+)차/.exec(String(r[r.length - 2]))?.[1] ?? 0));
  return {
    edition: {
      ver, round: Math.max(0, ...rounds), baseDate: S.at, words: wordRows.length, terms: termRows.length, entityTerms: 0, domains: domains.length, codes: codeRows.length, sourceHash: hash,
    },
    domainGroups, domainClasses, domains, codes: codeRows, codeValues: codeValueRows, words: wordRows, terms: termRows,
    // 원본(공통표준 용어 시트)에는 엔터티 용어 구분이 없다 — 모든 용어가 도메인을 가진 속성 용어. 엔터티 용어는 기관 등록(P2 ② 이후)으로만 생긴다
    entityTerms: [],
  };
}

/** seed-data 파일 형식 — 표마다 열 이름 한 번 + 행 배열(같은 데이터를 객체 배열로 쓰면 크기가 몇 배) */
export const EDITION_FORMAT = 1;
const TABLES = ['domainGroups', 'domainClasses', 'domains', 'codes', 'codeValues', 'words', 'terms', 'entityTerms'] as const;
type TableKey = (typeof TABLES)[number];
/** 표마다 열 순서 — 바꾸면 EDITION_FORMAT을 올리고 seed-data를 다시 만든다 */
const BASE_COLS = ['id', 'src', 'editionVer', 'status', 'ver', 'name', 'abbr', 'chosung', 'eng', 'description', 'synonyms', 'forbidden', 'enactRound'];
const COLS: Record<TableKey, string[]> = {
  domainGroups: ['id', 'src', 'name', 'description', 'status'],
  domainClasses: ['id', 'src', 'groupId', 'name', 'status'],
  domains: [...BASE_COLS, 'groupId', 'classId', 'dataType', 'length', 'scale', 'unit', 'allowed', 'storeFmt', 'showFmt', 'personal', 'protectLevel', 'encrypted', 'encryptMethod'],
  codes: [...BASE_COLS, 'scope', 'targetSystem', 'structure', 'codeType', 'orgName', 'domainId', 'partial', 'allowedRaw'],
  codeValues: ['codeId', 'value', 'meaning', 'parentValue', 'sort', 'validFrom', 'validTo', 'status'],
  words: [...BASE_COLS, 'isFormat', 'domainClassId', 'entityWord', 'entitySuffix', 'dupReason'],
  terms: [...BASE_COLS, 'domainId', 'wordIds', 'allowed', 'storeFmt', 'showFmt', 'codeId'],
  entityTerms: [...BASE_COLS, 'wordIds'],
};
export interface PackedEdition {
  format: number;
  edition: EditionRow;
  tables: Record<string, { cols: string[]; rows: unknown[][] }>;
}

export function packEdition(d: CommonEditionData): PackedEdition {
  const tables: PackedEdition['tables'] = {};
  for (const k of TABLES) {
    const cols = COLS[k];
    tables[k] = { cols, rows: (d[k] as unknown as Array<Record<string, unknown>>).map((r) => cols.map((c) => r[c])) };
  }
  return { format: EDITION_FORMAT, edition: d.edition, tables };
}

export function unpackEdition(p: PackedEdition): CommonEditionData {
  if (p.format !== EDITION_FORMAT) throw new Error(`seed-data 형식 ${p.format}을 읽을 수 없습니다(이 판의 형식 ${EDITION_FORMAT}) — node packages/db/dist/tools/convert-common.js로 다시 만드세요`);
  const out: Record<string, unknown> = { edition: p.edition };
  for (const k of TABLES) {
    const t = p.tables[k];
    if (!t || JSON.stringify(t.cols) !== JSON.stringify(COLS[k])) throw new Error(`seed-data 표 ${k}의 열이 이 판과 다릅니다 — 다시 만드세요`);
    out[k] = t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])));
  }
  return out as unknown as CommonEditionData;
}

export type LoadResult = { status: 'loaded' | 'skipped'; ver: string; counts: Omit<EditionRow, 'ver' | 'round' | 'baseDate' | 'sourceHash'> };

/** 한 번에 넣는 행 수 — 매개변수 상한(65,535) 안 */
const CHUNK = 1000;

/**
 * 판 적재 — 한 트랜잭션. 같은 판이 이미 있으면 해시가 같을 때 건너뛰고(다시 실행 안전), 다르면 아무것도 바꾸지 않고 멈춘다
 * (같은 판 이름으로 다른 내용 = 원본이 바뀜 — 새 판 올리기는 P3 dict.common 흐름).
 */
export async function loadCommonEdition(db: Db, d: CommonEditionData): Promise<LoadResult> {
  const r = await loadInTx(db, d);
  if (r.status === 'loaded') await settleDictIndexes(db);
  return r;
}

/**
 * 적재 뒤 정리 — 빈 표에 만든 GIN 색인에 1.7만 건을 한 번에 넣으면 행이 GIN 대기 목록(fastupdate pending list)에 쌓이고,
 * 자동 VACUUM 전까지 플래너가 trigram 색인을 비싸게 봐 순차 검색한다(통합 시험에서 확인). 대기 목록을 색인에 합치고 통계를 만든다.
 */
export async function settleDictIndexes(db: Db): Promise<void> {
  await db.execute(sql`select gin_clean_pending_list(i.indexrelid) from pg_index i join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace join pg_am a on a.oid = c.relam where n.nspname = 'dict' and a.amname = 'gin'`);
  await db.execute(sql`analyze dict.domain_groups, dict.domain_classes, dict.domains, dict.codes, dict.code_values, dict.words, dict.terms, dict.entity_terms`);
}

async function loadInTx(db: Db, d: CommonEditionData): Promise<LoadResult> {
  const { ver, round: _r, baseDate: _b, sourceHash: _h, ...counts } = d.edition;
  return db.transaction(async (tx) => {
    const got = await tx.select({ hash: commonEditions.sourceHash }).from(commonEditions).where(eq(commonEditions.ver, ver)).for('update');
    if (got.length) {
      if (got[0]!.hash === d.edition.sourceHash) return { status: 'skipped', ver, counts };
      throw new Error(`공통표준 판 ${ver}은 이미 다른 원본(해시 ${got[0]!.hash.slice(0, 12)}…)으로 적재되어 있습니다 — 아무것도 바꾸지 않았습니다. 새 판은 판 이름을 바꿔 올리세요`);
    }
    await tx.insert(commonEditions).values(d.edition);
    const put = async <T>(table: Parameters<typeof tx.insert>[0], rows: T[]) => {
      for (let i = 0; i < rows.length; i += CHUNK) await tx.insert(table).values(rows.slice(i, i + CHUNK) as never);
    };
    await put(domainGroups, d.domainGroups);
    await put(domainClasses, d.domainClasses);
    await put(domains, d.domains);
    await put(codes, d.codes);
    await put(codeValues, d.codeValues);
    await put(words, d.words);
    await put(terms, d.terms);
    await put(entityTerms, d.entityTerms);
    await tx.execute(sql`select dict.archive_edition(${ver})`); // 판 보관(T-P3-601)
    return { status: 'loaded', ver, counts };
  });
}

/** seed-data 파일 글 — 표마다 한 줄에 행 하나(검토 · diff가 되게) */
export function formatPacked(p: PackedEdition): string {
  const lines = [`{"format":${p.format},`, `"edition":${JSON.stringify(p.edition)},`, '"tables":{'];
  TABLES.forEach((k, ti) => {
    const t = p.tables[k]!;
    lines.push(`${JSON.stringify(k)}:{"cols":${JSON.stringify(t.cols)},"rows":[`);
    t.rows.forEach((r, i) => lines.push(JSON.stringify(r) + (i < t.rows.length - 1 ? ',' : '')));
    lines.push(`]}${ti < TABLES.length - 1 ? ',' : ''}`);
  });
  lines.push('}}', '');
  return lines.join('\n');
}

/** seed-data 폴더의 공통표준 판 파일(common-<판>.json) — 판 이름 순 */
export const editionFiles = (names: readonly string[]): string[] => names.filter((n) => /^common-[0-9A-Za-z.]+\.json$/.test(n)).sort();

/** 적재 결과 한 줄 — 시드 출력 */
export function describeLoad(r: LoadResult): string {
  const c = r.counts;
  const n = `단어 ${c.words.toLocaleString('en-US')} · 용어 ${c.terms.toLocaleString('en-US')} · 엔터티 용어 ${c.entityTerms} · 도메인 ${c.domains} · 코드 ${c.codes}종`;
  return r.status === 'loaded' ? `공통표준 판 ${r.ver}을 적재했습니다 — ${n}` : `공통표준 판 ${r.ver}은 이미 적재되어 있습니다 — 건너뜀(${n})`;
}
