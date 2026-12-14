/**
 * 사전 엑셀 일괄(SC-13) 5단계 결과 검토 · 보정의 순수 규칙 — 목업 docs/ux/mockups/excel-import.html
 * (drawGrid · drawPanel · cellV · rowVis · leftText · preOk · frMatches · drawAuto · nextErr · undo).
 * 행 판정(재판정)은 서버가 한다(POST /dict-batches/{id}/fixes — 결재 재검사와 같은 rules classifyDictRow).
 * 여기는 거르기 · 문구 · 칸 형식 검사(서버로 보내기 전) · 되돌리기 본문 · 찾아 바꾸기 대상 고르기만.
 */
import { DICT_BATCH_CALC, DICT_BATCH_CMP, DICT_BATCH_RULES, DICT_ROW_LABELS, DICT_ROW_STATE_META, type CheckPolicy, type DictBatchCounts, type DictBatchKind, type DictRowField, type DictRowState, type DictRowValues } from '@neodb/domain';
import { domainNameOf, josa } from '@neodb/rules';
import type { DictBatchEdit, DictBatchRow } from './types';

/* ---------- 표 열(목업 KC.cols — 라벨 · 계산 · 고정폭 글꼴) ---------- */

export interface GridCol {
  f: DictRowField;
  label: string;
  calc?: boolean;
  mono?: boolean;
}
export const GRID_COLS: Readonly<Record<DictBatchKind, readonly GridCol[]>> = {
  term: [{ f: 'name', label: '용어명' }, { f: 'abbr', label: '약어', calc: true, mono: true }, { f: 'dom', label: '도메인', mono: true }, { f: 'desc', label: '설명' }],
  word: [{ f: 'name', label: '단어명' }, { f: 'abbr', label: '영문약어명', mono: true }, { f: 'eng', label: '영문명' }, { f: 'desc', label: '설명' }],
  domain: [{ f: 'name', label: '도메인명', calc: true, mono: true }, { f: 'dg', label: '분류(그룹)' }, { f: 'type', label: '타입', mono: true }, { f: 'len', label: '길이', mono: true }, { f: 'desc', label: '설명' }],
  code: [{ f: 'grp', label: '코드' }, { f: 'v', label: '코드값', mono: true }, { f: 'nm', label: '코드값명' }, { f: 'ord', label: '순서', mono: true }],
};
/** 칸 이름(행 상세 · 알림 · 찾아 바꾸기 미리보기) — 목업 KC.lbl */
export const fieldLabel = (kind: DictBatchKind, f: string): string => (DICT_ROW_LABELS[kind] as Record<string, string | undefined>)[f] ?? GRID_COLS[kind].find((c) => c.f === f)?.label ?? f;
/** 행 상세 값 비교의 칸(목업 KC.cmp) — 도메인 소수점 길이는 길이 칸에 함께 */
export const cmpFields = (kind: DictBatchKind, r?: Pick<DictBatchRow, 'values' | 'fixed' | 'old'>): readonly DictRowField[] => {
  const fs = DICT_BATCH_CMP[kind].filter((f) => !(kind === 'domain' && f === 'scale'));
  // BH-excel-import-075(조정자 결정): 도메인 영문약어명 끝(_{타입}{길이})은 계산 값 — 결과 표에 칸이 없어 행 상세 값 비교에 이전 · 새 값 줄로 보인다(서버가 실을 때)
  const hasAbbr = (v: DictRowValues | null | undefined) => !!v && v.abbr !== undefined;
  return kind === 'domain' && r && (hasAbbr(r.values) || hasAbbr(r.fixed) || hasAbbr(r.old)) ? [...fs, 'abbr'] : fs;
};

/* ---------- 행 값 ---------- */

export const val = (r: Pick<DictBatchRow, 'values'>, f: string): string => (r.values as Record<string, string | undefined>)[f] ?? '';
/** 행 이름(머리 · 체크박스 라벨) — 코드값은 ‘값 이름’(목업 syncRow) */
export const rowName = (kind: DictBatchKind, r: Pick<DictBatchRow, 'values'>): string => (kind === 'code' ? `${val(r, 'v')} ${val(r, 'nm')}`.trim() : val(r, 'name'));
/** 원본 행 번호 — 파일에서 빠진 행은 ‘—’ */
export const rowNo = (r: Pick<DictBatchRow, 'r'>): string => (r.r == null ? '—' : String(r.r));

