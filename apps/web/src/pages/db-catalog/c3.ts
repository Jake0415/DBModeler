/**
 * DB 카탈로그 C3 화면 규칙(T-P5-210) — 목업 docs/ux/mockups/db-catalog.html(C3 부분) · 계약 docs/ux/review/customer-feedback-1201/12-c3-contract.md.
 * - §2 DDL 파일 수집: 안내 문구 · .sql/.ddl 판별 · CSV(엑셀)와 함께 고르기 막음.
 * - §3 DB에만 있는 테이블: 흐림 이유 · 후보 조회 실패 글 · 창 문구 · 실행 실패 문구.
 *   후보 목록은 서버(dbcatListImportCandidates — 같은 시스템 모든 영역 기준, 열람 밖 영역 이름 없음)가 정하고 화면은 그대로 그린다(F-1665 · T-P5-216).
 *   판정(추가 · 건너뜀 · 뺌)은 서버 미리보기(dbcatImportPreview)가 그대로 정하고 창은 그것만 보인다.
 * - §4 보관: 원천 고르기 글 · 안내 띠.
 */
import { DBCAT_IMPORT_WHY, type ApiError } from '@neodb/domain';
import type { Area, DbcatImportCand } from '@neodb/api-client';
import { idemInProgress } from '../../lib/idempotency';
import { failureText } from '../../session/failure';
import { LIVE_NO, fmtAt } from './rules';

/* ---------- §2 DDL 파일 수집 ---------- */
export const DDL_NOTE_HEAD = 'DDL 파일로도 수집할 수 있습니다';
export const DDL_NOTE_BODY =
  ' — 추출 SQL을 돌릴 수 없으면 DBA가 준 테이블 정의 파일(.sql · .ddl, CREATE TABLE · 제약 · COMMENT)을 [파일 고르기]로 올리세요. 같은 미리보기 · 판 저장을 거치고, 행 수 · 통계는 비어 있습니다. CSV와 함께 올릴 수는 없습니다.';
export const DDL_BADGE = 'DDL 파일';
export const MIXED_TOAST = 'CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요';
export const isDdl = (name: string): boolean => /\.(sql|ddl)$/i.test(name);
const isSheet = (name: string): boolean => /\.(csv|xlsx)$/i.test(name);

/** 고른 파일 나누기 — DDL과 CSV · 엑셀을 함께 고르면 mixed(읽지 않음 — 한 판은 한 방식), 그 밖 확장자는 other(따로 알림) */
export function pickFiles<T extends { name: string }>(fs: readonly T[]): { mixed: boolean; take: T[]; other: T[] } {
  const ddl = fs.filter((f) => isDdl(f.name));
  const sheet = fs.filter((f) => isSheet(f.name));
  if (ddl.length && sheet.length) return { mixed: true, take: [], other: [] };
  return { mixed: false, take: ddl.length ? ddl : sheet, other: fs.filter((f) => !isDdl(f.name) && !isSheet(f.name)) };
}

/* ---------- §3-1 DB에만 있는 테이블 ---------- */
/** 후보 한 줄 = 서버 응답 그대로(dup = 같은 이름이 앞 스키마에 있어 고를 수 없음 — 흐린 줄 이유, 서버 글) */
export type ImportCand = DbcatImportCand;
export const IMP_ROW = '위 ‘DB에만 있는 테이블’에서 모델로 가져올 수 있음';
export const IMP_HINT = '업무 영역에 추가만 합니다 — 같은 시스템에 같은 물리명이 있으면 건너뜁니다';
export const IMP_BOX_SUB = '— 모델(어느 업무 영역의 작업본 · 확정본)에도 없는 테이블 · 뷰와 제외 규칙에 걸린 것은 뺌';

/** 후보 조회 404 — 판이 없어짐. 다시 받아도 같으니 [다시 시도] 대신 판 목록을 새로 받게 */
export const CANDS_GONE = '이 판을 찾을 수 없습니다 — 판 목록을 새로 고치세요';
/**
 * 후보 조회 실패(403 제외 — 볼 권한 없음은 페이지 접근 거부 화면) → 상자 안 글 · [다시 시도] 여부.
 * 404 = 판 없음(다시 시도 없음), 그 밖(응답 유실 · 5xx) = 아무것도 쓰지 않았으니 [다시 시도](TP5210-04).
 */
