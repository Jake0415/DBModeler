/**
 * 엑셀 정의서 가져오기(SC-36a) 순수 규칙 — 목업 docs/ux/mockups/import-excel.html.
 * 검사 규칙은 서버가 판정한다(문제 문구 = 서버 msg 그대로). 화면은 서버 요약 · 계획 · 적용 가능 판정(commitGate)을 목업 문구로 옮길 뿐이다.
 */
import type { Area, ImportIssue, ImportStdEst, ImportIssueLevel, ImportTarget, Me, ModelImportPlan, PlanTable } from '@neodb/api-client';
import { canUser, permOf } from '@neodb/rules';
import { ROLE_NAME, type Role } from '@neodb/domain';
import { accessFor, meToActor, rulesCtxFor, type Access } from '../../session/access';

/** 올리기 상한 — 목업 779줄 · 계약 업로드 10MiB */
export const MAX_BYTES = 10 * 1024 * 1024;
/** 읽는 중 묶음 상태 다시 묻기 간격(약 1초 — UIR-04) */
export const POLL_MS = 1000;
export const STEPS = ['파일', '가져올 위치', '검사 · 미리보기', '완료'] as const;
export type Step = 1 | 2 | 3 | 4;
export type Gate = ModelImportPlan['commitGate'];

/** 목업 문구 */
export const T = {
  title: '모델 엑셀 가져오기(정의서)',
  noRole: '모델러가 담당 시스템에서만 가져올 수 있습니다',
  /** model.edit 역할이 없는 계정의 2단계 자리 안내(BH-import-excel-100 — 역할 이름은 PERMS model.edit의 허용 역할) */
  readOnly: `조회 전용 — ERD 엑셀 가져오기는 담당 시스템의 ${permOf('model.edit').roles.map((r) => ROLE_NAME[r as Role] ?? r).join(' · ')}만 할 수 있습니다. 양식은 내려받을 수 있습니다.`,
  noCreate: '업무 영역을 만들 권한이 없습니다',
  /** [검사 결과 표시된 엑셀 내려받기] 토스트(목업 808) · 원본을 읽지 못했을 때(목업 801 — 엑셀 도구를 못 불러온 경우와 같은 안내) */
  errxDone: '각 시트 끝에 ‘검사 결과’ 열을 붙인 파일을 내려받았습니다 — 고친 뒤 [다른 파일 올리기](검사 결과 열 · 요약 시트는 무시합니다)',
  errxNoRaw: '원본 파일을 읽지 못해 결과 파일을 만들 수 없습니다 — 문제 탭의 위치를 보고 고치세요',
  /** 결과 파일이 10MB(올리기 상한 — 목업 781)를 넘음 · 만들다 실패(TP5010-03 — 목업 801 안내와 같은 꼴) */
  errxBig: '결과 파일이 10MB를 넘어 내려받지 않았습니다 — 다시 올릴 수 없는 크기입니다. 문제 탭의 위치를 보고 고치세요',
  errxFail: '결과 파일을 만들지 못했습니다 — 문제 탭의 위치를 보고 고치세요',
  /** 결과 파일의 압축 해제 크기가 서버 상한 100MB(설계 §13.7 · F-1553)를 넘음 — 다시 올리면 거부되므로 내려받지 않는다(TP5010-03) */
  errxUnzip: '결과 파일의 압축을 푼 크기가 100MB를 넘어 내려받지 않았습니다 — 다시 올릴 수 없는 크기입니다. 문제 탭의 위치를 보고 고치세요',
  nameRequired: '이름을 입력하세요',
  nameDup: '이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)',
  areaLocked: '이 업무 영역은 지금 올릴 수 없습니다',
  noEditable: '편집할 수 있는 업무 영역이 없습니다',
  nameOrPerm: '이름이 겹치거나 만들 권한이 없습니다',
  blockedToast: '그사이 같은 시스템의 다른 영역이 바뀌어 다시 검사했습니다 — 막는 오류를 확인하세요. 가져오지 않았습니다',
  planChangedToast: '그사이 모델이 바뀌어 추가 · 제외 · 되살릴 대상이나 부모 연결이 달라졌습니다 — 바뀐 추가 계획을 확인한 뒤 다시 누르세요',
  recheckToast: '같은 파일을 지금 모델 기준으로 다시 검사했습니다',
  undoLocked: '권한 · 결재 상태가 바뀌어 되돌릴 수 없습니다(편집 권한 회수 · 확정 신청 · 잠금) — 모델에서 직접 고치세요.',
  undoEdited: '가져온 뒤 다른 편집이 있어 되돌릴 수 없습니다 — 모델에서 직접 고치세요.',
  undoDone: '가져오기를 취소했습니다 — 가져오기 전 상태로 돌렸습니다',
  discardFail: '앞 파일의 가져오기 묶음을 버리지 못했습니다 — 새로고침한 뒤 다시 고르세요',
  staleText: '바뀐 대상 · 선택의 최신 검사 결과를 받지 못했습니다 — 받을 때까지 가져올 수 없습니다',
  addOnly:
    '엑셀의 새 테이블만 추가합니다. 같은 시스템에 논리명 또는 물리명이 같은 테이블이 이미 있으면 그 테이블은 건너뛰고(파일과 다른 점은 미리보기에서 펼쳐 봅니다), 기존 테이블 · 관계는 바꾸지 않습니다. 이 영역에서 지운 테이블 · 확정본에만 있는 테이블은 원래 엔터티로 되살려 파일 값으로 채웁니다.',
} as const;