/** 표 칸 하나를 어떻게 그리나(목업 cellV) */
export type CellView = { t: 'err'; v: string } | { t: 'fix'; v: string; file: string } | { t: 'chg'; v: string; old: string } | { t: 'plain'; v: string };
export function cellView(r: DictBatchRow, f: DictRowField): CellView {
  const v = val(r, f);
  if (r.st === 'err' && r.bad === f) return { t: 'err', v };
  const file = r.fixed ? (r.fixed as Record<string, string | undefined>)[f] : undefined;
  if (file !== undefined && file !== v) return { t: 'fix', v, file };
  const old = r.old ? (r.old as Record<string, string | undefined>)[f] : undefined;
  if (old !== undefined && old !== v) return { t: 'chg', v, old };
  return { t: 'plain', v };
}

/* ---------- 거르기(목업 rowVis — 표 · 패널 · F8 · 자동 수정 · 찾아 바꾸기가 같은 규칙) ---------- */

export interface ViewFilter {
  st: DictRowState | '';
  rule: string;
  recent: boolean;
}
export const NO_FILTER: ViewFilter = { st: '', rule: '', recent: false };
export const rowVis = (r: DictBatchRow, v: ViewFilter, lastRows: ReadonlySet<number> | null): boolean =>
  (!v.st || r.st === v.st) && (!v.rule || r.rule === v.rule) && (!v.recent || !lastRows || lastRows.has(r.n));
export const filtered = (v: ViewFilter): boolean => !!(v.st || v.rule || v.recent);

/** 칩 — 할 일이 있는 상태 6개가 앞, 나머지는 [더보기…](목업 list standard Q4) */
export const CHIP_LABEL: Readonly<Record<DictRowState | '', string>> = {
  '': '전체',
  new: '신규',
  chg: '변경',
  same: '동일',
  waitSame: '같은 내용 결재 중',
  waitDiff: '다른 내용 결재 중',
  conflict: '충돌',
  pick: '후보 선택',
  pre: '선행 승인',
  err: '오류',
  missing: '빠짐',
};
export const CHIP_MAIN: ReadonlyArray<DictRowState | ''> = ['', 'err', 'conflict', 'pick', 'new', 'chg'];
export const CHIP_MORE: readonly DictRowState[] = ['same', 'waitSame', 'waitDiff', 'pre', 'missing'];

/** 오류 규칙별 건수(처음 나온 순) — 오류 요약 줄의 규칙 단추 */
export function errRules(rows: readonly DictBatchRow[]): Array<[string, number]> {
  const by = new Map<string, number>();
  for (const r of rows) if (r.st === 'err' && r.rule) by.set(r.rule, (by.get(r.rule) ?? 0) + 1);
  return [...by];
}
export const ruleLabel = (rule: string): string => (DICT_BATCH_RULES as Record<string, { label: string } | undefined>)[rule]?.label ?? rule;
export const ruleGuide = (rule: string | null): string => (rule ? ((DICT_BATCH_RULES as Record<string, { guide: string } | undefined>)[rule]?.guide ?? '') : '');

/* ---------- 남은 확인 · 하단 안내(목업 leftText · drawHint) ---------- */

/** 신청 대상(목업 plan) — 신규 · 변경 · 고른 후보 · 파일 값을 고른 충돌, 사용 중지 = 빠짐에서 사용 중지 신청 */
export function planOf(rows: readonly DictBatchRow[]): { sub: number; warn: number; pickLeft: number; hold: number; unuse: number } {
  let sub = 0;
  let warn = 0;
  let pickLeft = 0;
  let hold = 0;
  let unuse = 0;
  for (const r of rows) {
    const inSub = r.st === 'new' || r.st === 'chg' || (r.st === 'pick' && r.pick != null) || (r.st === 'conflict' && r.choice === 'file');
    if (inSub) {
      sub++;
      if (r.warn) warn++;
    }
    if (r.st === 'pick' && r.pick == null) pickLeft++;
    if (r.st === 'waitDiff' || r.st === 'pre') hold++;
    if (r.st === 'missing' && r.choice === 'unuse') unuse++;
  }
  return { sub, warn, pickLeft, hold, unuse };
}
export function leftText(rows: readonly DictBatchRow[], c: Pick<DictBatchCounts, 'conflict' | 'missing'>): string {
  const p = planOf(rows);
  const parts = (
    [
      [p.warn, '경고 확인'],
      [p.pickLeft, '후보 미선택'],
      [c.conflict, '충돌'],
      [p.hold, '보류'],
      [c.missing, '빠짐'],
    ] as Array<[number, string]>
  )
    .filter(([n]) => n)
    .map(([n, l]) => `${l} ${n}`);
  return parts.length ? `남은 확인: ${parts.join(' · ')}` : `남은 확인 없음 — 신청 ${p.sub + p.unuse}건`;
}
/** 하단 바 안내(BH-093) */
export function hint5(canWrite: boolean, roReason: string, errN: number, left: string): string {
  if (!canWrite) return `조회 전용 — ${roReason}`;
  return errN ? `오류 ${errN}행은 신청에서 빠집니다 · F8 다음 오류` : `오류 없음 · ${left}`;
}