export function candsFail(status: number, message: string): { text: string; retry: boolean } {
  if (status === 404) return { text: CANDS_GONE, retry: false };
  return { text: message, retry: true };
}

/**
 * 고르기 칸 · [모델로 가져오기] 흐림 이유(§1 3단의 셋째 — 역할 없음은 숨김이라 여기 오지 않는다).
 * 서버 판정(perms.import.why — 담당 밖 · 시스템 상태 · 영역 없음) + 화면 판정(시스템 상태 띠 · 최신 판 아님). 순서는 목업 impWhy: 담당 밖 → 시스템 → 최신 판 → 영역 없음
 */
export function importBoxWhy(gate: { role: boolean; why: string | null } | undefined, latest: boolean, sysW: string): string {
  const w = gate?.why ?? '';
  if (w && w !== DBCAT_IMPORT_WHY.noArea) return w;
  if (sysW) return sysW;
  if (!latest) return DBCAT_IMPORT_WHY.notLatest;
  return w;
}

/* ---------- §3-2 창 ---------- */
/** 대상 영역 흐린 선택지 이유(목업 dbcatImportAreas → modelWriteWhy) — '' = 고를 수 있음. 사용 중지 · 삭제 영역은 목록에서 뺀다 */
export function areaWhy(a: Area, canEdit: boolean): string {
  if (!canEdit) return DBCAT_IMPORT_WHY.areaNoEdit;
  if (a.version.state === 'review') return '결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요';
  if (a.version.state === 'confirmed') return '확정된 버전은 바꿀 수 없습니다 — 다음 작업 버전에서 하세요';
  return '';
}
export const areaOption = (a: Area, why: string): string => `${a.name} v${a.version.ver}${why ? ` — ${why}` : ''}`;
export const VERDICT: Readonly<Record<'add' | 'skip' | 'out', readonly [string, string]>> = { add: ['추가', 'b-success'], skip: ['건너뜀', 'b-warning'], out: ['뺌', ''] };
export const EMPTY_PLAN = '가져올 테이블이 없습니다(모두 건너뜀 · 뺌)';
export const IMP_RULES = [
  '엔터티 논리명 = DB 코멘트(없으면 물리명), 속성 = 컬럼 · 타입 · 길이 · NOT NULL · PK 그대로. 이름 · 타입은 [표준 맞추기]에서 확인한 뒤에만 바뀝니다.',
  'FK는 함께 가져오는 테이블 · 이 영역의 기존 엔터티를 가리키면 관계로, 그 밖이면 ‘FK 후보’ 표시만 남깁니다.',
  '기존 테이블 · 관계는 바꾸지 않습니다. 가져온 뒤 [가져오기 취소]는 그 영역의 가져오기 이력에서 합니다.',
] as const;
export const importConfirm = (add: number, areaName: string, ver: number, skip: number): string =>
  `DB에만 있는 테이블 ${add}개를 ‘${areaName}’ v${ver} 작업 중 버전에 추가합니다.${skip ? ` 이미 있는 ${skip}개는 건너뜁니다.` : ''} 가져오기 이력에서 취소할 수 있습니다.`;
export const importToast = (n: number, areaName: string): string => `테이블 ${n}개를 ‘${areaName}’에 가져왔습니다 — 감사 로그에 남았습니다`;
export const doneHead = (name: string, ver: number): string => `가져왔습니다 — ${name} v${ver} 작업 중`;
export const DONE_BASIS = '모델 비교는 기준이 확정본이면 확정할 때까지 ‘DB에만’으로 남습니다 — [기준 모델]을 작업본으로 바꾸면 바로 보입니다.';
export const AUDIT_FAIL = '감사 기록에 실패해 가져오기를 되돌렸습니다';
export const LOST_REPLY = '응답을 받지 못했습니다 — 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)';
/** 같은 키 재전송에 409 CONFLICT_DUPLICATE · idempotency_in_progress — 앞 요청이 끝나면 같은 키로 그 결과를 받는다(TP5210-08) */
export const IN_FLIGHT = '앞서 보낸 가져오기를 아직 처리하고 있습니다 — 잠시 뒤 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)';
/** 조회(후보 · 미리보기) 실패 — 아무것도 쓰지 않았으니 [다시 시도]로 다시 받는다(TP5210-04). ‘같은 키로 다시’는 실행 응답 유실(LOST_REPLY)에만 */
export const PLAN_FAIL = '가져오기 계획을 받지 못했습니다 — [다시 시도]를 누르세요';
export const CANDS_FAIL = 'DB에만 있는 테이블을 불러오지 못했습니다';
export const PLAN_WAIT = '가져오기 계획을 받는 중입니다';
const lockedText = (why: string) => `그 업무 영역은 지금 편집할 수 없습니다(${why}) — 가져오지 않았습니다`;

