/**
 * 사전 엑셀 일괄(SC-13) 1 ~ 4단계 순수 규칙 — 목업 docs/ux/mockups/excel-import.html(render · drawKind · takeFile · startValidate · KC).
 * 판정(분류 · 매핑 · 상한)은 공용(@neodb/domain · @neodb/rules)과 서버가 하고, 여기는 그 결과를 목업 문구 · 상태로 옮긴다.
 * 문구 안의 <b>…</b>는 화면이 굵은 글자로만 그린다(Rich — HTML로 넣지 않음).
 */
import {
  DICT_BATCH_CALC,
  DICT_BATCH_DESC_APPEND,
  DICT_BATCH_FILE_EXTS,
  DICT_BATCH_HEADER_SPECS,
  DICT_BATCH_HIDDEN_KEYS,
  DICT_BATCH_KIND_NAME,
  IMPORT_ISSUE_CODES,
  dictBatchStateLabel,
  dictUploadLimitMessage,
  type DictBaseline,
  type DictBatchKind,
  type DictBatchCounts,
  type DictBatchMode,
  type DictBatchStateLabel,
  type DictRowValues,
} from '@neodb/domain';
import { mapHeaders, type HeaderSpec } from '@neodb/rules';
import type { HeaderMapLite } from './types';
import { fmtAt } from '../uploads/uploadsRules';
import { blankFileName } from '../dictionary/exportPort';

/* ---------- 열 매핑(3단계) ---------- */

/**
 * 열 매핑 전체 overrides — 미리보기와 열 매핑 PUT이 같은 값을 쓴다(TP3104-R1-01 · R2-01).
 * 계약(dict-batch PUT mapping): 서버는 요청 overrides만 mapHeaders에 적용한다 — 이전에 고른 열을 기억하지 않는다.
 * 그래서 서버가 확정한 매핑(앞서 고른 열) 위에 지금 고른 값(picked)을 얹어 늘 전체를 보낸다.
 * 확정 매핑은 키가 아니라 열(머리글 위치) 기준으로 되살린다(TP3104-R3-01) — 같은 키 후보 열이 둘(도메인명 · 표준도메인)이어도
 * 서버가 override로 돌려준 열은 그대로 override, ignored인데 머리글로는 연결되는 열은 null, 키가 머리글 연결과 다른 열은 그 키.
 * 지금 고른 키를 확정 매핑의 다른 열이 쥐고 있으면 그 열의 확정은 푼다 — 지금 고른 열이 앞선다(mapHeaders 수동 연결 우선과 같은 결과).
 */
export function mappingOverrides(kind: DictBatchKind, hm: HeaderMapLite, picked: Record<number, string | null>): Record<number, string | null> {
  const spec = DICT_BATCH_HEADER_SPECS[kind] as unknown as HeaderSpec;
  const auto = mapHeaders(
    hm.columns.map((c) => c.header),
    spec,
  ).columns;
  const fixed: Record<number, string | null> = {};
  for (const c of hm.columns) {
    const autoKey = auto[c.index]?.key ?? null;
    if (c.status === 'append') fixed[c.index] = DICT_BATCH_DESC_APPEND;
    else if (c.status === 'override') fixed[c.index] = c.key;
    else if (c.status === 'ignored') {
      if (autoKey !== null) fixed[c.index] = null;
    } else if ((c.key ?? null) !== autoKey) fixed[c.index] = c.key;
  }
  // 설명에 덧붙이기(@desc+)는 키가 아니라 처리 방식 — 여러 열이 함께 쓸 수 있다
  const taken = new Set(Object.values(picked).filter((k): k is string => k !== null && k !== DICT_BATCH_DESC_APPEND));
  for (const [i, k] of Object.entries(fixed)) if (k !== null && taken.has(k) && !Object.hasOwn(picked, i)) delete fixed[Number(i)];
  return { ...fixed, ...picked };
}

/** PUT 본문 모양(열 번호 문자열 → 키 | null) */
export const overridesBody = (ov: Record<number, string | null>): Record<string, string | null> => Object.fromEntries(Object.entries(ov).map(([i, k]) => [String(i), k]));