/** 재판정 결과 한 줄(목업 verdict) */
export const verdict = (c: Pick<DictBatchRow, 'st' | 'why' | 'warn'>): string =>
  c.st === 'err' ? `오류 · ${c.why}` : c.st === 'pre' ? `보류 · ${c.why}` : `통과 · ${DICT_ROW_STATE_META[c.st].label}${c.warn ? '(경고)' : ''}`;
/** 고친 뒤 토스트의 판정(목업 commitCell · fixRow — CX-03 실제로 찾은 것을 말한다) */
export const afterVerdict = (c: Pick<DictBatchRow, 'st' | 'why' | 'warn'>, still = '칸은 통과했지만 아직 오류: '): string =>
  c.st === 'err' ? `${still}${c.why}` : c.st === 'pre' ? '형식은 통과 · 구성 단어 승인 대기로 보류' : verdict(c);

/* ---------- 칸 형식 검사(서버 재판정 전 — 목업 preOk) ---------- */

const TYPES = ['N', 'C', 'V', 'D', 'T'];
/**
 * 서버로 보내기 전에 막는 형식(결재 재검사가 모르는 것 · 도메인 구성). ''이면 통과.
 * 단어 · 용어 이름 · 단어 약어의 검수 기준(차단) 문구는 서버 미리보기(preview)가 같은 규칙으로 돌려준다(BH-066 · 071).
 */
export function preOk(kind: DictBatchKind, r: DictBatchRow, f: string, v: string, pol?: Pick<CheckPolicy, 'naming'>): string {
  if (!v.trim()) return '빈 값은 쓸 수 없습니다';
  if (f === 'name' && (kind === 'domain' || kind === 'code') && /\s/.test(v)) return '이름에 공백이 있습니다';
  if (r.st === 'err' && r.rule === 'X-ZERO' && f === 'desc' && !/^0\d+/.test(v)) return '앞자리 0이 없습니다 — 0012처럼 0을 살려 입력하세요';
  if (kind === 'domain') {
    if (f === 'type' && !TYPES.includes(v)) return '데이터 타입은 N·C·V·D·T 중 하나';
    if (f === 'len' && !/^\d+(,\d+)?$/.test(v)) return '길이는 숫자 또는 숫자,숫자(예: 18,2)';
    if (f === 'name') {
      const calc = domainNameOf(r.values, pol);
      if (v !== calc) return `도메인명은 분류+타입+길이(${calc})로 계산합니다`;
    }
  }
  return '';
}

/* ---------- 수정 제안 · 자동 수정(07 E3 — 공백 · 전각 · 대소문자 정규화, 도메인 이름 재구성) ---------- */

/**
 * 오류 행의 수정 제안 — 화면이 규칙만 보고 만들 수 있는 것. 판정(‘검사’)은 서버 미리보기로.
 * auto = 자동 수정 미리보기의 대상(목업 r.auto). 제안이 없으면 null. values = 보일 값, send = 실제로 보낼 값(없으면 values) —
 * 도메인명은 계산 칸이라 서버가 받지 않는다(‘계산 칸은 고치지 않습니다’). 구성 칸(분류 …)을 지금 값 그대로 보내면 다시 판정하며 이름을 계산해 저장한다. pol = 저장된 검수 기준(도메인 소수점 기호 — 없으면 쉼표).
 */
