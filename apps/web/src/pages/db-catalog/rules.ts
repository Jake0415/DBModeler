/**
 * DB 카탈로그(SC-50) 화면 규칙 — 목업 docs/ux/mockups/db-catalog.html · assets/dbcat.js의 문구 · 판정을 순수 함수로.
 * 권한 · 쓰기 판정은 rules canUser · domain dbcatWriteGate가 하고, 여기는 그 결과를 화면 글로 바꾼다.
 */
import { dbcatExCheck, dbcatWriteGate, type DbcatSysState } from '@neodb/domain';
import type { DbcatDiff, DbcatEnv, DbcatExRules, DbcatGate, DbcatMethod, DbcatSnapshot, DbcatSource, DbcatTableFilter, DbcatTableType, DbcatCons } from './port';

/* ---------- 문구(목업 그대로) ---------- */
export const LIVE_NO = '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요';
/** 수집 권한 없음 이유(목업 NO_COLLECT — BH-db-catalog-010) */
export const NO_COLLECT = 'Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다';
export const SRC_STOPPED = '이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요';
/** F-038: Admin이 아니면 원천을 다시 쓰게 하는 사람은 Admin */
export const SRC_STOPPED_ASK = '이 원천은 수집 중지 상태입니다 — 다시 사용하려면 Admin에게 요청하세요';
export const SYS_OFF = '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다';
export const SYS_DELETED = '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다';
export const SYS_MISSING = '시스템을 찾지 못했습니다 — 삭제되었을 수 있습니다. 화면을 새로 고치세요';
export const BLOCKED_FIRST = '막는 문제를 먼저 해결하세요';
export const ALL_ENVS = '이 시스템에는 운영 · 검증 · 개발 원천이 모두 있습니다';
export const NO_VIEW_HEAD = 'DB 카탈로그를 볼 권한이 없습니다';
export const NO_VIEW_WHY = '역할이 있는 계정(모델러 · DA · 기관 담당자 · Admin · 감리)이 조회 범위 안의 시스템만 봅니다. 필요하면 Admin에게 요청하세요.';
export const NEXT_LINE = '접속 수집(서버가 직접 조회)은 다음 단계(C4)에서 열립니다.';
export const READ_RACE = '읽는 사이 원천이나 대상 스키마가 바뀌어 읽은 파일을 버렸습니다 — 다시 고르세요';
export const CONFIRM_RACE = '확인하는 사이 미리보기가 바뀌었습니다 — 저장하지 않았습니다';
export const ENVS: readonly DbcatEnv[] = ['운영', '검증', '개발'];

/* ---------- 탭 · 주소 ---------- */
export type Tab = 'collect' | 'hist' | 'tables' | 'match' | 'conform';
export const TABS: readonly Tab[] = ['collect', 'hist', 'tables', 'match', 'conform'];
export const TAB_LABEL: Readonly<Record<Tab, string>> = { collect: '수집', hist: '수집 이력', tables: '테이블 · 컬럼', match: '모델 비교', conform: '표준 준수' };
/** 주소 f(목업 키) → 서버 필터 */
export type Tf = '' | 'nopk' | 'nocm' | 'view';
export const TF: readonly Exclude<Tf, ''>[] = ['nopk', 'nocm', 'view'];
export const TF_LABEL: Readonly<Record<Exclude<Tf, ''>, string>> = { nopk: 'PK 없음', nocm: '코멘트 없음', view: '뷰' };
export const TF_API: Readonly<Record<Tf, DbcatTableFilter>> = { '': 'all', nopk: 'noPk', nocm: 'noCm', view: 'views' };
export const TF_CHIP: Readonly<Record<Exclude<Tf, ''>, 'noPk' | 'noCm' | 'views'>> = { nopk: 'noPk', nocm: 'noCm', view: 'views' };