/** 결과 파일을 못 만든 이유 → 빨간 토스트 문구(TP5010-03 — 압축 후 10MB · 압축 해제 100MB · 그 밖 실패) */
export const errxText = (why: 'big' | 'unzip' | 'fail'): string => (why === 'big' ? T.errxBig : why === 'unzip' ? T.errxUnzip : T.errxFail);

/**
 * 주소의 요청 시스템(?system=)이 열린 시스템(영역의 시스템)과 다를 때 막는 이유(목업 import-excel.html 139 ~ 143 REQ_SYS · BH-099).
 * req = 요청 시스템(읽었으면), cur = 지금 시스템
 */
export function reqSysText(reqCode: string, req: { name: string } | undefined, cur: { name: string; code: string } | undefined): string {
  const what = req ? '지금 열 수 없음(담당 · 조회 범위 밖)' : '없는 시스템(영구 삭제 등)';
  return `요청한 시스템(${req?.name || reqCode})은 ${what} — 가져올 수 없습니다. 지금 시스템은 ${cur?.name || cur?.code || ''}입니다`;
}

/** 공통 403 화면(쓰기 FORBIDDEN_SCOPE — 범위 밖)의 필요 권한 · 화면 이름(다른 화면 need · what과 같은 꼴) */
export const IMPORT_NEED = '모델러 · 업무 담당자(담당 시스템)';
export const IMPORT_WHAT = '모델 엑셀 가져오기';

/* ---------- ① 파일 ---------- */
const typeText = (name: string) => `‘${name}’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요`;
const sizeText = (name: string) => `‘${name}’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요`;

/** 고른 파일 검사(목업 777 ~ 779줄) — 문제 없으면 '' */
export function fileProblem(f: { name: string; size: number }): string {
  if (!/\.xlsx$/i.test(f.name)) return typeText(f.name);
  if (f.size > MAX_BYTES) return sizeText(f.name);
  return '';
}

/** 서버 업로드 거절(400 VALIDATION_FILE_TYPE · 413 VALIDATION_FILE_TOO_LARGE)도 같은 배너 문구 — 그 밖 코드는 '' */
export function uploadFailText(name: string, code: string): string {
  if (code === 'VALIDATION_FILE_TYPE') return typeText(name);
  if (code === 'VALIDATION_FILE_TOO_LARGE') return sizeText(name);
  return '';
}