export function suggestFix(kind: DictBatchKind, r: DictBatchRow, pol?: Pick<CheckPolicy, 'naming'>): { values: DictRowValues; send?: DictRowValues; auto: boolean } | null {
  if (r.st !== 'err' || !r.rule) return null;
  const name = val(r, 'name');
  if (r.rule === 'T-SPACE' && /\s/.test(name)) {
    const to = name.replace(/\s+/g, '');
    return to ? { values: { name: to }, auto: true } : null;
  }
  if (r.rule === 'D-NAMERULE' && kind === 'domain') {
    // 이미 있는 항목이 쉼표로 만든 이름은 그대로 둔다(서버 판정과 같음)
    if (r.itemId && name === domainNameOf(r.values)) return null;
    const to = domainNameOf(r.values, pol);
    const from = (['dg', 'type', 'len'] as const).find((k) => val(r, k));
    return from && to !== name ? { values: { name: to }, send: { [from]: val(r, from) }, auto: true } : null;
  }
  if (r.rule === 'W-ABBRFMT') {
    const ab = val(r, 'abbr');
    const to = ab.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9_]/g, '');
    return to && to !== ab && !/^\d/.test(to) ? { values: { abbr: to }, auto: true } : null;
  }
  // 소문자 · 전각 약어는 허용 문자(P-CHARS)로 먼저 잡힌다 — 대소문자 · 전각만 고쳐 맞는 꼴이 될 때만(다른 문자는 지어내 지우지 않는다)
  if (r.rule === 'P-CHARS' && r.bad === 'abbr') {
    const ab = val(r, 'abbr');
    const to = ab.normalize('NFKC').trim().toUpperCase();
    return to !== ab && /^[A-Z][A-Z0-9_]*$/.test(to) ? { values: { abbr: to }, auto: true } : null;
  }
  // 전각 · 앞뒤 공백 — 문제 칸(bad)만
  if (r.bad && r.bad !== 'id') {
    const cur = val(r, r.bad);
    const to = cur.normalize('NFKC').trim();
    if (to && to !== cur) return { values: { [r.bad]: to }, auto: true };
  }
  return null;
}

/* ---------- 되돌리기(목업 pushUndo · undo — 서버에는 source 'undo'로 앞 값을 다시 보낸다) ---------- */

/**
 * 앞 행 → 뒤 행의 되돌리기 본문. 값은 바뀐 칸만 앞 값으로, 후보 · 선택도 앞 값으로.
 * 사용 중지 사유(unuseWhy)는 되돌리지 않는다(BH-045 · 090 — 나중에 입력한 사유는 유지).
 * 계산 칸(kind의 DICT_BATCH_CALC — 도메인명 · 용어 약어)은 싣지 않는다 — 서버는 계산 칸이 든 편집을 통째로 건너뛰고, 앞 값으로 되돌린 칸에서 다시 계산한다(TP4002b-R05).
 * 단, 구성 칸(분류 · 타입 · 길이 · 소수점)이 그대로인데 도메인명이 바뀐 작업(수정 제안 적용 — 이름 다시 계산)은 앞 도메인명을 싣는다 — 서버가 기록해 둔 이름 · 약어를 되살린다(F-1390 · 목업 undo).
 * ID 지우고 새 항목으로(087) 바꾼 행은 원래 ID(보정 기록 id = 파일의 항목 ID)를 다시 붙인다(F-1390) — 코드값 행은 항목 ID를 코드 그룹이 정하므로 싣지 않는다.
 */
