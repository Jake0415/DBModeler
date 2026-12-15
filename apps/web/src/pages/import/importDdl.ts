/**
 * DDL 가져오기(SC-36 · import.html) 화면 규칙 — 읽기 미리보기 · 상태 배지 · 요약 · 아래 고정 줄 · 가져올 위치 · 조회 전용 안내.
 * 읽기는 @neodb/rules parseDdl(서버 ddl-upload.service와 같은 함수 · 같은 방언 = 시스템 DBMS)로 화면에서 바로 — 조회 전용 계정도 읽기 · 미리보기는 된다(BH-import-003).
 * 가져오기 직전 판정(건너뜀 · 되살림 · 막음)은 서버 계획(modelImportsGetPlan) 그대로 — 화면은 그 결과를 표에 덧입힌다.
 */
import type { Area, DdlReverseCheck, ModelImportPlan, PlanTable } from '@neodb/api-client';
import type { DdlParseResult } from '@neodb/domain';
import { ddlLogical } from '@neodb/domain';
import { josaM } from '../system/areaRules';

/** 목업 import.html 58 · 103: 새 업무 영역 이름 기본값 · 붙여넣기 파일 이름 */
export const DEFAULT_AREA_NAME = '현행 요구사항 DB';
export const PASTE_NAME = '붙여넣은 DDL';
/** 목업 192: 2MB 넘는 파일은 읽지 않는다 */
export const MAX_FILE = 2 * 1024 * 1024;

export const T = {
  empty: '왼쪽에 DDL을 넣고 [읽기]를 누르세요',
  none: '결과 없음',
  noName: '새 업무 영역 이름을 입력하세요',
  locked: '그 업무 영역은 지금 편집할 수 없습니다',
  noRole: 'DDL 가져오기는 모델러 역할만 할 수 있습니다.',
  noCreate: '업무 영역을 만들 권한이 없습니다',
  noTable: '가져올 테이블이 없습니다',
  allSkip: '추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있거나 오류로 빠집니다',
  modeNew: '가져온 구조로 업무 영역(v1 작업 버전)을 만듭니다. 같은 시스템 다른 영역에 같은 테이블 물리명이 있으면 가져올 수 없습니다. 이름 · 타입은 표준 맞추기에서 확인한 뒤에만 바뀝니다.',
  modeCur:
    'DDL의 새 테이블만 추가합니다. 같은 시스템에 물리명 또는 논리명이 같은 테이블이 이미 있으면 건너뛰고(다른 점 표시), 이 영역에서 지운 테이블 · 확정본에만 있는 테이블은 원래 엔터티로 되살립니다. 기존 테이블 · 관계는 바꾸지 않습니다.',
  recheck: '가져오기 직전 검사 결과입니다 — 건너뜀 · 되살림 · 막음을 확인한 뒤 다시 누르세요',
  bad: 'SELECT * FROM RQMS.RQRM_D;',
  /** TP5104-01: 읽은 뒤 DDL을 고침 — 미리보기는 그 전 DDL의 것 */
  stale: 'DDL을 고쳤습니다 — [읽기]를 다시 눌러 미리보기를 확인한 뒤 가져오세요',
  /** TP5104-01: 서버 계획을 기다리는 동안 입력 · 대상이 바뀜 — 그 응답은 버리고 반영하지 않는다 */
  moved: '가져오는 동안 DDL이나 가져올 위치가 바뀌어 멈췼습니다 — 미리보기를 확인한 뒤 다시 누르세요',
  /** TP5104-02: 낡은 묶음 버리기 실패 */
  discardFail: '이전 검사 묶음을 버리지 못했습니다 — 서버에 남아 있습니다',
  /** TP5104-04 · BH-import-018: 쓰기 전 사용자 다시 확인 실패 */
  meFail: '지금 로그인한 사용자를 확인하지 못했습니다 — 가져오지 않았습니다. 잠시 뒤 다시 누르세요',
  /** TP5104-05 · 목업 import.html 347 WR-09: 미리보기 때 본 작업 버전 · 저장본이 바뀜 */
  pinMoved: '그사이 이 업무 영역의 작업 버전이나 저장본이 바뀌어(다른 탭 · 동료) 다시 검사했습니다 — 미리보기를 확인한 뒤 다시 누르세요',
} as const;