/**
 * 가져오기 미리보기 · 실행 실패 → 창 · 알림 글(§5 · D-167 실제 코드). stale = 창을 다시 계산, unclear = 결과 불명(같은 키로 다시 보냄 — 응답 유실).
 */
export function importFailText(status: number, e: Pick<ApiError, 'code' | 'message'> & { detail?: unknown }): { text: string; stale: boolean; unclear: boolean } {
  const d = (e.detail ?? {}) as { why?: unknown };
  const why = typeof d.why === 'string' && d.why ? d.why : '';
  const r = (text: string, stale = false, unclear = false) => ({ text, stale, unclear });
  if (e.code === 'SERVER_AUDIT_FAILED') return r(AUDIT_FAIL);
  if (status === 0 || status >= 500) return r(LOST_REPLY, false, true);
  // 같은 키의 앞 요청이 아직 처리 중(계약 §1) — 결과 미확정: 계획 · 키 · 본문을 그대로 두고 같은 키로 다시(TP5210-08)
  if (idemInProgress({ ok: false, status, error: e })) return r(IN_FLIGHT, false, true);
  if (status === 403) return r(LIVE_NO);
  switch (e.code) {
    case 'LOCK_HELD':
      return r(lockedText('결재 중'));
    case 'CONFLICT_STATE':
      return r(lockedText('확정본'));
    case 'DBCAT_IMPORT_STALE':
      return r(why || DBCAT_IMPORT_WHY.stale, true);
    case 'DBCAT_SNAPSHOT_NOT_LATEST':
      return r(DBCAT_IMPORT_WHY.notLatest);
    case 'DBCAT_WRITE_LOCKED':
      return r(why || e.message);
    case 'DBCAT_IMPORT_EMPTY':
      return r(EMPTY_PLAN);
    case 'DBCAT_AREA_MISMATCH':
      return r(DBCAT_IMPORT_WHY.areaMismatch);
    default:
      return r(failureText('가져오기를', e));
  }
}

/* ---------- §4 보관 ---------- */
export const ARCH_TITLE = 'DB 카탈로그 보관';
export const ARCH_BADGE = '삭제한 시스템 보관 · 읽기 전용';
export const ARCH_BTN = '삭제한 시스템 보관';
export const ARCH_BACK = 'DB 카탈로그로';
export const ARCH_DENY_WHY = '영구 삭제한 시스템의 수집 원천 · 판은 지우지 않고 보관합니다(CAT-9). 필요하면 Admin에게 요청하세요.';
export const ARCH_EMPTY_WHY = '영구 삭제한 시스템에 수집 원천 · 판이 있었으면 여기에 남습니다.';
export const ARCH_NO_SNAP = '이 원천에는 보관된 판이 없습니다';
export const ARCH_BANNER_TAIL = '읽기 전용 보관입니다 — 판 저장 · 모델 비교 · 원천 변경은 할 수 없습니다. 이 원천이 남아 있어 그 시스템 코드는 다시 쓸 수 없습니다(CAT-9).';
type ArchSrc = { sysName: string; systemCode: string; env: string; schemas: readonly string[]; archivedAt: string };
export const archLabel = (s: Omit<ArchSrc, 'archivedAt'>): string => `${s.sysName}(${s.systemCode}) · ${s.env} · ${s.schemas.join(', ')}`;
/** 안내 띠 — 굵은 머리(원천이 있을 때) + 영구 삭제일 · 읽기 전용 · CAT-9 */
export function archBanner(s: ArchSrc | null): { head: string; tail: string } {
  if (!s) return { head: '', tail: ARCH_BANNER_TAIL };
  return { head: `영구 삭제한 시스템 ‘${s.sysName}’(${s.systemCode})의 카탈로그입니다`, tail: ` — ${fmtAt(s.archivedAt).slice(0, 10)} 영구 삭제. ${ARCH_BANNER_TAIL}` };
}