export function inverseEdit(before: DictBatchRow, after: DictBatchRow, kind?: DictBatchKind): DictBatchEdit | null {
  const values: DictRowValues = {};
  const calc = kind ? (DICT_BATCH_CALC[kind] as readonly string[]) : [];
  const keys = new Set([...Object.keys(before.values), ...Object.keys(after.values)]);
  for (const k of keys) {
    if (calc.includes(k)) continue;
    const a = val(before, k);
    if (a !== val(after, k)) (values as Record<string, string>)[k] = a;
  }
  // 구성 칸을 바꾼 작업도 앞 이름이 계산 값과 달랐으면(적힌 이름 그대로 판정한 행 — D-NAMERULE · 되살린 이름) 앞 이름을 싣는다 — 서버가 기록 칸의 이름 · 약어 · 유지 상태를 되살린다(TP4002c-03)
  //   구성 칸을 바꿔 다시 계산한 이름이 앞 이름과 같아도(분류 수량 → 건수로 건수N5 그대로) 앞 이름 유지 상태가 꺼졌으므로 싣는다(TP4002c-R02)
  if (kind === 'domain') {
    const nb = val(before, 'name');
    const parts = DOMAIN_PARTS.some((k) => val(before, k) !== val(after, k));
    if (parts ? !!nb && nb !== domainNameOf(before.values) : nb !== val(after, 'name')) values.name = nb;
  }
  const e: DictBatchEdit = { n: before.n };
  if (Object.keys(values).length) e.values = values;
  if ((before.pick ?? null) !== (after.pick ?? null)) e.pick = before.pick ?? null;
  if ((before.choice ?? null) !== (after.choice ?? null)) e.choice = before.choice ?? null;
  // 항목 ID — 기존 항목 변경으로(088) 바꾼 행은 ID를 다시 지운다. 지운 원래 ID(087)는 다시 붙인다(서버는 보정 기록 id와 같을 때만 받는다 — F-1390)
  if (before.itemId === null && after.itemId !== null) e.itemId = null;
  else if (kind !== 'code' && before.itemId && after.itemId === null && (after.fixed as Record<string, string> | null | undefined)?.id === before.itemId) e.itemId = before.itemId;
  return e.values || 'pick' in e || 'choice' in e || 'itemId' in e ? e : null;
}

/** 도메인명을 이루는 칸 — 이 칸이 바뀌면 이름은 따라 바뀌어 되돌리기도 이 칸으로 한다 */
const DOMAIN_PARTS = ['dg', 'type', 'len', 'scale'] as const;

/** 되돌리기 본문이 건드리는 칸 — ‘행:칸’ 열쇠. 계산 칸은 다른 칸을 따라 바뀌므로 빼고, 후보 · 선택도 한 칸으로 센다 */
const editKeys = (kind: DictBatchKind, e: DictBatchEdit): string[] => [
  ...Object.keys(e.values ?? {})
    .filter((k) => !(DICT_BATCH_CALC[kind] as readonly string[]).includes(k))
    .map((k) => `${e.n}:${k}`),
  ...('pick' in e ? [`${e.n}:#pick`] : []),
  ...('choice' in e ? [`${e.n}:#choice`] : []),
  ...('itemId' in e ? [`${e.n}:#id`] : []),
];

/* ---------- 항목 ID 단추(목업 681 ~ 697줄 — BH-excel-import-087 · 088, F-1324) ---------- */

export type IdActionId = 'as-new' | 'as-chg';
/**
 * 행 상세의 항목 ID 단추 — X-DUPID 행 = [ID 지우고 새 항목으로](itemId null), 항목 ID 없는 X-NAMEDUP 행에 서버 dupOf가 있으면
 * [기존 항목({dupOf}) 변경으로](itemId = dupOf). 그 밖은 없음
 */
export function idAction(r: DictBatchRow): { id: IdActionId; label: string; edit: DictBatchEdit } | null {
  if (r.rule === 'X-DUPID') return { id: 'as-new', label: 'ID 지우고 새 항목으로', edit: { n: r.n, itemId: null } };
  if (r.rule === 'X-NAMEDUP' && r.dupOf && !r.itemId) return { id: 'as-chg', label: `기존 항목(${r.dupOf}) 변경으로`, edit: { n: r.n, itemId: r.dupOf } };
  return null;
}
/** 바꾼 뒤 토스트(목업 afterEdit) */
export function idDoneToast(id: IdActionId, r: DictBatchRow): string {
  const no = rowNo(r);
  if (id === 'as-new') return r.st === 'err' ? `${no}행: 새 항목으로도 신청할 수 없습니다 — ${r.why}` : `${no}행을 새 항목으로 바꿨습니다 — ${verdict(r)}`;
  if (r.st === 'same') return `${no}행: 사전과 같아 신청에서 제외합니다`;
  return r.st === 'err' ? `${no}행: 변경으로도 신청할 수 없습니다 — ${r.why}` : `${no}행을 기존 항목 변경으로 바꿨습니다 — ${verdict(r)}`;
}

/** 토스트 [실행 취소]를 막는 알림(D-102) */
export const UNDO_OVERLAP = '뒤에 같은 칸을 다시 바꿔 이 작업만 되돌릴 수 없습니다 — [되돌리기]로 최근 작업부터 되돌리세요';

