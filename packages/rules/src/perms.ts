import type { ExportKind, Role } from '@neodb/domain';

/**
 * 권한표 — 역할 × 할 수 있는 일 × 범위 (docs/ux/15-rbac.md §2 · 29).
 * 이 표 하나를 화면 · API 가드 · 공동 편집 인증이 함께 쓴다.
 *
 * scope
 * - org  : 기관 전체
 * - sys  : 담당 시스템 (adminAll이면 Admin은 전체)
 * - view : 계정의 조회 범위 (내부 = 기관 전체, 외주 · 감리 = 담당 시스템)
 * - area : 할당된 업무 영역 (업무 담당자 — FB-7)
 */
export type PermScope = 'org' | 'sys' | 'view' | 'area';

export interface Perm {
  id: PermId;
  g: string;
  n: string;
  roles: Array<Role | '*'>;
  scope: PermScope;
  adminAll?: boolean;
  note?: string;
}

export const PERM_IDS = [
  'model.view', 'model.edit', 'area.create', 'area.info', 'area.manage', 'model.submit', 'out.export',
  'dbcat.view', 'dbcat.collect', 'dbcat.source', 'dbcat.import', 'dbcat.archive',
  'dict.view', 'dict.request', 'cand.decide', 'dict.publish', 'dict.purge', 'dict.group', 'dict.common', 'excel.viewall',
  'type.std', 'type.add', 'type.map', 'type.request',
  'appr.da', 'appr.biz', 'appr.final', 'appr.viewall', 'admin.confirm',
  'audit.view', 'settings', 'rules.edit', 'users',
] as const;
export type PermId = (typeof PERM_IDS)[number];

export const PERMS: readonly Perm[] = [
  { id: 'model.view', g: '모델', n: '모델 · DDL · 산출물 보기', roles: ['*'], scope: 'view', note: '계정의 조회 범위대로 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만' },
  { id: 'model.edit', g: '모델', n: '모델 편집 · 표준 맞추기 · DDL 가져오기', roles: ['modeler', 'biz'], scope: 'sys', note: '업무 담당자는 담당 시스템 안 모든 업무 영역(할당 밖 포함) — FB-7a' },
  { id: 'area.create', g: '모델', n: '업무 영역 만들기', roles: ['modeler', 'da', 'admin'], scope: 'sys', adminAll: true },
  { id: 'area.info', g: '모델', n: '업무 영역 이름 · 설명 · 담당 바꾸기', roles: ['modeler', 'admin'], scope: 'sys', adminAll: true },
  { id: 'area.manage', g: '모델', n: '업무 영역 옮기기 · 복제 · 사용 중지 · 삭제', roles: ['admin'], scope: 'org' },
  { id: 'model.submit', g: '모델', n: '모델 확정 신청', roles: ['modeler'], scope: 'sys' },
  { id: 'out.export', g: '모델', n: 'DDL · ERD · 산출물 내려받기', roles: ['modeler', 'da', 'owner', 'auditor'], scope: 'view', note: '모델러만이면 담당 시스템 · 개인정보 컬럼 목록은 사유' },
  { id: 'dbcat.view', g: 'DB 카탈로그', n: 'DB 카탈로그 보기', roles: ['modeler', 'biz', 'da', 'owner', 'admin', 'auditor'], scope: 'view', note: '계정의 조회 범위대로 · 구조 정보만' },
  { id: 'dbcat.collect', g: 'DB 카탈로그', n: '추출 SQL 내려받기 · 카탈로그 파일 올리기 · 판 저장', roles: ['modeler', 'da', 'admin'], scope: 'sys', adminAll: true },
  { id: 'dbcat.source', g: 'DB 카탈로그', n: 'DB 카탈로그 수집 원천 관리', roles: ['admin'], scope: 'org' },
  { id: 'dbcat.import', g: 'DB 카탈로그', n: 'DB에만 있는 테이블을 업무 영역으로 가져오기', roles: ['modeler', 'biz'], scope: 'sys', note: '대상 업무 영역의 모델 편집 권한도 함께 — model.edit와 같은 역할(D-164)' },
  { id: 'dbcat.archive', g: 'DB 카탈로그', n: '삭제한 시스템의 카탈로그 보관 보기', roles: ['admin', 'auditor'], scope: 'org', note: '보기만 — 영구 삭제한 시스템의 원천 · 판(C3-1 · D-164)' },
  { id: 'dict.view', g: '표준 사전', n: '표준 사전 · 변경 내역 보기', roles: ['*'], scope: 'org' },
  { id: 'dict.request', g: '표준 사전', n: '사전 신청 · 사전 엑셀 일괄 · 후보 등록', roles: ['modeler', 'biz', 'da'], scope: 'org' },
  { id: 'cand.decide', g: '표준 사전', n: '후보 큐 판단', roles: ['da'], scope: 'org' },
  { id: 'dict.publish', g: '표준 사전', n: '사전 공표', roles: ['da'], scope: 'org' },
  { id: 'dict.purge', g: '표준 사전', n: '삭제 보관 항목 영구 삭제', roles: ['da'], scope: 'org' },
  { id: 'dict.group', g: '표준 사전', n: '도메인 그룹 직접 관리', roles: ['da'], scope: 'org' },
  { id: 'dict.common', g: '표준 사전', n: '공통표준 새 판 올리기(신청)', roles: ['da', 'admin'], scope: 'org' },
  { id: 'excel.viewall', g: '표준 사전', n: '다른 사람의 엑셀 업로드 묶음 보기', roles: ['da'], scope: 'org' },
  { id: 'type.std', g: '표준 사전', n: '표준 논리 타입 추가 · 수정 · 사용 중지', roles: ['da'], scope: 'org' },
  { id: 'type.add', g: '표준 사전', n: '추가 · DBMS 전용 타입과 축약명 등록', roles: ['da'], scope: 'org' },
  { id: 'type.map', g: '표준 사전', n: '시스템별 데이터 타입 매핑 수정', roles: ['da'], scope: 'sys' },
  { id: 'type.request', g: '표준 사전', n: '타입 추가 요청', roles: ['modeler'], scope: 'sys' },
  { id: 'appr.da', g: '결재', n: '1단계(DA) 승인 · 반려', roles: ['da'], scope: 'sys', note: '사전 신청은 기관 전체, 모델 확정은 담당 시스템만' },
  { id: 'appr.biz', g: '결재', n: '업무 검토 승인 · 반려', roles: ['biz'], scope: 'area', note: '할당된 업무 영역의 모델 확정 문서만 — 신청자 · DA 승인자는 할 수 없음(FB-7)' },
  { id: 'appr.final', g: '결재', n: '최종 승인 · 반려', roles: ['owner'], scope: 'sys', note: '신청자와 1단계 승인자는 최종 승인할 수 없다' },
  { id: 'appr.viewall', g: '결재', n: '끝난 결재 문서 보기', roles: ['da', 'owner', 'auditor'], scope: 'view' },
  { id: 'admin.confirm', g: '결재', n: '관리 변경 확인 — 느슨해지는 결재 정책 · 높은 역할 부여', roles: ['owner'], scope: 'org' },
  { id: 'audit.view', g: '관리', n: '감사 로그 보기', roles: ['da', 'admin', 'owner', 'auditor'], scope: 'org' },
  { id: 'settings', g: '관리', n: '기관 · 시스템 · 사업 설정', roles: ['admin'], scope: 'org' },
  { id: 'rules.edit', g: '관리', n: '검수 기준 고치기', roles: ['da', 'admin'], scope: 'org' },
  { id: 'users', g: '관리', n: '사용자 · 역할 · 인증 관리', roles: ['admin'], scope: 'org' },
];