const FILE_CODES = new Set(['FILE_UNREADABLE', 'FILE_UNZIP_TOO_LARGE', 'FILE_TOO_MANY_CELLS', 'FILE_READ_TIMEOUT']);
/** 읽기 실패(failed) 배너 — 파일 자체를 못 읽음 = 목업 해석 실패 문구(784줄), 그 밖 = 서버 문제 문구 그대로 */
export function failedText(name: string, errorCode: string | null, msg: string | null): string {
  if (errorCode && !FILE_CODES.has(errorCode) && msg) return `‘${name}’ — ${msg}`;
  return `‘${name}’은(는) 엑셀 파일로 읽을 수 없습니다 — .xlsx로 다시 저장해 올리세요`;
}

/** 새 업무 영역 이름 자동값(목업 772줄) — ?name= 우선 */
export function defaultAreaName(file: string, q: string | null): string {
  if (q) return q;
  return (
    file
      .replace(/\.xlsx$/i, '')
      .replace(/[_-]?(양식|검사결과).*$/, '')
      .slice(0, 40) || '엑셀 가져오기'
  );
}

/** 아래 고정 줄 버튼(목업 405 · 406줄) */
export function navOf(step: Step): { back: boolean; next: boolean; cancel: boolean; nextText: string } {
  return { back: step === 2 || step === 3, next: step === 2 || step === 3, cancel: step !== 4, nextText: step === 2 ? '다음: 검사 · 미리보기' : '가져오기' };
}

/* ---------- ② 가져올 위치 ---------- */
/** 기존 영역 고르기의 흐림 이유(목업 lockWhy 152줄) — '' = 고를 수 있음 */
export function areaReason(a: Area, canEdit: boolean): string {
  if (a.version.state === 'review') return '결재 중';
  if (a.version.state === 'confirmed') return '확정본 — 새 작업 버전을 먼저 시작';
  if (!canEdit) return '편집 권한 없음';
  return '';
}

/* ---------- 권한 ---------- */
/** model.edit(담당 시스템) — 역할 없음 숨김 · 지금만 못 함 흐리게 + 목업 412줄 이유 */
export function editAccess(me: Me, system: string, today: string): Access {
  const now = meToActor(me);
  if (canUser(rulesCtxFor(now, today), now, 'model.edit', { system })) return { state: 'show' };
  const base = accessFor(me, 'model.edit', today);
  if (base.state !== 'show') return base;
  return { state: 'dim', reason: T.noRole };
}

/** 새 업무 영역 = 추가로 area.create — 없으면 ‘새 업무 영역’ 흐리게 + 목업 414줄 이유(F-014 — 마지막 단계 전에 알림) */
export function createAccess(me: Me, system: string, today: string): Access {
  const now = meToActor(me);
  if (canUser(rulesCtxFor(now, today), now, 'area.create', { system })) return { state: 'show' };
  return { state: 'dim', reason: T.noCreate };
}

/* ---------- ③ 검사 · 미리보기 ---------- */
export interface Counts {
  /** 전체 막는 오류(파일 · 시스템 테이블명) */
  e: number;
  /** 테이블을 막는 오류 행 */
  x: number;
  /** 빠지는(막힌) 테이블 */
  out: number;
  dup: number;
  ok: number;
  rev: number;
  skip: number;
  w: number;
  cols: number;
  rels: number;
  tables: number;
  /** 같은 시스템 다른 영역과 물리명이 같아 막힌 테이블 수 */
  sysN: number;
}

/**
 * 컬럼 카드(목업 import-excel.html 449 cols) — 이미 있지 않은 테이블 전부(추가 · 되살림 · 제외)의 초안 컬럼 수. 건너뜀(이미 있음)만 뺀다.
 * 같은 테이블의 같은 물리명 컬럼은 하나(목업 335). 서버 summary.columns(가져올 테이블만)와 다르다 — 목업이 사양(F-1571).
 */
