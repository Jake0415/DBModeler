/**
 * 공용 헤더 매핑 — 엑셀 머리글을 이름으로 키에 잇는다(위치로 잇지 않음). 순수 계산, 브라우저 · 서버 공통(설계 §13.8).
 * 사용처: 엑셀 정의서 가져오기(목업 import-excel.html 236 ~ 245줄 — T-P2-302 서버 읽기 · 303 화면) ·
 * 사전 엑셀 일괄 ‘열 매핑 확인’(excel-import.html 432 ~ 451줄 — P3 SC-13, overrides = 선택 칸).
 * 명세(HeaderSpec)는 @neodb/domain(MODEL_DEF_HEADER_SPEC 등).
 */

/**
 * 머리글 명세 — @neodb/domain HeaderSpec(MODEL_DEF_HEADER_SPEC)과 같은 모양. worktree에서는 @neodb/domain이 main 체크아웃 dist로 접합돼
 * 새 타입을 import하면 typecheck가 깨지므로(schema-model-store *_DB와 같은 이유) 구조 타입으로 받는다 — 시험이 domain 명세를 그대로 넘긴다.
 */
export interface HeaderSpec {
  keys: readonly string[];
  labels: Readonly<Record<string, string>>;
  required: readonly string[];
  aliases: Readonly<Record<string, string>>;
  legacyKeys: readonly string[];
  inverted: Readonly<Record<string, string>>;
}

/**
 * auto = 별칭으로 자동 연결 · override = 사용자가 고름 · ignored = 가져오지 않음 · duplicate = 같은 키를 앞 열이 이미 씀(이 열은 읽지 않음) ·
 * append = 설명에 덧붙이기(overrides 값 DESC_APPEND_KEY — 사전 엑셀 일괄 ‘확인 필요’ 열, BH-excel-import-033 · F-1315)
 */
export type HeaderStatus = 'auto' | 'override' | 'ignored' | 'duplicate' | 'append';

/**
 * 열 매핑 예약 값 ‘설명에 덧붙이기’(@neodb/domain DICT_BATCH_DESC_APPEND와 같다) — 키가 아니라 처리 방식이라 명세 키와 겹치지 않게 @로 시작한다.
 * 그 열의 값(앞뒤 공백 제거, 빈 칸은 건너뜀)을 설명(desc) 끝에 ‘머리글: 값’ 한 줄로 열 순서대로 덧붙인다(pickRow). 설명 칸이 없는 명세에는 쓸 수 없다.
 */
export const DESC_APPEND_KEY = '@desc+';

export interface HeaderColumn {
  /** 0부터 열 번호 */
  index: number;
  /** 파일 머리글(원래 글자 그대로) */
  header: string;
  key: string | null;
  status: HeaderStatus;
}

export interface HeaderMap {
  columns: HeaderColumn[];
  /** 연결되지 않은 필수 키(명세 순서) — 엑셀 정의서는 파일 오류(HEADER_MISSING) */
  missing: string[];
  /** 화면 ‘필수 항목 n/m 연결’ */
  req: string;
  /** 예전 양식 열이 있음(명세 legacyKeys) */
  legacy: boolean;
  /** 뒤집어 읽는 열(대상 열이 없을 때만) — pickRow가 대상 키를 채운다 */
  inverted: Array<{ from: string; to: string }>;
}

/** 머리글 비교 값 — 앞뒤 공백 제거 · NFC · 라틴 대소문자 무시(한글은 대소문자가 없어 그대로) */
export function normalizeHeader(s: string): string {
  return s.normalize('NFC').trim().toLowerCase();
}

const aliasTable = (spec: HeaderSpec): Map<string, string> => {
  const m = new Map<string, string>();
  for (const [alias, key] of Object.entries(spec.aliases)) m.set(normalizeHeader(alias), key);
  return m;
};

const knownKeys = (spec: HeaderSpec): Set<string> => new Set([...spec.keys, ...Object.values(spec.aliases), ...spec.legacyKeys, ...Object.keys(spec.inverted)]);