/**
 * 권한표 화면의 참고 칸 문구(F-1429 · T-P5-001) — 목업 PERMS note(assets/app.js 81 ~ 112줄) 글자 그대로(appr.final만 업무 검토 승인자 금지를 더해 보존 — F-1426). 표시 전용 — 권한 판정에 쓰지 않는다.
 * PERMS.note(권한 검사 표 rbac-matrix.md에 싣는 짧은 문구)는 바꾸지 않는다 — 권한표를 건드리지 않고 화면 문구만 목업에 맞추려고 따로 둔다.
 * 화면은 permUiNote(p)로 읽는다(여기 없으면 PERMS.note).
 */
export const PERM_UI_NOTES: Readonly<Partial<Record<PermId, string>>> = Object.freeze({
  'model.view': '계정의 조회 범위대로 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 (R-11)',
  'model.edit': '업무 담당자는 담당 시스템 안 모든 업무 영역(할당 밖 포함) — FB-7a',
  'area.create': 'DA는 주제 영역 체계를 먼저 잡는다 (R-19)',
  'area.info': '결재 없이 감사 로그 (25)',
  'area.manage': '결재 중인 영역은 회수 뒤 (25)',
  'model.submit': '회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA',
  'out.export': '모델러는 담당 시스템 · 내려받을 때마다 감사 로그 · 개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만, 사유 (R-14)',
  'dbcat.view': '계정의 조회 범위대로 · 구조 정보만 (사용자 승인 2026-12-01, 고객 피드백 FB-8)',
  'dbcat.collect': 'DA · Admin · 그 시스템 담당 모델러 (CAT-4)',
  'dbcat.source': '접속 정보(C4)도 Admin만',
  'dbcat.import': '담당 시스템의 업무 영역에만 · 대상 업무 영역 편집 권한도 함께 — 결재 중 영역은 흐리게 (C3)',
  'dbcat.archive': '영구 삭제한 시스템의 원천 · 판 · 테이블 · 컬럼만 — 고치기 · 지우기 없음 (CAT-9 · C3-1)',
  'dict.purge': 'Admin은 표준 내용을 바꾸지 않는다 (R-04)',
  'dict.group': '결재 없이 기록 · 감사 로그. 분류는 신청',
  'dict.common': '반영은 일반 품의(DA → 최종 승인)',
  'excel.viewall': '나머지는 자기 묶음만',
  'type.std': '결재 없이 바로 — 영향 확인 · 감사 로그 · 되돌리기 (27)',
  'type.add': '공통 또는 시스템 전용 · 축약명 2~3자',
  'type.map': '담당 시스템만 · 시스템을 등록하면 기본 매핑이 자동으로 생긴다',
  'type.request': '등록은 DA',
  'appr.da': '사전 신청은 기관 전체, 모델 확정은 담당 시스템만',
  'appr.biz': '할당된 업무 영역의 모델 확정 문서만 — 할당 밖 영역은 수정만, 승인 불가(FB-7a) · 신청자 · DA 승인자는 할 수 없음',
  // 목업 글(‘신청자와 1단계 승인자는…’)에 업무 검토 승인자 금지를 더해 보존(F-1426 · TP5001-01 — 15-rbac §2-1 · rules actSelf final: !bizIds)
  'appr.final': '사전 신청은 기관 전체, 모델 확정은 담당 시스템만 · 신청자 · 1단계 승인자 · 업무 검토 승인자는 최종 승인할 수 없다',
  'appr.viewall': '결재 중 문서는 신청자 · 결재선만 · 감리는 조회 범위 안 · 나머지는 자기 신청 · 참조 문서만',
  'admin.confirm': '신청자 · 역할을 받는 사람은 확인할 수 없다 · 7일 지나면 자동 취소 (R-01 · R-03)',
  'audit.view': '감리는 기관 관리 기록(설정 · 계정) 빼고 조회 범위 안 (R-12 · R-15)',
  settings: '느슨해지는 결재 정책은 기관 담당자 확인 뒤 적용 (R-01)',
  'rules.edit': '표준 사전 › 검수 기준 — 모두 조회 (R-19)',
  users: '자기 역할 · 상태는 바꿀 수 없다 · DA · 기관 담당자 · Admin · 감리 부여는 기관 담당자 확인 (R-03)',
});
export const permUiNote = (p: Pick<Perm, 'id' | 'note'>): string => PERM_UI_NOTES[p.id] ?? p.note ?? '';