export function colsOf(p: ModelImportPlan): number {
  const drafts = new Map(p.draft.tables.map((t) => [t.phys.toLowerCase(), t]));
  return p.plan.tables
    .filter((t) => t.action !== 'skip')
    .reduce((n, t) => n + new Set((drafts.get(t.phys.toLowerCase())?.columns ?? []).map((c) => c.phys.toLowerCase())).size, 0);
}

/** 완료 목록(목업 660 res.link · res.refs) — 대상 영역 기존 부모와 이은 관계 수 · 가져오는 다른 영역 부모(참조 엔터티) 수(같은 부모는 하나) */
export function relCounts(p: ModelImportPlan): { link: number; refs: number } {
  const rs = p.plan.relations.filter((r) => r.status === 'new' && r.take);
  return {
    link: rs.filter((r) => r.parentKind === 'target').length,
    refs: new Set(rs.filter((r) => r.parentKind === 'other' && r.parentEntityId !== null).map((r) => `${r.parentAreaId ?? ''}:${r.parentPhys.toLowerCase()}`)).size,
  };
}

export function countsOf(p: ModelImportPlan, issues: readonly ImportIssue[]): Counts {
  const s = p.plan.summary;
  return {
    e: s.blocking,
    x: s.errors,
    out: s.excluded,
    dup: s.dup,
    ok: s.ok,
    rev: s.revived,
    skip: s.skipped,
    w: s.warns,
    cols: colsOf(p),
    rels: s.relations,
    tables: p.plan.tables.length,
    sysN: new Set(issues.filter((i) => i.code === 'SYSTEM_TABLE_TAKEN').map((i) => i.tablePhys ?? `${i.sheet}:${i.row}`)).size,
  };
}

/** 지금은 아무것도 못 가져옴 — 전체 막음 또는 새 영역에서 막힌 테이블을 아직 빼지 않음 */
export const isStop = (gate: Gate): boolean => gate === 'blocked' || gate === 'needChoice';

/** 상태 배지(목업 444줄) */
export function stateBadges(gate: Gate, c: Counts): Array<{ t: string; cls: string }> {
  if (gate === 'blocked') return [{ t: '막는 오류 있음 — 가져올 수 없음', cls: 'b-danger' }];
  if (gate === 'needChoice') return [{ t: `막힌 테이블 ${c.out || c.x} — 빼고 가져오기를 고르거나 고쳐 올리기`, cls: 'b-danger' }];
  if (c.out) return [{ t: `제외 ${c.out} — 빼고 추가`, cls: 'b-warning' }, ...(c.skip ? [{ t: `건너뜀 ${c.skip}`, cls: '' }] : [])];
  if (c.skip) return [{ t: `건너뜀 ${c.skip} — 이미 있음`, cls: '' }];
  if (c.w) return [{ t: '경고만 있음', cls: 'b-warning' }];
  return [{ t: '문제 없음', cls: 'b-success' }];
}

export interface Card {
  k: string;
  v: number;
  cls?: 'bad' | 'warn';
  sub?: string;
}

/** 요약 카드(목업 448 ~ 451줄 · F-012 막히면 등록 0 · 26 §8-3) */
export function summaryCards(gate: Gate, c: Counts): Card[] {
  const blocked = isStop(gate);
  const noShow = blocked ? c.tables - c.skip : c.out;
  const noSub = blocked ? `오류 ${c.out} · 함께 막힘 ${c.ok}` : c.out ? `오류 ${c.out - c.dup} · 중복 ${c.dup}` : '';
  const out: Card[] = [{ k: '등록 가능', v: blocked ? 0 : c.ok, ...(blocked ? { sub: '전체 막힘' } : c.rev ? { sub: `되살림 ${c.rev}` } : {}) }];
  if (c.skip) out.push({ k: '건너뜀', v: c.skip, sub: '이미 있음' });
  out.push({ k: '제외', v: noShow, ...(noShow ? { cls: 'bad' as const } : {}), ...(noSub ? { sub: noSub } : {}) });
  out.push({ k: '컬럼', v: c.cols }, { k: '만들 관계', v: c.rels });
  const errN = c.e + (blocked ? c.x : 0);
  out.push({ k: '막는 오류', v: errN, ...(c.e || blocked ? { cls: 'bad' as const } : {}) });
  out.push({ k: '경고', v: c.w, ...(c.w ? { cls: 'warn' as const } : {}) });
  return out;
}