/**
 * 토스트 [실행 취소] 판정(D-102) — 기록 ops의 i번째 작업이 바꾼 칸(행 · 칸) 중 하나라도 뒤 작업이 다시 바꿨으면 true.
 * true면 그 작업만 되돌릴 수 없다(역편집이 뒤 작업 값을 덮고, 뒤 작업을 되돌리면 취소한 값이 되살아난다).
 */
export function laterTouches(kind: DictBatchKind, ops: ReadonlyArray<{ inv: readonly DictBatchEdit[] }>, i: number): boolean {
  const op = ops[i];
  if (!op) return false;
  const mine = new Set(op.inv.flatMap((e) => editKeys(kind, e)));
  if (!mine.size) return false;
  return ops.slice(i + 1).some((o) => o.inv.some((e) => editKeys(kind, e).some((k) => mine.has(k))));
}

/** 1음절 분해 의심 후보(목업 — ‘검+사+…’처럼 한 글자 단어가 있는 분해) */
export const oneSyllable = (cand: string): boolean => (cand.split(' · ')[0] ?? '').split('+').some((w) => w.trim().length === 1);

/* ---------- 오류 가이드 · 확인 필요(목업 dl-err — CL-16) ---------- */

/** 오류 가이드에 오류와 함께 실리는 ‘확인 필요’ 행 — 경고 있는 신청 행 · 후보 미선택 · 보류 · 충돌 */
export const needsLook = (r: DictBatchRow): boolean =>
  r.st !== 'err' && ((!!r.warn && (r.st === 'new' || r.st === 'chg')) || (r.st === 'pick' && r.pick == null) || r.st === 'pre' || r.st === 'waitDiff' || r.st === 'conflict');

/* ---------- 찾아 바꾸기(목업 frMatches — 보이는 행만, 계산 칸 · 결재 중 · 충돌 · 빠짐 · 짝짓기 키는 바꾸지 않음) ---------- */

export const FR_SKIP: readonly DictRowState[] = ['waitSame', 'waitDiff', 'conflict', 'missing'];
export const frCols = (kind: DictBatchKind): readonly GridCol[] => GRID_COLS[kind].filter((c) => !(DICT_BATCH_CALC[kind] as readonly string[]).includes(c.f));
/** 짝짓기 키 — 사전에 있는 코드값(동일 · 변경 행) · 항목 ID가 있는 행의 이름 */
export const isKey = (kind: DictBatchKind, r: DictBatchRow, f: string): boolean =>
  (kind === 'code' && f === 'v' && r.itemId != null && (r.st === 'same' || r.st === 'chg')) || (f === 'name' && !!r.itemId && kind !== 'code');

export interface FrOpts {
  find: string;
  rep: string;
  /** '' = 바꿀 수 있는 칸 전체 */
  col: string;
  whole: boolean;
  cs: boolean;
}
export interface FrMatch {
  r: DictBatchRow;
  f: DictRowField;
  from: string;
  to: string;
  /** 건너뜀 사유(없으면 바꿀 칸) */
  why: string;
}
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const frRegExp = (find: string, cs: boolean): RegExp => new RegExp(escRe(find), cs ? 'g' : 'gi');