/**
 * 감리 조회 범위(F-1429 — 권한표 감사 로그 칸 ‘조회 범위’ 툴팁). 판정은 auditScopeOf · auditScopeFilter(감리: 기관 관리 기록 빼고 · 담당 밖 시스템 빼고 ·
 * 문서 기록은 승인 완료만 — 그 밖은 내려받기 · 공표 · 사전 반영 · 영구 삭제)이고 이 글은 그 범위를 말로 옮긴 것이다(표시 전용).
 */
export const AUDITOR_VIEW_SCOPE_NOTE = '감리는 기관 관리 기록(설정 · 계정)을 빼고 조회 범위 안의 내려받기 · 공표 · 사전 반영 · 영구 삭제 · 승인 완료된 결재 문서 기록만';

/** 임시 비밀번호를 바꾸기 전에는 열리지 않는 권한 (29 R-05) */
export const APPROVAL_PERMS: readonly PermId[] = ['appr.da', 'appr.biz', 'appr.final', 'admin.confirm', 'cand.decide', 'dict.publish'];

export const permOf = (id: PermId): Perm => {
  const p = PERMS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown permission: ${id}`);
  return p;
};

/**
 * 산출물 종류별 역할 제한(F-1013 · D-095 — domain 상수에서 옮김, 동작 그대로) — out.export 권한(canUser) 위에 덧붙는 제한.
 * 개인정보 컬럼 목록만 DA · 기관 담당자 · 감리(29-rbac-r2 R-14 · 목업 secBlocked · out.export note). 순서 = 403 piiRole 문구의 역할 이름 순서.
 * 권한표(PERMS) 칸은 바뀌지 않는다 — 제한 역할은 모두 out.export를 가진 역할 안이다(시험이 확인).
 */
export const PII_EXPORT_ROLES = ['da', 'owner', 'auditor'] as const satisfies readonly Role[];
export const EXPORT_KIND_ROLES: Readonly<Partial<Record<ExportKind, readonly Role[]>>> = Object.freeze({ pii_cols: PII_EXPORT_ROLES });

/** 이 역할들로 그 종류를 만들 · 내려받을 수 있는가 — out.export 권한 판정 뒤에 덧붙는 종류별 제한. 아니면 403 FORBIDDEN detail.reason 'piiRole' */
export function canExportKind(roles: readonly string[], kind: ExportKind): boolean {
  const r = EXPORT_KIND_ROLES[kind];
  return !r || roles.some((x) => (r as readonly string[]).includes(x));
}