/** 요약 아래 한 줄(목업 451줄 xi-line) */
export function summaryLine(gate: Gate, c: Counts): string {
  const blocked = isStop(gate);
  const okShow = blocked ? 0 : c.ok;
  const noShow = blocked ? c.tables - c.skip : c.out;
  const noSub = blocked ? `오류 ${c.out} · 함께 막힘 ${c.ok}` : c.out ? `오류 ${c.out - c.dup} · 중복 ${c.dup}` : '';
  const head = `등록 가능 ${okShow}${blocked && !c.e ? '(막힌 테이블을 빼거나 고칠 때까지 전체 막힘)' : blocked ? '(파일 형식 · 시스템 테이블명 중복 — 전체 막힘)' : c.rev ? `(그중 원래 엔터티로 되살림 ${c.rev})` : ''}`;
  return [head, c.skip ? `건너뜀 ${c.skip}(이미 있음)` : '', `제외 ${noShow}${noSub ? `(${noSub})` : ''}`, c.w ? `경고 ${c.w} — 가져온 뒤 모델 검증에서 다시 봅니다` : ''].filter(Boolean).join(' · ');
}

/**
 * 아래 줄 · [가져오기] 흐림(목업 foot 409 ~ 416줄) — why가 있으면 흐리게 + 빨간 이유, 없으면 text(무엇을 추가하나).
 * 판정 = 서버 commitGate + 권한(canUser). 파일 형식 오류 사유 끝은 ③ 머리 [검사 결과 표시된 엑셀 내려받기] 안내(목업 411 · T-P5-010).
 */
export function footOf(o: { target: ImportTarget; gate: Gate; c: Counts; canEdit: boolean; canCreate: boolean; sysOff: string }): { why: string; text: string } {
  const { c, gate } = o;
  const isNew = o.target === 'new_area';
  const why = o.sysOff
    ? o.sysOff
    : !o.canEdit
      ? T.noRole
      : gate === 'blocked'
        ? c.sysN
          ? `같은 시스템 다른 업무 영역에 있는 테이블 물리명 ${c.sysN}개 — 물리명은 시스템 안에서 유일해야 해서 이 파일은 가져올 수 없습니다. 엑셀에서 물리명을 바꾼 뒤 다시 올리세요`
          : `막는 오류 ${c.e}건(파일 형식)을 엑셀에서 고친 뒤 다시 올리세요 — [검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다`
        : gate === 'needChoice'
          ? `막는 오류가 있는 테이블 ${c.out}개${c.x && !c.out ? `(오류 ${c.x}건)` : ''} — 엑셀에서 고쳐 다시 올리거나, 위의 [막힌 테이블만 빼고 가져오기]를 고르세요`
          : gate === 'empty'
            ? isNew
              ? '가져올 테이블이 없습니다'
              : c.out
                ? '추가할 테이블이 없습니다 — 모두 이미 있거나 오류 · 중복으로 빠집니다'
                : '추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있습니다'
            : isNew && !o.canCreate
              ? T.noCreate
              : '';
  if (why) return { why, text: '' };
  const lead = [c.skip ? `이미 있는 테이블 ${c.skip}개는 건너뛰고` : '', c.out ? `막힌 테이블 ${c.out}개는 빼고` : ''].filter(Boolean).join(', ');
  const main = `${lead}${lead ? ' ' : ''}${c.ok}개를 추가합니다${c.rev ? `(그중 지운 테이블 ${c.rev}개는 원래 엔터티로 되살림)` : ''}`;
  return { why: '', text: [main, c.w ? `경고 ${c.w}건은 표시만 하고 가져옵니다` : ''].filter(Boolean).join(' · ') };
}