/** 목업 import.html 113 SYS_OFF — 지금 시스템이 사용 중지 · 삭제(보관)면 쓰지 않는다(BH-import-028 · W-6) */
export function sysOffText(sysName: string, st: 'off' | 'deleted'): string {
  return `이 시스템(${sysName})은 ${st === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨'} — 가져올 수 없습니다`;
}
/** 서버 409 CONFLICT_STATE detail.reason(system_off · system_deleted — ddl-upload.service systemOff) → 시스템 상태 */
export function sysStateOf(err: { code: string; detail?: unknown }): 'off' | 'deleted' | null {
  if (err.code !== 'CONFLICT_STATE' || !err.detail || typeof err.detail !== 'object') return null;
  const r = (err.detail as { reason?: unknown }).reason;
  return r === 'system_off' ? 'off' : r === 'system_deleted' ? 'deleted' : null;
}

/** 작업 버전 · 저장본 고정(WR-09) — 기존 영역에 쓰기 전 이것이 같아야 한다 */
export interface Pin {
  areaId: string;
  ver: number;
  rev: number;
}
export const pinOf = (a: Area | undefined): Pin | null => (a ? { areaId: a.id, ver: a.version.ver, rev: a.version.rev } : null);
export const samePin = (a: Pin | null, b: Pin | null): boolean => !!a && !!b && a.areaId === b.areaId && a.ver === b.ver && a.rev === b.rev;

/* ---------- RV-R03 리버스 결과 점검 ---------- */
type RevItem = DdlReverseCheck['items'][number];
/** 점검 한 줄 — ‘테이블[.컬럼] — 종류’ */
export function revItemText(i: RevItem): string {
  const at = i.column ? `${i.table}.${i.column}` : i.table;
  const what =
    i.kind === 'no_pk' ? 'PK 없음' : i.kind === 'no_type' ? '타입 없음' : i.kind === 'type_unmapped' ? `타입 매핑 없음${i.type ? `(${i.type})` : ''}` : `표준용어 미매핑(${i.std === 'comb' ? '조합 가능' : '미등록'})`;
  return `${at} — ${what}`;
}
export const revCountsText = (c: DdlReverseCheck['counts']): string => `PK 없음 ${c.no_pk} · 타입 없음 ${c.no_type} · 타입 매핑 없음 ${c.type_unmapped} · 표준용어 미매핑 ${c.std_unmapped}`;
/** 완료 화면에 펼쳐 둘 점검 줄 수(나머지는 ‘외 n건’) */
export const REV_SHOW = 30;

/** 목업 import.html 77 ~ 93 SAMPLE(요구사항관리 예시 — 테이블 3 · FK 1) */
export const SAMPLE = `CREATE TABLE RQMS.RQRM_D ( -- 요구사항내역
  DEMND_MATER_ID   VARCHAR2(10) NOT NULL, -- 요구사항ID
  RQRM_NM          VARCHAR2(100), -- 요구사항명
  REQ_CUST_NM      VARCHAR2(100), -- 요청고객명
  PRJ_ID           VARCHAR2(10), -- 프로젝트ID
  CONSTRAINT RQRM_D_PK PRIMARY KEY (DEMND_MATER_ID)
);
CREATE TABLE RQMS.PRJ_M ( -- 프로젝트기본
  PRJ_ID           VARCHAR2(10) NOT NULL, -- 프로젝트ID
  PRJ_NM           VARCHAR2(100), -- 프로젝트명
  WINCON_AMOUNT    NUMBER(18), -- 수주금액
  PRJ_ENDDD        CHAR(8), -- 프로젝트종료일
  CONSTRAINT PRJ_M_PK PRIMARY KEY (PRJ_ID)
);
CREATE TABLE RQMS.TMP_LOG ( -- 임시로그
  LOG_TEXT         CLOB -- 로그내용
);
ALTER TABLE RQMS.RQRM_D ADD CONSTRAINT RQRM_D_FK1 FOREIGN KEY (PRJ_ID) REFERENCES RQMS.PRJ_M (PRJ_ID);`;