export const TITLE = '사전 엑셀 일괄';
export const STEP_NAMES = ['방식·종류', '업로드', '열 매핑', '검증·비교', '결과 검토·보정', '신청'] as const;
export type XStep = 1 | 2 | 3 | 4 | 5 | 6;
/** 4단계 검증 진행 폴링 간격(F-1279) — worker는 1초 · 5%마다 진행을 기록하므로 그보다 촘촘히 물어 중간 값을 놓치지 않는다. 다른 단계는 DICT_BATCH_POLL_MS */
export const VERIFY_POLL_MS = 250;
export const STAGES = ['입력 형식', '업무 규칙', '기준본·현재 사전 비교', '결재 대기 확인'] as const;

/* ---------- 종류 · 방식 ---------- */

export interface KindDef {
  kind: DictBatchKind;
  /** 주소 ?kind= 값 · 목업 data-k */
  ko: '단어' | '도메인' | '용어' | '코드';
  label: string;
  /** 종류 단추 title · 설명 문구 */
  desc: string;
  sheet: string;
  /** 추가 검사 안내(목업 KC.note2) — 없으면 '' */
  note: string;
  /** 필수 항목 이름(성공 배너) — 없으면 '' */
  reqNames: string;
  /** 숨김 열이 없을 때 짝을 찾는 기준 */
  pairBy: string;
}

export const KINDS: readonly KindDef[] = [
  {
    kind: 'word',
    ko: '단어',
    label: '표준단어',
    desc: '단어명·약어·영문명·형식단어·동의어·금칙어',
    sheet: '표준단어',
    note: '단어 양식은 <b>영문약어명 중복(W-DUPABBR)·비슷한 약어(W-SIMABBR, 경고)·약어 길이(W-ABBRLEN)</b>를 추가로 검사합니다.',
    reqNames: '단어명·영문약어명·영문명',
    pairBy: '단어명',
  },
  {
    kind: 'domain',
    ko: '도메인',
    label: '표준도메인',
    desc: '그룹·형식단어·타입·길이 (도메인명은 계산)',
    sheet: '표준도메인',
    note: '도메인 양식은 <b>데이터 타입(D-BADTYPE: N·C·V·D·T)</b>과 <b>도메인명 규칙(D-NAMERULE: 분류+타입+길이)</b>을 추가로 검사합니다.',
    reqNames: '분류·데이터 타입·길이',
    pairBy: '분류+타입+길이',
  },
  { kind: 'term', ko: '용어', label: '표준용어', desc: '용어명·도메인·설명 (약어는 계산)', sheet: '표준용어', note: '', reqNames: '', pairBy: '이름+약어' },
  {
    kind: 'code',
    ko: '코드',
    label: '코드값',
    desc: '코드 그룹별로 한 결재 단위',
    sheet: '코드값',
    note: '코드값은 <b>코드 그룹별로 한 결재 항목</b>이 됩니다. 같은 코드 안 중복(CV-DUP)과 도메인 길이(CV-LEN)를 추가로 검사합니다.',
    reqNames: '코드·코드값·코드값명',
    pairBy: '코드+코드값',
  },
];

export const kindDef = (k: DictBatchKind): KindDef => KINDS.find((x) => x.kind === k)!;
/** ?kind=단어|도메인|용어|코드 — 없거나 모르는 값이면 표준용어(목업 기본) */
export const kindFromParam = (p: string | null): DictBatchKind => KINDS.find((x) => x.ko === p)?.kind ?? 'term';
export const modeFromParam = (p: string | null): DictBatchMode => (p === 'init' ? 'init' : 'roundtrip');
/** 머리 배지 — ‘기관 사전 · 표준{종류}’ + 묶음 번호 */
export const crumbText = (k: DictBatchKind, no?: string | null): string => `기관 사전 · ${kindDef(k).label}${no ? ` · ${no}` : ''}`;
/** 빈 양식 파일 이름(응답에 이름이 없을 때) — 서버 규칙 KDA표준사전_{종류}_{yyyymmdd-hhmm}_빈양식.xlsx(T-P4-010 F-1267, 사전 내려받기와 같은 함수) */
export const blankFormName = (k: DictBatchKind, at: Date = new Date()): string => blankFileName(k, at);

/** 받침이 있으면 ‘이’, 없으면 ‘가’(한글이 아니면 ‘이’) */
const iGa = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 === 0 ? '가' : '이';
};
/** 3단계 — 필수 열이 연결되지 않았을 때 경고(HEADER_MISSING은 매핑으로 고친다) */
export function missingText(labels: Readonly<Record<string, string>>, missing: readonly string[]): string {
  const names = missing.map((k) => (labels[k] ?? k).replace(/\s*\*$/, ''));
  const last = names[names.length - 1] ?? '';
  return `필수 항목 ${names.map((n) => `‘${n}’`).join('·')}${iGa(last)} 연결되지 않았습니다 — 표에서 그 열을 고르세요`;
}
export const MISSING_HINT = '필수 항목을 모두 연결하세요';

