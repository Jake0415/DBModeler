/**
 * 모델 검증 패널 그리기 판정(순수 — G6F02). 목업 model.html drawCheck 1259 ~ 1295줄 · app.js MODEL_CHECK_CODES 2020줄.
 * - 묶음 안에서 코드마다 제목(.mc-c ‘<등급> <코드 이름> <n>’)과 그 코드의 표(aria-label = 코드 이름) — 막음 먼저, 그다음 고정 순서, 코드마다 50행까지
 * - 행 동작: 표준 [고치기](+ 표준이 아닌 속성 [예외…]) · 정의 [입력] · 물리 정보 [맞추기](+ 미등록 [예외…]) · 관계 [관계 열기] — 조회 전용은 [입력] · [예외…] 없음(BH-model-453)
 * - 머리 #b-review ‘신청 전 풀 것 n · 경고 n’(목업 480줄) · 엑셀 표 · 예외 기록 뒤 남은 미준수 수
 */
import type { ModelCheckGroup, ModelCheckItem, ModelCheckLevel } from '@neodb/domain';
import type { ModelCheckItems } from './modelCheckPort';

/** 코드 이름(목업 MODEL_CHECK_CODES — 순서가 같은 등급 안의 고정 순서) */
export const CHECK_CODES: Readonly<Record<string, string>> = {
  attrGone: '표준 연결 끊김',
  entPhys: '테이블명 미정',
  entRule: '엔터티 이름 규칙',
  attrStd: '표준이 아닌 속성',
  attrRule: '속성 이름 규칙',
  xtype: '표준 외 타입',
  privDirect: '개인정보 직접 지정 확인',
  privEnc: '개인정보 암호화 없음',
  entDef: '엔터티 정의 없음',
  entDefShort: '엔터티 정의 부족',
  attrDef: '속성 설명 없음',
  attrDefShort: '속성 설명 부족',
  nameDup: '명칭 중복 · 같은 이름 다른 엔터티',
  syncPend: '물리에 반영 대기',
  dupEnt: '엔터티명 중복',
  dupTable: '테이블 물리명 중복',
  dupCol: '컬럼 물리명 중복',
  noPk: '식별자 없음',
  pkNn: 'PK 필수 꺼짐',
  fkMiss: '관계의 FK 누락',
  mn: 'M:N 미해소',
  fkType: 'FK 타입이 부모 키와 다름',
  xDiff: '엑셀 논리명 · 설명 불일치',
  fkCand: '관계 없는 FK 후보 컬럼',
  phys: '물리 정보 · 미매핑 · 타입 미정',
  noRel: '관계 없는 엔터티',
};
export const GROUP_NAME: Readonly<Record<ModelCheckGroup, string>> = { std: '표준', name: '이름 · 설명', struct: '구조', sync: '논리 · 물리 동기화' };
export const LEVEL_NAME: Readonly<Record<ModelCheckLevel, string>> = { block: '막음', warn: '경고' };
const ORD = Object.keys(CHECK_CODES);
const MC_DEF = ['entDef', 'entDefShort', 'attrDef', 'attrDefShort'];
const MC_STD = ['entPhys', 'entRule', 'attrStd', 'attrRule'];
/** 코드마다 보이는 행 수(목업 show = R1.slice(0, 50)) */
export const CODE_ROWS = 50;

export type Flt = 'all' | 'block' | 'warn';
export interface CodeBlock {
  code: string;
  name: string;
  lvl: ModelCheckLevel;
  total: number;
  rows: ModelCheckItem[];
}

/** 한 묶음의 코드 블록 — 등급 거르기 뒤, 막음이 있는 코드 먼저 · 그다음 고정 순서 */
export function codeBlocks(items: readonly ModelCheckItem[], g: ModelCheckGroup, flt: Flt): CodeBlock[] {
  const L = items.filter((x) => x.grp === g && (flt === 'all' || x.lvl === flt));
  const codes = [...new Set(L.map((x) => x.code))];
  const lvlOf = (c: string) => L.find((x) => x.code === c)!.lvl;
  const rank = (c: string) => (ORD.includes(c) ? ORD.indexOf(c) : ORD.length);
  codes.sort((p, q) => (lvlOf(p) === 'block' ? 0 : 1) - (lvlOf(q) === 'block' ? 0 : 1) || rank(p) - rank(q));
  return codes.map((c) => {
    const R = L.filter((x) => x.code === c);
    return { code: c, name: CHECK_CODES[c] ?? c, lvl: R[0]!.lvl, total: R.length, rows: R.slice(0, CODE_ROWS) };
  });
}