const ORD: Record<ImportIssueLevel, number> = { err: 0, excluded: 1, skip: 2, warn: 3 };
/** 문제 탭 정렬(목업 455줄) — 오류 → 오류 · 제외 → 건너뜀 → 경고, 같은 구분은 행 순 */
export const sortIssues = (list: readonly ImportIssue[]): ImportIssue[] => list.slice().sort((a, b) => ORD[a.lv] - ORD[b.lv] || a.row - b.row || a.n - b.n);

/** 문제 구분 배지(목업 456줄) — 막힘이 아니면 오류 행은 그 테이블만 빠지는 ‘오류 · 제외’ */
export function issueBadge(lv: ImportIssueLevel, stop: boolean): { t: string; cls: string } {
  if (lv === 'err' && stop) return { t: '오류', cls: 'b-danger' };
  if (lv === 'err' || lv === 'excluded') return { t: '오류 · 제외', cls: 'b-danger' };
  if (lv === 'skip') return { t: '건너뜀', cls: '' };
  return { t: '경고', cls: 'b-warning' };
}

/** 중복으로 세는 문제 코드(목업 339 · 341 · 353줄 t.dups — 이름 중복 · 대소문자만 다름 · 같은 시스템 다른 영역 물리명). rules model-def-plan BLOCK_CODES_DUP와 같은 범위 */
const DUP_CODE = /^(DUP_|CASE_ONLY_DIFF$|SYSTEM_TABLE_TAKEN$)/;