/**
 * 2단계 기준본 배너(목업 drawBL · BH-excel-import-003). 묶음이 있으면 그 묶음이 고정한 기준본(batch.baseline — 범위 이름),
 * 올리기 전이면 내가 내려받은 가장 최근 기준본(GET dict-baselines/latest — ‘{시각} {이름}이 내려받은 … ({범위} · n건)’).
 * 둘 다 모르면(기록 없음 · 읽기 실패) 숨김 열 기준 안내
 */
/** latest: 기준본 기록 · 'none' = 기록 없음(204 — 계약 ‘편집용 파일을 먼저 내려받으세요’ 안내, TP4003-06) · null = 읽지 못함(숨김 열 기준 안내) */
export function blText(mode: DictBatchMode, batch: { baselineId: string | null; baseline?: DictBaseline | null } | null, latest: DictBaseline | 'none' | null = null): string {
  if (mode === 'init') return '<b>초기 적재</b> — 기준본 없이 새 항목만 등록합니다. 빠짐·충돌 판정은 하지 않습니다.';
  const tail = ' 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.';
  if (batch?.baselineId) {
    const scope = batch.baseline?.id === batch.baselineId ? batch.baseline.scopeLabel : '';
    return `<b>기준본 ${batch.baselineId}</b> — 이 묶음이 고정한 편집용 파일 기준입니다${scope ? `(${scope})` : ''}.${tail}`;
  }
  if (!batch && latest === 'none') return '<b>편집용 파일을 먼저 내려받으세요</b> — 내가 내려받은 이 종류의 기준본 기록이 없습니다. 올린 파일은 편집용 파일의 숨김 열(항목 ID·버전·기준본)로 내려받은 기준본을 찾아 판정합니다.';
  if (!batch && latest && latest !== 'none') return `<b>기준본 ${latest.id}</b> — ${fmtAt(latest.at)} ${latest.byName}이 내려받은 편집용 파일 기준입니다(${latest.scopeLabel} · ${latest.itemsN.toLocaleString('en-US')}건).${tail}`;
  return '<b>편집용 파일 기준</b> — 편집용 파일의 숨김 열(항목 ID·버전·기준본)로 내려받은 기준본을 찾아, 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.';
}

/* ---------- 파일 ---------- */

export const fmtSize = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export interface FileProblem {
  /** type = 형식(목업 #type-err) · limit = 상한(#big-err) · file = 읽기 실패 */
  kind: 'type' | 'limit' | 'file';
  head: string;
  tail: string;
}

/** ‘머리 · 꼬리’ — 목업 배너는 첫 ‘ · ’ 앞을 굵게 */
function split(msg: string): { head: string; tail: string } {
  const i = msg.indexOf(' · ');
  return i < 0 ? { head: msg, tail: '' } : { head: msg.slice(0, i), tail: msg.slice(i + 3) };
}

/** 고른 파일 검사(목업 takeFile) — 형식 먼저, 그다음 20MB. 행 수(10만)는 서버가 읽으며 본다 */
export function fileProblem(f: { name: string; size: number }): FileProblem | null {
  const ext = /\.[^.]+$/.exec(f.name)?.[0]?.toLowerCase() ?? '';
  if (!(DICT_BATCH_FILE_EXTS as readonly string[]).includes(ext))
    return { kind: 'type', head: `올릴 수 없습니다 — ‘${f.name}’`, tail: 'XLSX · XLS · CSV 파일만 올릴 수 있습니다. 사전에서 내려받은 편집용 엑셀이나 빈 양식을 쓰세요.' };
  const lim = dictUploadLimitMessage({ bytes: f.size });
  return lim ? { kind: 'limit', ...split(lim) } : null;
}

const LIMIT_CODES = new Set(['FILE_TOO_MANY_ROWS', 'FILE_UNZIP_TOO_LARGE', 'FILE_TOO_MANY_CELLS', 'FILE_READ_TIMEOUT']);