/** 바뀔 칸 — 칸 형식 · 짝짓기 키 · 바꾼 값끼리 겹침까지(재판정은 서버 미리보기) */
export function frMatches(kind: DictBatchKind, rows: readonly DictBatchRow[], o: FrOpts): FrMatch[] {
  if (!o.find) return [];
  const cols = o.col ? [o.col as DictRowField] : frCols(kind).map((c) => c.f);
  const re = frRegExp(o.find, o.cs);
  const out: FrMatch[] = [];
  for (const r of rows) {
    if (FR_SKIP.includes(r.st)) continue;
    for (const f of cols) {
      const s = val(r, f);
      if (!s || s === '—') continue;
      const hit = o.whole ? (o.cs ? s === o.find : s.toLowerCase() === o.find.toLowerCase()) : (re.lastIndex = 0, re.test(s));
      re.lastIndex = 0;
      if (!hit) continue;
      const to = o.whole ? o.rep : s.replace(re, o.rep);
      if (to === s) continue;
      out.push({ r, f, from: s, to, why: isKey(kind, r, f) ? '짝짓기 키라 바꾸지 않음' : preOk(kind, r, f, to) });
    }
  }
  // CX-03: 유일해야 하는 값(이름 · 단어 약어 · 같은 코드의 코드값)으로 둘 이상이 겹치면 건너뜀
  const key = (m: FrMatch) => (m.f === 'name' || (kind === 'word' && m.f === 'abbr') || (kind === 'code' && m.f === 'v') ? `${m.f}|${kind === 'code' ? val(m.r, 'grp') : ''}|${m.to}` : null);
  const cnt = new Map<string, number>();
  for (const m of out) {
    const k = key(m);
    if (k && !m.why) cnt.set(k, (cnt.get(k) ?? 0) + 1);
  }
  for (const m of out) {
    const k = key(m);
    if (k && !m.why && (cnt.get(k) ?? 0) > 1) m.why = '바꾼 값끼리 겹침';
  }
  return out;
}
/** 바뀔 칸을 행별 수정 본문으로(한 행의 여러 칸은 한 edit) */
export function frEdits(ms: readonly FrMatch[]): DictBatchEdit[] {
  const by = new Map<number, DictRowValues>();
  for (const m of ms) {
    const v = by.get(m.r.n) ?? {};
    v[m.f] = m.to;
    by.set(m.r.n, v);
  }
  return [...by].map(([n, values]) => ({ n, values }));
}
/** 서버 미리보기 결과로 건너뜀 판정(목업 E-01) — 정상 행이 오류가 되면 ‘바꾸면 오류’, 이미 오류인 행이 그 칸 때문에 여전히 오류면 ‘아직 오류’ */
export function frBlock(before: DictBatchRow, after: DictBatchRow, fields: readonly string[]): string {
  if (before.st !== 'err' && after.st === 'err') return `바꾸면 오류 · ${after.why}`;
  if (before.st === 'err' && after.st === 'err' && after.bad && fields.includes(after.bad)) return `아직 오류 · ${after.why}`;
  return '';
}
/** 찾아 바꾸기 창의 범위 문구(BH-101) */
export function frScope(kind: DictBatchKind, n: number, skipped: number, isFiltered: boolean): string {
  const calc = GRID_COLS[kind].filter((c) => c.calc).map((c) => c.label);
  const keyNote = kind === 'code' ? ' 사전에 있는 코드값(동일·변경 행)은 짝짓기 키라 바꾸지 않습니다.' : ' 항목 ID가 있는 행의 이름은 짝짓기 키라 바꾸지 않습니다.';
  return `지금 표에 보이는 ${n}행이 대상입니다${isFiltered ? '(필터 적용 중)' : ''}.${skipped ? ` 결재 중·충돌·파일에서 빠짐 ${skipped}행은 바꾸지 않습니다.` : ''}${calc.length ? ` ${josa(calc.join('·'), '은/는')} 계산 값이라 바꾸지 않습니다.` : ''}${keyNote}`;
}
export const frScopeLine = (colLabel: string, whole: boolean, cs: boolean): string =>
  `범위: ${colLabel ? `${colLabel} 칸` : '바꿀 수 있는 칸 전체'} · ${whole ? '칸 전체 일치' : '일부 일치'} · ${cs ? '대소문자 구분' : '대소문자 무시'}`;

/** 검수 기준 링크가 있는 규칙(BH-085) */
export const RULE_REF = ['P-CHARS', 'P-FORM', 'W-ABBRLEN', 'T-ABBRLEN', 'T-ABBR', 'W-ABBRFMT', 'T-SPACE'];
export function ruleHref(kind: DictBatchKind, r: Pick<DictBatchRow, 'rule' | 'bad'>): string | null {
  if (!r.rule || !RULE_REF.includes(r.rule)) return null;
  // 코드값 엑셀 칸 → 검수 기준 칸(domain POLICY_RULE_FIELDS.code — F-1264 G6F1-03): 코드 grp → name · 코드값 v → value · 코드값명 nm → valueName
  if (kind === 'code') return `/rules?k=code&f=${({ grp: 'name', v: 'value', nm: 'valueName' } as Record<string, string>)[r.bad ?? ''] ?? 'valueName'}`;
  const f =r.rule === 'T-ABBR' ? '' : r.bad === 'name' && /ABBR/.test(r.rule) ? 'abbr' : r.bad || 'name';
  return `/rules?k=${kind}&f=${f}${r.rule === 'T-ABBR' ? '&sec=naming' : ''}`;
}