/* ---------- 읽기 미리보기 ---------- */
export interface Row {
  phys: string;
  logical: string;
  cols: number;
  pk: boolean;
  fk: number;
  /** 시작 줄 */
  line: number;
}
export interface View {
  rows: Row[];
  /** 빨간 행 — 오류 줄 · 읽을 수 없는 줄 · 경고 줄(목업 86 errs.concat(warns)) */
  errs: string[];
  badge: { t: string; cls: string };
  sum: string;
  stats: { tables: number; columns: number; pk: number; fk: number };
}

/** 오류 · 경고 줄 문구 — ‘<n>줄: <문구>’(RV-R01 오류 줄 표시). 테이블 안에서 버린 줄은 목업 parse() ‘<테이블>: 읽을 수 없는 줄 — <원문>’ */
export function viewOf(r: DdlParseResult): View {
  const rows: Row[] = r.tables.map((t) => ({
    phys: t.name,
    logical: ddlLogical(t),
    cols: t.columns.length,
    pk: !!t.pk?.cols.length || t.columns.some((c) => c.pk),
    fk: t.fks.length,
    line: t.line,
  }));
  const lines: Array<{ line: number; t: string; err: boolean }> = [];
  for (const n of r.notes) lines.push({ line: n.line, t: `${n.line}줄: ${n.msg}`, err: n.lv === 'err' });
  for (const t of r.tables) for (const d of t.dropped) lines.push({ line: d.line, t: `${d.line}줄: ${t.name}: 읽을 수 없는 줄 — ${d.text}`, err: false });
  // 오류 먼저(목업: 오류 행이 먼저), 같은 갈래 안에서는 줄 순서
  lines.sort((a, b) => Number(b.err) - Number(a.err) || a.line - b.line);
  const errs = lines.map((x) => x.t);
  const hasErr = lines.length > 0;
  const stats = { tables: rows.length, columns: rows.reduce((n, x) => n + x.cols, 0), pk: rows.filter((x) => x.pk).length, fk: rows.reduce((n, x) => n + x.fk, 0) };
  // BH-import-011: 테이블 없이 오류만 ‘읽기 실패’, 테이블과 오류 ‘일부 경고’, 오류 없음 ‘읽음’
  const badge = !rows.length ? { t: '읽기 실패', cls: 'badge b-danger' } : hasErr ? { t: '일부 경고', cls: 'badge b-warning' } : { t: '읽음', cls: 'badge b-success' };
  const sum = rows.length ? `테이블 ${stats.tables} · 컬럼 ${stats.columns} · PK ${stats.pk} · FK ${stats.fk}` : '';
  return { rows, errs, badge, sum, stats };
}

/* ---------- 서버 계획 덧입히기 ---------- */
/** 표의 ‘점검’ 칸(목업 79 ~ 84) — 계획이 없으면 정상 / PK 없음, 있으면 계획의 행동(건너뜀 · 되살림 · 오류) */
export function checkOf(row: Row, t: PlanTable | undefined, blocked: boolean): { t: string; cls: string } {
  if (t) {
    if (t.action === 'skip') return { t: '건너뜀 — 이미 있음', cls: 'badge' };
    if (t.action === 'exclude') return { t: blocked ? '오류 — 등록 불가' : '오류 — 제외', cls: 'badge b-danger' };
    if (t.revive) return t.action === 'revive' ? { t: `되살림 — ${t.revive.source === 'deleted' ? '지운 테이블' : `v${t.revive.ver ?? ''} 확정본에 있음`}`, cls: 'badge b-info' } : { t: '새로 추가 — DROP/CREATE 주의', cls: 'badge b-warning' };
  }
  return row.pk ? { t: '정상', cls: 'badge b-success' } : { t: 'PK 없음', cls: 'badge b-warning' };
}

export interface PlanCounts {
  all: number;
  ok: number;
  rev: number;
  skip: number;
  out: number;
}
export function planCounts(p: ModelImportPlan): PlanCounts {
  const ts = p.plan.tables;
  return {
    all: ts.length,
    ok: ts.filter((t) => t.action === 'add' || t.action === 'revive').length,
    rev: ts.filter((t) => t.action === 'revive').length,
    skip: ts.filter((t) => t.action === 'skip').length,
    out: ts.filter((t) => t.action === 'exclude').length,
  };
}