/** 서버가 읽다가 멈춘 묶음(status failed)의 배너 — 서버 문구가 먼저, 없으면 IMPORT_ISSUE_CODES 문구 */
export function batchFail(b: { errorCode: string | null; errorMsg: string | null }): FileProblem {
  const code = b.errorCode ?? 'FILE_UNREADABLE';
  const def = (IMPORT_ISSUE_CODES as Record<string, { msg: string } | undefined>)[code] ?? IMPORT_ISSUE_CODES.FILE_UNREADABLE;
  const msg = b.errorMsg || def.msg;
  return { kind: LIMIT_CODES.has(code) ? 'limit' : 'file', ...split(msg) };
}

/* ---------- 단계 막대 · 하단 바(목업 render · drawHint) ---------- */

export interface StepItem {
  k: XStep;
  name: string;
  state: 'done' | 'cur' | '';
  /** 지난 단계로 돌아가는 단추 — 검증·비교(4) 단계와 검증 중에는 없음 */
  back: boolean;
}

export function stepItems(cur: XStep): StepItem[] {
  return STEP_NAMES.map((name, i) => {
    const k = (i + 1) as XStep;
    return { k, name, state: k < cur ? 'done' : k === cur ? 'cur' : '', back: k < cur && k !== 4 && cur !== 4 };
  });
}

export const prevDisabled = (cur: XStep): boolean => cur === 1 || cur === 4;
export const nextDisabled = (cur: XStep, hasFile: boolean): boolean => (cur === 2 && !hasFile) || cur === 4;
export const nextLabel = (cur: XStep): string => (cur === 5 ? '신청 준비' : cur === 3 ? '검증 시작' : cur === 2 ? '열 매핑 확인' : cur === 1 ? '파일 올리기' : '다음');
export const hintText = (cur: XStep, hasFile: boolean): string => (cur === 2 && !hasFile ? '파일을 선택하세요' : cur === 4 ? '검증이 끝나면 결과 검토로 넘어갑니다' : '');

/* ---------- 열 매핑(목업 KC.map) ---------- */

/** ‘확인 필요’ 열의 처리 방식 선택지(목업 441줄 — (가져오지 않음) · 설명에 덧붙이기, F-1315). 값 = domain DICT_BATCH_DESC_APPEND */
export const DESC_APPEND_LABEL = '설명에 덧붙이기';
/** 설명 칸이 있는 양식만 덧붙일 수 있다(코드값은 서버 400) */
export const appendable = (kind: DictBatchKind): boolean => (DICT_BATCH_HEADER_SPECS[kind].keys as readonly string[]).includes('desc');

export interface MapRow {
  index: number;
  header: string;
  example: string;
  /** NeoDB 항목(필수면 ‘ *’) — 연결 안 됨이면 '' */
  to: string;
  badge: '자동' | '조회 전용' | '합침' | '확인 필요' | '왕복 식별';
  tone: 'success' | 'info' | 'warning' | '';
  /** 구 양식 별칭으로 연결됨 */
  alias: boolean;
  /** 계산 값 — 참고만 */
  calc: boolean;
  /** 고를 수 있는 열(확인 필요) */
  pick: boolean;
  key: string | null;
}

const HIDDEN = new Set<string>(DICT_BATCH_HIDDEN_KEYS);

export function mapRows(kind: DictBatchKind, hm: HeaderMapLite, example: DictRowValues): MapRow[] {
  const spec = DICT_BATCH_HEADER_SPECS[kind];
  const labels = spec.labels as Record<string, string>;
  const req = spec.required as readonly string[];
  const calc = DICT_BATCH_CALC[kind] as readonly string[];
  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  return hm.columns.map((c) => {
    const base = { index: c.index, header: c.header, key: c.key, alias: false, calc: false, pick: false };
    if (!c.key || c.status === 'ignored' || c.status === 'duplicate') return { ...base, example: '', to: '', badge: '확인 필요', tone: 'warning', pick: true };
    const ex = (example as Record<string, string | undefined>)[c.key] ?? '';
    if (HIDDEN.has(c.key)) return { ...base, example: ex, to: '왕복 식별', badge: '왕복 식별', tone: 'success' };
    const label = labels[c.key] ?? c.key;
    const alias = norm(c.header) !== norm(label) && norm(c.header) !== norm(c.key);
    const to = `${label}${req.includes(c.key) ? ' *' : ''}`;
    // 계산 값은 ‘참고만’ 표시가 먼저(목업 — 별칭 표시 없음)
    if (calc.includes(c.key)) return { ...base, example: ex, to, calc: true, badge: '조회 전용', tone: '' };
    if (kind === 'domain' && c.key === 'scale') return { ...base, example: ex, to, alias, badge: '합침', tone: 'info' };
    return { ...base, example: ex, to, alias, badge: '자동', tone: 'success' };
  });
}