/* C2(05-c2-contract §7) — 모델 비교 기준 · 비교 필터(mf) · 준수 필터(cf) · 두 탭의 찾기(mq · cq) */
export type Basis = 'conf' | 'work';
export type MatchKind = 'same' | 'diff' | 'model' | 'db' | 'ex';
export type ConfSt = 'ok' | 'dom' | 'term' | 'word' | 'ex';
/** 칩 순서(목업 drawMatch · drawConform) */
export const MF: readonly MatchKind[] = ['diff', 'model', 'db', 'same', 'ex'];
export const CF: readonly ConfSt[] = ['ok', 'dom', 'term', 'word', 'ex'];
/** 구분 배지(목업 MK) */
export const MK: Readonly<Record<MatchKind, readonly [string, string]>> = { same: ['일치', 'b-success'], diff: ['다름', 'b-warning'], model: ['모델에만', 'b-info'], db: ['DB에만', ''], ex: ['제외', ''] };
/** 판정 배지(목업 CK) */
export const CK: Readonly<Record<ConfSt, readonly [string, string]>> = { ok: ['표준', 'b-success'], dom: ['도메인 다름', 'b-warning'], term: ['용어 미등록', 'b-info'], word: ['단어 미등록', 'b-danger'], ex: ['제외', ''] };

export interface UrlState {
  system: string;
  src: string;
  tab: Tab;
  snap: string;
  q: string;
  sel: string;
  f: Tf;
  basis: Basis;
  mf: MatchKind | '';
  mq: string;
  cf: ConfSt | '';
  cq: string;
  /** C3 §4 — 삭제한 시스템 보관 화면(?archive=1) */
  archive: boolean;
}
export function readUrl(search: string): UrlState {
  const p = new URLSearchParams(search);
  const tab = p.get('tab');
  const f = p.get('f') ?? '';
  const mf = p.get('mf') ?? '';
  const cf = p.get('cf') ?? '';
  return {
    system: p.get('system') ?? '',
    src: p.get('src') ?? '',
    tab: (TABS as readonly string[]).includes(tab ?? '') ? (tab as Tab) : 'collect',
    snap: p.get('snap') ?? '',
    q: p.get('q') ?? '',
    sel: p.get('sel') ?? '',
    f: (TF as readonly string[]).includes(f) ? (f as Tf) : '',
    basis: p.get('basis') === 'work' ? 'work' : 'conf',
    mf: (MF as readonly string[]).includes(mf) ? (mf as MatchKind) : '',
    mq: p.get('mq') ?? '',
    cf: (CF as readonly string[]).includes(cf) ? (cf as ConfSt) : '',
    cq: p.get('cq') ?? '',
    archive: p.get('archive') === '1',
  };
}
/** 주소에 남기는 값 — 빈 값은 뺀다. 지금 주소의 다른 키(as 등)는 그대로 둔다 */
export function writeUrl(search: string, s: UrlState): string {
  const p = new URLSearchParams(search);
  const put = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
  put('system', s.system);
  put('src', s.src);
  put('tab', s.tab);
  put('snap', s.snap);
  put('q', s.q);
  put('sel', s.tab === 'tables' ? s.sel : '');
  put('f', s.f);
  // C2: 그 탭에 있을 때만 남긴다(목업 urlSync — basis는 작업본일 때만)
  const m = s.tab === 'match';
  const c = s.tab === 'conform';
  put('basis', m && s.basis === 'work' ? 'work' : '');
  put('mf', m ? s.mf : '');
  put('mq', m ? s.mq : '');
  put('cf', c ? s.cf : '');
  put('cq', c ? s.cq : '');
  put('archive', s.archive ? '1' : '');
  const t = p.toString();
  return t ? `?${t}` : '';
}