/** 테이블을 막은 중복 문제의 문구(목업 471줄 근거 줄 — 테이블 계획 issues 번호 순) */
export function tableDups(t: PlanTable, issues: readonly ImportIssue[]): string[] {
  const byN = new Map(issues.map((i) => [i.n, i]));
  const out: string[] = [];
  for (const n of t.issues.slice().sort((a, b) => a - b)) {
    const i = byN.get(n);
    if (!i || !DUP_CODE.test(i.code)) continue;
    const s = dupShortOf(i);
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** ‘이름’조사(rules quoteJosa) → 이름. 따옴표가 없으면 그대로 */
const unquote = (v: unknown): string => {
  const s = typeof v === 'string' ? v : '';
  const m = /^‘(.*)’[^’]*$/.exec(s);
  return m?.[1] ?? s;
};
/** 테이블 탭의 짧은 근거(목업 341 · 353줄 t.dups) — 대소문자 충돌 · 시스템 안 물리명 충돌은 짧게, 그 밖(이름 중복)은 문제 문구 그대로. 값이 모자라면 문제 문구 */
function dupShortOf(i: ImportIssue): string {
  const p = i.params ?? {};
  if (i.code === 'CASE_ONLY_DIFF') {
    const a = unquote(p.a), b = unquote(p.b);
    if (a && b) return `대소문자만 다른 테이블명 ${a} / ${b}`;
  }
  if (i.code === 'SYSTEM_TABLE_TAKEN' && typeof p.table === 'string' && p.table) return `테이블명 ${p.table} — 같은 시스템 다른 업무 영역에 있음`;
  return i.msg;
}

const HIDDEN_TXT = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
/** where 한 항목 끝의 ‘(근거)’ — 근거는 rules model-def-plan why()의 고정 문구(물리명 · 논리명 일치) */
const WHY_TAIL = /\(((?:물리명|논리명) 일치[^()]*)\)(?=, |$)/g;
/** rules ModelDefSkipMatch(EXISTING_SKIPPED params.matches) 모양 — 한 항목이라도 어긋나거나 비면 null(옛 응답처럼 where로) */
interface SkipMatch { area: string; entity: string; table: string; why: string; hidden: boolean }
const isSkipMatch = (v: unknown): v is SkipMatch => {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  return typeof m.hidden === 'boolean' && ['area', 'entity', 'table', 'why'].every((k) => typeof m[k] === 'string');
};
function skipMatchesOf(v: unknown): SkipMatch[] | null {
  return Array.isArray(v) && v.length > 0 && v.every(isSkipMatch) ? v : null;
}
/**
 * 건너뜀 테이블의 근거 줄(목업 470줄 — ‘<영역> › <엔터티> <물리명> — <근거>’, 열람 범위 밖은 HIDDEN_TXT).
 * 계약 PlanMatch에는 엔터티 이름이 없어 같은 테이블의 계획 문제 EXISTING_SKIPPED params.matches(구조화 값 — F-1407)를 한 항목씩 줄로 바꾼다.
 * matches가 없는 옛 응답은 params.where(‘<영역> › <엔터티> <물리명>(<근거>), …’)를 잘라 읽는다. 없으면 []
 */
export function skipBasisOf(t: PlanTable, issues: readonly ImportIssue[]): string[] {
  const ns = new Set(t.issues);
  const i = issues.find((x) => ns.has(x.n) && x.code === 'EXISTING_SKIPPED');
  const ms = skipMatchesOf(i?.params?.matches);
  if (ms) return [...new Set(ms.map((m) => (m.hidden ? HIDDEN_TXT : `${m.area} › ${m.entity}${m.table ? ` ${m.table}` : ''}${m.why ? ` — ${m.why}` : ''}`)))];
  const where = typeof i?.params?.where === 'string' ? i.params.where : '';
  if (!where) return [];
  const cut = '\u0000';
  return where
    .split(HIDDEN_TXT)
    .join(`${HIDDEN_TXT}${cut}`)
    .replace(WHY_TAIL, (_m, w: string) => ` — ${w}${cut}`)
    .split(cut)
    .map((s) => s.replace(/^, /, '').trim())
    .filter(Boolean);
}

/** 테이블 탭 점검 배지(목업 466 ~ 474줄) — 중복으로 빠지면 ‘중복 — 등록 불가|제외’(근거는 tableDups), 그 밖의 막는 오류는 ‘오류 — …’ */
/** 점검 배지. link = 대상 영역 기존 부모를 잇는 추가 테이블 — ‘정상’ · ‘PK 없음’ 없이 ‘기존 부모 참조(연결)’ 하나만(목업 471 ~ 473) → null */
export function tableCheck(t: PlanTable, stop: boolean, hasPk: boolean, dups: readonly string[] = [], link = false): { t: string; cls: string } | null {
  if (t.action === 'skip') return { t: '건너뜀 — 이미 있음', cls: '' };
  if (t.action === 'exclude') return { t: `${dups.length ? '중복' : '오류'} — ${stop ? '등록 불가' : '제외'}`, cls: 'b-danger' };
  if (t.revive) {
    if (t.action === 'revive') return { t: `되살림 — ${t.revive.source === 'deleted' ? '지운 테이블' : `v${t.revive.ver ?? ''} 확정본에 있음`}`, cls: 'b-info' };
    return { t: '새로 추가 — DROP/CREATE 주의', cls: 'b-warning' };
  }
  if (link) return null;
  return hasPk ? { t: '정상', cls: 'b-success' } : { t: 'PK 없음', cls: 'b-warning' };
}

/** 이력 시각 — 2026-12-08 10:02 꼴(이 브라우저 시간대) */
export function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 관계 없는 FK 후보 컬럼 수(BH-import-excel-073 — 목업 import-excel build cand 602줄): 가져온 테이블(추가 · 되살림)의 참조 열(초안 fkCand) 중
 * 만들 관계(계획 relations — status new · take)가 덮지 않은 것. 물리명은 대소문자를 가리지 않는다(계획 lowName과 같음).
 */
export function fkCandLeft(p: ModelImportPlan): number {
  const low = (s: string) => s.toLowerCase();
  const taken = new Set(p.plan.tables.filter((t) => t.action === 'add' || t.action === 'revive').map((t) => low(t.phys)));
  const covered = new Set(p.plan.relations.filter((r) => r.status === 'new' && r.take).flatMap((r) => r.columns.map((c) => `${low(r.child)}|${low(c.col)}`)));
  let n = 0;
  for (const t of p.draft.tables) {
    if (!taken.has(low(t.phys))) continue;
    for (const c of t.columns) if (c.fkCand && (c.fkCand.table || c.fkCand.column) && !covered.has(`${low(t.phys)}|${low(c.phys)}`)) n++;
  }
  return n;
}

/**
 * 가져오기 취소의 ‘가져온 뒤 고친 항목’ 행(목업 import-excel.html 733 ~ 735 iu-tbl). 목업은 엔터티 id별 행이지만 계약(ModelImportUndoResult.edited)의
 * 항목에 속한 엔터티 id(entityId — G6F23 · F-742)가 오면 엔터티 하나 = 행 하나. 이름은 이름 문자열을 잘라 추측하지 않는다(TPG6F25-R1-02 — 접두로 추측하면 ‘고객’의
 * 속성 ‘이력.주소’를 ‘고객.이력’으로 보인다 · D-088): 서버가 준 엔터티 이름(entityName) > 같은 id의 엔터티 행 이름 > 서버가 준 항목 이름 그대로(자르지 않음 — TPG6F25-02).
 * 없으면(옛 응답) 이름(‘엔터티.속성’)으로 묶으면 이름이 같은 다른 엔터티까지 함께 지우므로(TPG6F06-01) 서버 항목 하나(itemId) = 행 하나.
 * 순서는 서버가 준 차례(묶음은 처음 나온 자리)
 */
export function editedGroups<T extends { itemId: string; name: string; entityId?: string; entityName?: string }>(edited: readonly T[]): Array<{ key: string; entity: string; items: T[] }> {
  const seen = new Set<string>();
  const out: Array<{ key: string; entity: string; items: T[] }> = [];
  const byKey = new Map<string, { key: string; entity: string; rank: number; items: T[] }>();
  for (const x of edited) {
    if (seen.has(x.itemId)) continue;
    seen.add(x.itemId);
    const key = x.entityId ?? x.itemId;
    const self = !x.entityId || x.entityId === x.itemId;
    // 이름 순위: entityName 3 > 엔터티 행 자기 이름 2 > 항목 이름 그대로 1 — 묶음은 가장 높은 것(같으면 먼저 나온 것)
    const [name, rank] = x.entityName ? [x.entityName, 3] : self ? [x.name, 2] : [x.name, 1];
    const g = byKey.get(key);
    if (g) {
      g.items.push(x);
      if (rank > g.rank) Object.assign(g, { entity: name, rank });
      continue;
    }
    const n = { key, entity: name, rank, items: [x] };
    byKey.set(key, n);
    out.push(n);
  }
  return out.map(({ key, entity, items }) => ({ key, entity, items }));
}

/* ---------- ③ 사전 기준 표준 예상 띠(BH-import-excel-090 — 목업 import-excel.html 486 ~ 493 drawStd) ---------- */
/** 표준률이 이 값 미만이면 경고 + [사전 엑셀 일괄](목업 LOW_STD) */
export const LOW_STD = 50;
export type StdEstView =
  | { kind: 'stop' }
  | { kind: 'est'; rate: number; low: boolean; cols: number; term: number; comb: number; unreg: number; words: string; more: boolean; pend: number };
/** 계획 summary.stdEst → 띠. 막는 오류로 멈춘 계획 = ‘막힘’, 값이 없거나(옛 계획) 가져올 컬럼이 0이면 띠 없음(null) */
export function stdEstView(est: ImportStdEst | undefined, stop: boolean): StdEstView | null {
  if (stop) return { kind: 'stop' };
  if (!est || est.cols <= 0) return null;
  const rate = Math.round((est.term * 100) / est.cols);
  return { kind: 'est', rate, low: rate < LOW_STD, cols: est.cols, term: est.term, comb: est.comb, unreg: est.unreg, words: est.unregWords.join(', '), more: est.unreg > est.unregWords.length, pend: est.pend };
}