/** 매핑 요약 줄의 안내 배지 · 글(목업 KC.note) — 확인 필요 열이 있으면 그것이 먼저 */
export function mapNote(kind: DictBatchKind, rows: ReadonlyArray<MapRow & { picked?: string | null }>): { badge: string; text: string } | null {
  const pick = rows.filter((r) => r.pick);
  if (pick.length) {
    // 고른 처리 방식대로 — 가져오지 않는 열 · 설명에 덧붙이는 열(F-1315). 다른 칸으로 고른 열은 가져온다
    const off = pick.filter((r) => !r.picked).map((r) => r.header);
    const add = pick.filter((r) => r.picked === DICT_BATCH_DESC_APPEND).map((r) => r.header);
    const text = [off.length ? `${off.join(' · ')} 열은 가져오지 않음으로 둡니다` : '', add.length ? `${add.join(' · ')} 열은 설명에 덧붙입니다` : ''].filter(Boolean).join(' · ');
    return { badge: `확인 필요 ${pick.length}`, text: text || `${pick.map((r) => r.header).join(' · ')} 열을 골랐습니다` };
  }
  if (kind === 'domain') return { badge: '계산 열 1', text: '파일의 도메인명은 분류+타입+길이와 맞는지만 확인합니다' };
  if (kind === 'code') return { badge: '묶음 1', text: '코드 그룹 하나가 결재 항목 하나가 됩니다' };
  return null;
}

/** 성공 배너(목업 KC.ok) */
export function mapOk(kind: DictBatchKind, mode: DictBatchMode, hasHidden: boolean): string {
  const d = kindDef(kind);
  const head = d.reqNames ? `필수 항목(${d.reqNames})이 모두 연결됐습니다.` : '필수 항목이 모두 연결됐습니다.';
  if (mode === 'init' || !hasHidden) return head;
  return `${head} 숨김 열(항목 ID)로 사전과 짝을 찾고, 숨김 열이 없는 행은 <b>${d.pairBy}</b>으로 짝을 찾습니다.`;
}

/* ---------- 검증 진행(목업 startValidate) ---------- */

export const stageOf = (pct: number): number => Math.min(3, Math.floor(pct / 25));
const num = (n: number) => n.toLocaleString('en-US');
export const progressText = (done: number, total: number, pct: number): string => `${num(done)} / ${num(total)}행 확인 · ${pct}% · ${pct >= 100 ? '완료' : STAGES[stageOf(pct)]}`;