/** 표준 맞추기의 그 항목 주소(목업 stdUrl) */
export function stdHref(areaId: string, e?: string | null, a?: string | null): string {
  const q = new URLSearchParams({ area: areaId, f: 'todo' });
  if (e) q.set('e', e);
  if (e && a) q.set('a', a);
  return `/standardize?${q.toString()}`;
}

export interface RowAct {
  /** 표준 맞추기 링크와 그 이름 */
  fix: { label: '고치기' | '맞추기'; href: string } | null;
  ex: boolean;
  input: boolean;
  rel: string | null;
}

/** 행 동작(목업 drawCheck act) — ro = 편집할 수 없음, sOf = 속성의 문서 표준 상태 */
export function rowAct(x: ModelCheckItem, o: { areaId: string; ro: boolean; sOf: (e: string, a: string) => string | undefined }): RowAct {
  const none: RowAct = { fix: null, ex: false, input: false, rel: null };
  if (!x.e) return none;
  const href = stdHref(o.areaId, x.e, x.ai);
  if (MC_STD.includes(x.code)) return { ...none, fix: { label: '고치기', href }, ex: !!x.ai && x.code === 'attrStd' && !o.ro };
  if (MC_DEF.includes(x.code)) return { ...none, input: !o.ro };
  if (x.code === 'phys') return { ...none, fix: { label: '맞추기', href }, ex: !!x.ai && !o.ro && o.sOf(x.e, x.ai) === 'unreg' };
  if ((x.code === 'mn' || x.code === 'fkMiss') && x.rel) return { ...none, rel: x.rel };
  return none;
}

/** 정의 · 설명 항목인가([입력] 대상) */
export const isDefItem = (x: ModelCheckItem): boolean => MC_DEF.includes(x.code);

/** 머리 #b-review(목업 480줄 — 편집 중: 막음 + 물리 반영 대기 · 경고는 동기화 경고를 뺀 수) */
export function reviewHead(items: readonly ModelCheckItem[]): { todo: number; sync: number; warn: number } {
  const block = items.filter((x) => x.lvl === 'block').length;
  const sync = items.filter((x) => x.grp === 'sync' && x.lvl !== 'block').length;
  return { todo: block + sync, sync, warn: items.length - block - sync };
}

/** 예외 기록 뒤 남은 미준수(표준 묶음 항목에서 그 속성 것을 뺀 수 — 목업 lastComp.bad) */
export function remainingStd(items: readonly ModelCheckItem[], e: string, ai: string): number {
  return items.filter((x) => x.grp === 'std' && !(x.e === e && x.ai === ai)).length;
}

/** 속성의 문서 표준 상태 찾기 */
export function stdOfDoc(items: ModelCheckItems | null | undefined): (e: string, a: string) => string | undefined {
  return (e, a) => items?.entities.find((x) => x.id === e)?.attrs.find((y) => y.id === a)?.s;
}

/** 검증 결과 엑셀 이름(목업 expBase — ‘<시스템 이름>_<영역 이름>_모델검증_v<n>.xlsx’, 영역 이름의 ‘ · ’ · 공백은 _) */
export function checkFileName(systemName: string, areaName: string, ver: number): string {
  return `${systemName}_${areaName.replace(/\s*·\s*|\s+/g, '_')}_모델검증_v${ver}.xlsx`;
}

/** 엑셀 표(머리 + 항목 — 묶음 · 등급 · 코드 · 대상 · 내용) */
export function checkSheet(items: readonly ModelCheckItem[]): string[][] {
  return [
    ['묶음', '등급', '검사 항목', '대상', '내용'],
    ...items.map((x) => [GROUP_NAME[x.grp], LEVEL_NAME[x.lvl], CHECK_CODES[x.code] ?? x.code, `${x.en ?? ''}${x.a ? `.${x.a}` : ''}`, x.msg]),
  ];
}