/**
 * 아래 고정 줄(목업 89 ~ 95) — why = 가져오기를 막는 이유(빨간 글), text = 안내.
 * 계획이 있으면 계획의 수(추가 · 건너뜀 · 제외 · 되살림), 없으면 읽기 결과의 테이블 수.
 */
export function footOf(o: { view: View | null; plan: ModelImportPlan | null; sysOff: string; canImport: boolean; isNew: boolean; canCreate: boolean; areaWhy: string; stale?: boolean }): { why: string; text: string; n: number } {
  const { view, plan } = o;
  const noPk = view ? view.rows.filter((r) => !r.pk).length : 0;
  const pkLine = noPk ? `PK 없는 테이블 ${noPk}개는 경고와 함께 가져옵니다` : '';
  if (o.sysOff) return { why: o.sysOff, text: '', n: 0 };
  if (!view || !view.rows.length) return { why: '', text: '', n: 0 };
  // TP5104-01: 미리보기는 읽은 때의 DDL — 고쳤으면 다시 읽기 전에는 가져오지 않는다
  if (o.stale) return { why: o.canImport ? T.stale : '', text: '', n: 0 };
  if (!o.canImport) return { why: '', text: pkLine, n: view.rows.length };
  if (plan) {
    const c = planCounts(plan);
    if (plan.commitGate === 'blocked') return { why: `막는 오류가 있어 가져올 수 없습니다 — ${plan.plan.summary.blocking}건`, text: '', n: 0 };
    if (!c.ok) return { why: c.skip ? T.allSkip : T.noTable, text: '', n: 0 };
    const head = [c.skip ? `이미 있는 테이블 ${c.skip}개는 건너뛰고` : '', c.out ? `오류 테이블 ${c.out}개는 빼고` : ''].filter(Boolean).join(', ');
    const main = `${head}${head ? ' ' : ''}${c.ok}개를 추가합니다${c.rev ? `(그중 지운 테이블 ${c.rev}개는 원래 엔터티로 되살림)` : ''}`;
    // TP5104-03: 새 영역에 막힌 테이블(needChoice) — [가져오기]가 ‘빼고 가져오기’ 선택(skipBlocked)을 저장한 뒤 반영
    const choose = plan.commitGate === 'needChoice' ? '[가져오기]를 누르면 오류 테이블을 빼고 가져옵니다' : '';
    return { why: '', text: [main, choose, pkLine].filter(Boolean).join(' · '), n: c.ok };
  }
  if (o.isNew && !o.canCreate) return { why: T.noCreate, text: '', n: 0 };
  if (!o.isNew && o.areaWhy) return { why: `${T.locked}(${o.areaWhy})`, text: '', n: 0 };
  return { why: '', text: [`${view.rows.length}개를 추가합니다`, pkLine].filter(Boolean).join(' · '), n: view.rows.length };
}

/* ---------- 가져올 위치 ---------- */
/** 기존 영역 고르기 흐림 이유(목업 lockWhy 152) — '' = 고를 수 있음 */
export function areaReason(a: Area, canEdit: boolean): string {
  if (a.off) return '사용 중지 · 보관 중';
  if (a.version.state === 'review') return '결재 중';
  if (a.version.state === 'confirmed') return '확정본 — 새 작업 버전을 먼저 시작';
  if (!canEdit) return '편집 권한 없음';
  return '';
}
/** 영역 고르기 한 줄(목업 123): ‘이름 · v버전’, 편집할 수 없으면 ‘ (이유)’ */
export const areaOption = (a: Area, why: string): string => `${a.name} · v${a.version.ver}${why ? ` (${why})` : ''}`;

/* ---------- 권한 · 대상 시스템 ---------- */
/** 조회 전용 띠(목업 96) — 모델러인데 담당 시스템이 아니면 담당 시스템 추가 요청 */
export function readOnlyText(isModeler: boolean, sysName: string): string {
  return isModeler ? `내 담당 시스템에 ${josaM(sysName, '이/가')} 없어 가져오기를 할 수 없습니다.` : T.noRole;
}

/** 고른 파일 문제(목업 192 · 193) — '' = 읽을 수 있음 */
export function fileProblem(f: { size: number }): string {
  return f.size > MAX_FILE ? '2MB를 넘는 파일은 읽지 않습니다' : '';
}
export const isBinary = (t: string): boolean => t.includes('\u0000');