/* ---------- 원천 ---------- */
export const srcLabel = (s: Pick<DbcatSource, 'env' | 'schemas' | 'status'>): string => `${s.env} · ${s.schemas.join(', ')}${s.status === '중지' ? ' (수집 중지)' : ''}`;
/** 주소 src가 목록에 있으면 그것, 아니면 서버가 고른 원천(domain dbcatPickSource) → 첫 원천 */
export function pickSrc(items: readonly DbcatSource[], want: string, picked: string | null): DbcatSource | null {
  return items.find((x) => x.id === want) ?? items.find((x) => x.id === picked) ?? items[0] ?? null;
}
export const freeEnvs = (items: readonly Pick<DbcatSource, 'env'>[]): DbcatEnv[] => ENVS.filter((e) => !items.some((x) => x.env === e));
/** 스키마 입력 → 목록(쉼표, 앞뒤 공백 · 빈 칸 뺌) */
export const splitSchemas = (v: string): string[] =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/* ---------- 쓰기 판정 → 화면 글 ---------- */
/** 대체 시스템 이유(목업 REDIR — UV-02) */
export function redirText(fromName: string, toName: string, why: 'deleted' | 'stopped'): string {
  return `요청한 시스템 ‘${fromName}’은(는) ${why === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨'} — 지금 보는 것은 ‘${toName}’입니다. ‘${toName}’에 수집하려면 시스템 홈에서 다시 여세요`;
}
/** 대체 시스템으로 열 때 알림(목업 app.js 3979 — WR5-03) */
export function redirToast(fromName: string, toName: string, why: 'deleted' | 'stopped'): string {
  return `요청한 시스템 ‘${fromName}’은(는) ${why === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨'} — 지금은 ‘${toName}’을(를) 엽니다. 되살리기는 Admin이 시스템 설정에서 합니다`;
}
/** 시스템 상태 경고 글(목업 dbcatSysOff) — 쓸 수 있으면 '' */
export function sysOffText(sys: DbcatSysState | null, redir: string): string {
  if (redir) return redir;
  if (!sys) return SYS_MISSING;
  if (sys.deleted) return SYS_DELETED;
  if (sys.off) return SYS_OFF;
  return '';
}
/**
 * 수집 버튼(추출 SQL · 파일 고르기 · 판 저장)의 흐림 이유 — 순서는 domain dbcatWriteGate와 같다(권한 → 대체 시스템 → 시스템 → 원천 중지).
 * can = rules canUser('dbcat.collect', 그 시스템) && 서버 perms.collect가 forbidden이 아님. 쓸 수 있으면 ''
 */
export function collectWhy(o: { can: boolean; sys: DbcatSysState | null; redir: string; status: DbcatSource['status'] | null; admin: boolean }): string {
  const g = dbcatWriteGate({ action: 'collect', can: o.can, sys: o.sys, redirected: !!o.redir, sourceStatus: o.status });
  if (g.ok) return '';
  if (g.reason === 'forbidden') return NO_COLLECT;
  if (g.reason === 'src_stopped') return o.admin ? SRC_STOPPED : SRC_STOPPED_ASK;
  return sysOffText(o.sys, o.redir);
}
/** 서버 판정(perms.collect)이 권한 없음이면 화면도 권한 없음으로 — 역할이 그 시스템 범위 밖(담당 밖 DA 등) */
export const serverDenies = (g: DbcatGate | undefined): boolean => !!g && !g.ok && g.reason === 'forbidden';
/** 원천 관리 입력 · [저장] · [새 원천]을 막는 글(UV-01) */
export function sourceLockText(sys: DbcatSysState | null, redir: string): string {
  return sysOffText(sys, redir);
}