/** 하단 바 저장 표시(목업 persist) — 조회 전용이면 ‘조회 전용’ */
export function savedText(b: { no: string; updatedAt: string } | null, canWrite: boolean, hhmm: (iso: string) => string = localHhmm): string {
  if (!b) return '';
  if (!canWrite) return '조회 전용';
  return `${b.no} · 임시 저장 ${hhmm(b.updatedAt)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
export function localHhmm(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function localAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ---------- 최근 업로드 · 조회 전용 ---------- */

export interface BatchLite {
  id: string;
  no: string;
  kind: DictBatchKind;
  state: DictBatchStateLabel;
  by: string;
  createdAt: string;
  fileName: string;
  rowsTotal: number;
  holdLeft: number;
  docs: ReadonlyArray<{ id: string }>;
}

/** 최근 업로드 한 줄(목업 step 1 recent · 업로드 이력과 같은 상태 함수) */
export function recentRow(b: BatchLite, meId: string) {
  const s = b.state;
  const cls = s === '반영됨' ? 'b-success' : s === '보완' ? 'b-danger' : s === '취소' ? '' : 'b-info';
  const resume = (s === '임시 저장' || s === '보완') && b.by === meId;
  return {
    no: b.no,
    at: localAt(b.createdAt),
    file: `${DICT_BATCH_KIND_NAME[b.kind]} · ${b.rowsTotal}행`,
    badge: { text: dictBatchStateLabel(s), cls },
    hold: b.holdLeft ? `보류 ${b.holdLeft} 남음` : '',
    doc: b.docs.length ? b.docs[b.docs.length - 1]!.id : '',
    action: resume ? { label: '이어서 작업', href: `/excel-import?resume=${encodeURIComponent(b.id)}` } : { label: '보기', href: `/uploads?b=${encodeURIComponent(b.id)}` },
  };
}

/** ‘으로/로’ — 받침이 있고 ㄹ이 아니면 ‘으로’(목업 josa) */
export function josaRo(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  const fin = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0;
  return word + (fin && fin !== 8 ? '으로' : '로');
}

/** 종류를 바꿨을 때(목업 kinds click) · 저장 묶음의 종류 · 방식 고정 안내 */
export const kindChangedToast = (k: DictBatchKind): string => `종류를 ${josaRo(kindDef(k).label)} 바꿨습니다 — 그 양식 파일을 다시 선택하세요`;
export const kindLockedToast = (no: string, k: DictBatchKind): string => `${no}는 ${DICT_BATCH_KIND_NAME[k]} 묶음이라 종류를 바꿀 수 없습니다 — 새 업로드로 시작하세요`;
export const MODE_LOCKED = '이미 저장된 묶음은 방식을 바꿀 수 없습니다 — 새 업로드로 시작하세요';
export const DROP_LATE = '파일은 1 · 2단계에서 올립니다 — [파일 바꾸기]로 돌아가세요';
export const dropManyToast = (n: number): string => `파일 ${n}개 중 첫 파일만 올립니다 — 한 번에 한 파일`;
export const newBatchToast = (no: string): string => `새 파일은 새 업로드 묶음으로 검증합니다 — ${no}의 보정·선택은 그 묶음에 그대로 남습니다(업로드 이력에서 이어서 작업)`;
export const CANCELLED = '검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)';
export const doneToast = (no: string): string => `검증·비교 완료 — ${no}로 임시 저장했습니다`;

/** 5단계 상태 칩(목업 drawGrid chips) — 할 일이 있는 상태가 먼저 */
export const CHIP_ORDER: ReadonlyArray<[keyof DictBatchCounts, string]> = [
  ['err', '오류'],
  ['conflict', '충돌'],
  ['pick', '후보 선택'],
  ['new', '신규'],
  ['chg', '변경'],
  ['same', '동일'],
  ['waitSame', '같은 내용 결재 중'],
  ['waitDiff', '다른 내용 결재 중'],
  ['pre', '선행 승인'],
  ['missing', '빠짐'],
];

/** 예시 파일(목업 [예시 파일로 해 보기]) — 종류의 양식 머리글 + 예시 행 두 줄, CSV(UTF-8) */
const SAMPLE: Record<DictBatchKind, string[][]> = {
  term: [
    ['용어명', '도메인명', '설명'],
    ['산출물승인일자', '연월일C8', '발주처가 산출물을 승인한 날짜'],
    ['산출물검수결과코드', '코드C2', '검수 결과 구분'],
  ],
  word: [
    ['단어명', '영문약어명', '영문명', '설명'],
    ['완화', 'MTGT', 'mitigation', '위험의 영향이나 발생 가능성을 줄임'],
    ['산출물', 'DLVRBL', 'deliverable', '사업 수행 결과로 내는 문서'],
  ],
  domain: [
    ['도메인 그룹', '데이터 타입', '길이', '소수점 길이', '설명'],
    ['금액', 'N', '18', '2', '소수 둘째 자리까지의 금액(원)'],
    ['연월일', 'C', '8', '', 'YYYYMMDD 날짜'],
  ],
  code: [
    ['코드', '코드값', '코드값명', '순서'],
    ['요구사항상태', 'R', '접수', '1'],
    ['요구사항상태', 'A', '승인', '2'],
  ],
};
export const sampleName = (k: DictBatchKind): string => `예시_${kindDef(k).sheet}.csv`;
export const sampleCsv = (k: DictBatchKind): string => SAMPLE[k].map((r) => r.join(',')).join('\r\n') + '\r\n';

export const RO_REASON = '사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다';
/** 조회 전용 배너(목업 — 역할에 dict.request가 없을 때) */
export const roBanner = (name: string, reason: string): string =>
  `<b>조회 전용</b> — ${name}님 역할은 ${reason}. 파일을 올려 오류를 확인하고 가이드를 내려받을 수는 있지만, 고치기와 신청은 할 수 없습니다. 신청은 DA·모델러에게 요청하세요.`;