/**
 * 머리글 줄 → 열마다 키 · 상태. 같은 키에 열이 둘 이상이면 앞 열을 쓰고 뒤 열은 duplicate.
 * 단, 사용자가 고른 열(override)은 자동 연결보다 앞선다 — 자동으로 같은 키를 받은 열이 duplicate가 된다.
 * overrides: 열 번호 → 키(명세의 키) | null(가져오지 않음) | DESC_APPEND_KEY(설명에 덧붙이기 — 명세에 desc 키가 있을 때만).
 */
export function mapHeaders(headers: ReadonlyArray<string | null | undefined>, spec: HeaderSpec, overrides: Readonly<Record<number, string | null>> = {}): HeaderMap {
  const aliases = aliasTable(spec);
  const known = knownKeys(spec);
  for (const [i, k] of Object.entries(overrides)) {
    const n = Number(i);
    if (!Number.isInteger(n) || n < 0 || n >= headers.length) throw new Error(`열 번호 ${i}은(는) 머리글 범위 밖입니다(0 ~ ${headers.length - 1})`);
    if (k === DESC_APPEND_KEY) {
      if (!spec.keys.includes('desc')) throw new Error('설명 칸이 없는 양식에는 설명에 덧붙이기를 쓸 수 없습니다');
      continue;
    }
    if (k !== null && !known.has(k)) throw new Error(`명세에 없는 키입니다: ${k}`);
  }
  const columns: HeaderColumn[] = headers.map((h, index) => {
    const header = h == null ? '' : String(h);
    if (Object.hasOwn(overrides, index)) {
      const k = overrides[index]!;
      if (k === DESC_APPEND_KEY) return { index, header, key: null, status: 'append' };
      return k === null ? { index, header, key: null, status: 'ignored' } : { index, header, key: k, status: 'override' };
    }
    const key = header.trim() ? aliases.get(normalizeHeader(header)) ?? null : null;
    return key ? { index, header, key, status: 'auto' } : { index, header, key: null, status: 'ignored' };
  });
  const owner = new Map<string, number>();
  for (const c of columns) if (c.status === 'override' && c.key && !owner.has(c.key)) owner.set(c.key, c.index);
  for (const c of columns) {
    if (!c.key || (c.status !== 'auto' && c.status !== 'override')) continue;
    const at = owner.get(c.key);
    if (at === undefined) owner.set(c.key, c.index);
    else if (at !== c.index) c.status = 'duplicate';
  }
  const used = new Set(owner.keys());
  const missing = spec.required.filter((k) => !used.has(k));
  const inverted = Object.entries(spec.inverted).filter(([from, to]) => used.has(from) && !used.has(to)).map(([from, to]) => ({ from, to }));
  return {
    columns,
    missing,
    req: `${spec.required.length - missing.length}/${spec.required.length}`,
    legacy: spec.legacyKeys.some((k) => used.has(k)),
    inverted,
  };
}

const cellText = (v: unknown): string => (v == null ? '' : String(v).trim());

/**
 * 한 행 → 키별 값(앞뒤 공백 제거 문자열, 빈 칸 · 짧은 행은 ''). ignored · duplicate 열은 읽지 않는다. 뒤집는 열은 N → 'Y', 그 밖 → ''.
 * append 열은 값이 있으면 desc 끝에 ‘머리글: 값’ 줄로(줄바꿈 구분) — 설명이 비었으면 덧붙인 줄만 남는다.
 */
export function pickRow(cells: ReadonlyArray<unknown>, map: HeaderMap): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of map.columns) if (c.key && (c.status === 'auto' || c.status === 'override')) out[c.key] = cellText(cells[c.index]);
  for (const { from, to } of map.inverted) out[to] = (out[from] ?? '').toUpperCase() === 'N' ? 'Y' : '';
  const extra = map.columns
    .filter((c) => c.status === 'append')
    .map((c) => [c.header.trim(), cellText(cells[c.index])] as const)
    .filter(([, v]) => v !== '')
    .map(([h, v]) => `${h}: ${v}`);
  if (extra.length) out.desc = [out.desc ?? '', ...extra].filter(Boolean).join('\n');
  return out;
}