/* ---------- 표시 ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
/** ISO → KST ‘YYYY-MM-DD HH:mm’(목업 판 시각 꼴) */
export function fmtAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())} ${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`;
}
export const methodText = (m: DbcatMethod): string => (m === 'ddl' ? 'DDL 파일' : m === 'file' ? '파일' : m === 'conn' ? '접속 수집' : String(m));
export const kb = (size: number): string => `${(size / 1024).toFixed(1)}KB`;
export const tableTypeText = (ty: DbcatTableType): string => (ty === 'TABLE' ? '테이블' : ty === 'VIEW' ? '뷰' : '구체화 뷰');
export const snapOption = (x: Pick<DbcatSnapshot, 'id' | 'collectedAt'>, latest: boolean): string => `${x.id} · ${fmtAt(x.collectedAt)}${latest ? ' (최신)' : ''}`;
/** 목록 건수(목업 listhead) — 거르지 않았으면 ‘n개’, 거르면 ‘전체 n개 중 m개’ */
export const countText = (shown: number, all: number, filtered: boolean): string => (filtered ? `${all}개 중 ${shown}개` : `${shown}개`);
/** 판 대비 요약(domain dbcatDiffText와 같은 글 — 서버가 준 diff) */
export function diffText(d: DbcatDiff | null): string {
  if (!d) return '';
  if (!d.total) return '바뀐 것 없음';
  return [d.tAdd.length && `테이블 +${d.tAdd.length}`, d.tDel.length && `테이블 −${d.tDel.length}`, d.cAdd.length && `컬럼 +${d.cAdd.length}`, d.cDel.length && `컬럼 −${d.cDel.length}`, d.cChg.length && `컬럼 변경 ${d.cChg.length}`]
    .filter(Boolean)
    .join(' · ');
}
export const warnLine = (w: { k: string; n: number | null }): string => `${w.k}${w.n != null ? ` ${w.n}건` : ''}`;
/** 미리보기 경고 띠 머리(F-042 — 막음과 함께면 ‘막는 문제를 풀면 저장할 수 있습니다’) */
export const warnHead = (kinds: number, blocked: boolean): string => `경고 ${kinds}종 — ${blocked ? '막는 문제를 풀면 저장할 수 있습니다' : '저장할 수 있습니다'}`;
export const saveToast = (id: string, diff: DbcatDiff | null): string => `판 ${id}을(를) 저장했습니다${diff ? ` — 이전 판 대비 ${diffText(diff)}` : ' — 첫 판'} · 감사 로그에 남았습니다`;
export const saveConfirm = (c: { t: number; c: number; k: number }, srcId: string, warns: number): string =>
  `테이블 ${c.t} · 컬럼 ${c.c} · 제약 ${c.k}을(를) ${srcId}의 새 판으로 저장합니다. 판은 저장 뒤 고치거나 지울 수 없습니다.${warns ? ` 경고 ${warns}종은 그대로 기록됩니다.` : ''}`;
export const sqlToast = (dbms: string): string => `추출 SQL(${dbms})을 내려받았습니다 — DBA에게 전달해 실행하세요`;
/** 받지 않는 파일 안내 — 제품은 CSV · 엑셀(.xlsx) · DDL(.sql · .ddl — C3 §2)을 받는다(CAT-1, zip은 P6) */
export const isAccepted = (name: string): boolean => /\.(csv|xlsx|sql|ddl)$/i.test(name);
export const otherFilesToast = (names: readonly string[]): string => `${names.join(', ')}은(는) 올릴 수 없습니다 — CSV · 엑셀(.xlsx) · DDL(.sql · .ddl) 파일만 받습니다`;

/* ---------- C2 모델 비교 · 표준 준수(목업 drawMatch · drawConform) ---------- */
/** 일치율 · 준수율 — 소수 한 자리(C2U-15), 없으면 ‘—’ */
export const pct = (v: number | null | undefined): string => (v == null ? '—' : `${Number(v).toFixed(1)}%`);
export const MATCH_CSV_TOAST = '모델-DB 일치 검증 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다';
export const ALTER_TOAST = 'ALTER 초안을 내려받았습니다 — DBA가 검토한 뒤 실행하세요(지우는 문장은 주석)';
export const CONF_CSV_TOAST = 'DB 표준 준수 진단 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다';
export const NO_SNAP_HEAD = '아직 수집한 판이 없습니다';
export const NO_SNAP_C2 = '판을 저장하면 모델과 비교하고 DB 기준 표준 준수를 진단할 수 있습니다.';
export const NO_ROWS = '조건에 맞는 컬럼이 없습니다';
export const EX_BY_ADMIN = '(Admin이 원천 관리에서 바꿉니다)';
export const MATCH_BASIS_LINE = '짝 = 물리 테이블명 · 컬럼명(대소문자 무시) · 비교 = 타입 · 길이 · 소수점 · NULL · PK · FK (단위는 모델에 없어 보지 않음)';
export const CONF_LINE =
  '실제 컬럼명을 사용 중인 표준 사전(공통 + 기관)에 대어 판정합니다 — 이름이 표준 용어의 영문약어와 같고 타입 · 길이가 그 용어 도메인과 같으면 ‘표준’. 공통표준 기준은 공통 용어로 표준인 컬럼만 셉니다. 모델이 없어도 판만으로 진단합니다.';
export const CONF_EX_LINE = '제외 규칙은 모델 비교와 같습니다(테이블 패턴 · 시스템 컬럼 · 뷰).';
/** DB에만 있는 테이블(영역 미배정) 행 — 다음 단계 안내(05-c2 §7 · 목업 C2판 drawMatch, BH-db-catalog-046) */
export const DBONLY_NEXT = '모델로 가져오기는 다음 단계(C3)';
export const TERM_CAND ='단어는 모두 표준 — 용어로 신청할 후보';
/** 한 화면에 그리는 행 상한(목업 — 나머지는 내려받기) */
export const ROW_CAP = 500;
/** 내려받기 파일 이름(서버 Content-Disposition이 없을 때 — 계약 dbcatFileName과 같은 꼴) */
export const matchCsvName = (snap: string, basis: Basis): string => `neodb-model-db-match-${snap}-${basis}.csv`;
export const alterName = (snap: string): string => `neodb-alter-${snap}.sql`;
export const confCsvName = (snap: string): string => `neodb-db-conform-${snap}.csv`;
/** 비교 제외 규칙 줄(BH-db-catalog-048) */
export const exRuleText = (r: DbcatExRules): string => `비교 제외 규칙 — 테이블 ${r.tables.join(', ') || '없음'} · 시스템 컬럼 ${r.cols.join(', ') || '없음'} · 뷰 ${r.views ? '제외' : '포함'}`;
export const noConfText = (names: readonly string[]): string => `확정본이 없어 뺀 업무 영역: ${names.join(', ')} — [기준 모델]을 작업본으로 바꾸면 함께 비교합니다`;
export const dupText = (d: readonly { t: string; keep: string; skip: string }[]): string =>
  `같은 물리 테이블이 두 업무 영역에 있어 앞 영역으로 비교: ${d.map((x) => `${x.t} — ‘${x.keep}’로 비교, ‘${x.skip}’ 것은 뺌`).join(' / ')}`;
export const dbDupText = (d: readonly string[]): string => `같은 이름의 테이블이 여러 스키마에 있어 원천의 첫 스키마와 짝지음(나머지는 DB에만): ${d.join(' / ')}`;
/** 비교 결과 거르기 — 구분 칩 + 찾기(테이블 · 컬럼, 대소문자 무시) */
export function filterMatch<T extends { kind: string; t: string; c: string }>(rows: readonly T[], mf: MatchKind | '', mq: string): T[] {
  const q = mq.trim().toUpperCase();
  return rows.filter((r) => (!mf || r.kind === mf) && (!q || r.t.toUpperCase().includes(q) || r.c.toUpperCase().includes(q)));
}
/** 준수 결과 거르기 — 판정 칩 + 찾기(테이블 · 컬럼 · 코멘트) */
export function filterConf<T extends { st: string; t: string; c: string; cm: string }>(rows: readonly T[], cf: ConfSt | '', cq: string): T[] {
  const q = cq.trim().toUpperCase();
  return rows.filter((r) => (!cf || r.st === cf) && (!q || r.t.toUpperCase().includes(q) || r.c.toUpperCase().includes(q) || (r.cm || '').toUpperCase().includes(q)));
}
/** 제외 규칙 입력(쉼표 글) → 목록 */
export const splitList = (v: string): string[] => v.split(',');
/** 제외 규칙이 바뀌었나 — 공백 · 대소문자 · 중복을 다듬어 항목별로 비교(목업 nz, TP5206-01: 글로 이어 붙여 비교하지 않는다) */
export function exChanged(a: { tables: readonly string[]; cols: readonly string[]; views: boolean }, b: DbcatExRules): boolean {
  const nz = (x: readonly string[]) => [...new Set(x.map((s) => String(s).trim().toUpperCase()).filter(Boolean))];
  const same = (x: readonly string[], y: readonly string[]) => {
    const p = nz(x), q = nz(y);
    return p.length === q.length && p.every((v, i) => v === q[i]);
  };
  return !same(a.tables, b.tables) || !same(a.cols, b.cols) || a.views !== b.views;
}
/** 제외 규칙 저장 계획(C2X-11) — 먼저 글자 규칙 검사(금지 문자 거절 안내) → 다듬은 배열을 항목별로 비교 */
export function exPlan(
  a: { tables: readonly string[]; cols: readonly string[]; views: boolean },
  b: DbcatExRules,
): { ok: false; why: string } | { ok: true; changed: boolean; ex: DbcatExRules } {
  const c = dbcatExCheck(a);
  if (!c.ok) return { ok: false, why: c.why };
  return { ok: true, changed: exChanged(c.ex, b), ex: c.ex };
}
export const EX_SAVED = '비교 제외 규칙을 바꿨습니다 — 감사 로그에 남았습니다';
export const BOTH_SAVED = '원천과 비교 제외 규칙을 저장했습니다 — 감사 로그에 남았습니다';

/** 두 판 비교 순서(F-039) — 이전 = 순번이 작은 판 */
export function cmpOrder(a: Pick<DbcatSnapshot, 'id' | 'seq'> | undefined, b: Pick<DbcatSnapshot, 'id' | 'seq'> | undefined): [string, string] {
  if (!a || !b) return [a?.id ?? '', b?.id ?? ''];
  return a.seq <= b.seq ? [a.id, b.id] : [b.id, a.id];
}

/** 키 표 — 제약 이름별로 묶는다(이름이 무엇이든 — __proto__ 등, V1-08) */
export interface KeyRow {
  k: string;
  ty: DbcatCons['ty'];
  cols: string[];
  rs: string;
  rt: string;
  rc: string[];
  dr: string;
}
export const KEY_TY: Readonly<Record<DbcatCons['ty'], string>> = { P: 'PK', U: 'UK', R: 'FK', C: 'CHECK' };
export function keysOf(cons: readonly DbcatCons[]): KeyRow[] {
  const m = new Map<string, KeyRow>();
  for (const c of [...cons].sort((a, b) => a.pos - b.pos)) {
    const r = m.get(c.k) ?? { k: c.k, ty: c.ty, cols: [], rs: c.rs, rt: c.rt, rc: [], dr: c.dr };
    r.cols.push(c.c);
    if (c.rc) r.rc.push(c.rc);
    m.set(c.k, r);
  }
  return [...m.values()];
}
/** 키 참조 글 — 다른 스키마면 ‘스키마.테이블(컬럼)’(V1-10) */
export function refText(k: KeyRow, ownSchema: string): string {
  if (!k.rt) return '';
  return `${k.rs && k.rs !== ownSchema ? `${k.rs}.` : ''}${k.rt}(${k.rc.join(', ')})${k.dr ? ` · ${k.dr}` : ''}`;
}
/** 주소 sel(스키마.테이블) → 나누기. 스키마에는 점이 없다(DBMS 이름 규칙) */
export function splitSel(sel: string): { s: string; t: string } | null {
  const i = sel.indexOf('.');
  if (i <= 0 || i === sel.length - 1) return null;
  return { s: sel.slice(0, i), t: sel.slice(i + 1) };
}
