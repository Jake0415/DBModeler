/**
 * 설정 › 권한표 칸 판정 — 목업 settings.html 823 ~ 826줄(COLS · cell). 표는 @neodb/rules PERMS 한 곳에서 그린다(화면 검사와 같은 데이터, 15-rbac §2).
 * 역할 · 범위 판정은 PERMS의 roles · scope · adminAll만 본다 — 역할별 허용을 여기 따로 적지 않는다.
 */
import { ROLE_NAME, type Actor, type Role } from '@neodb/domain';
import { auditScopeOf, type Perm, type RulesCtx } from '@neodb/rules';

/** 역할 열(목업 COLS) — 업무 담당자(biz)는 목업 표에 열이 없다. ‘_view’ = 역할 없는 사용자(조회만) */
export type PermCol = Role | '_view';
export const PERM_COLS: ReadonlyArray<readonly [PermCol, string]> = [
  ['modeler', ROLE_NAME.modeler],
  ['da', ROLE_NAME.da],
  ['owner', ROLE_NAME.owner],
  ['admin', ROLE_NAME.admin],
  ['auditor', ROLE_NAME.auditor],
  ['_view', '조회만'],
];

/** 칸 하나 — 없음(‘—’) · 결재 두 배지(사전 전체 + 모델 담당, R-22) · 배지 하나(전체 · 담당 시스템 · 조회 범위) */
export type PermCell = { kind: 'none' } | { kind: 'appr' } | { kind: 'one'; text: '전체' | '담당 시스템' | '조회 범위'; tip?: string };

/** 조회 범위 배지 툴팁 */
export const VIEW_TIP = '내부는 기관 전체 · 외주 · 감리는 담당 시스템만';

/**
 * 감리 감사 로그 ‘조회 범위’ 배지 툴팁(F-1435 · TP4105-R101) — 감리 감사 범위는 시스템만이 아니라 기록 유형으로 거른다
 * (rules AUDITOR_ACT_RULES_R + 승인 완료된 결재 문서(D-144 ⑤ — 반려 · 회수로 끝난 문서는 빠짐) — 서버 audit-log.service와 같은 판정, 15-rbac §50). 기관 관리 기록(설정 · 계정)은 빠진다.
 */
export const AUDIT_VIEW_TIP = '감리는 기관 관리 기록(설정 · 계정)을 빼고 조회 범위 안의 내려받기 · 공표 · 사전 반영 · 영구 삭제 · 승인 완료된 결재 문서 기록만';

/** 역할 열 하나만 가진 사용 중 계정 — 기한 · 임시 비밀번호 없음(칸은 역할만의 판정) */
const colActor = (col: Role): Actor => ({ id: `_col_${col}`, name: col, roles: [col], systems: [], status: 'active' });
const colCtx = (a: Actor): RulesCtx => ({ today: '', org: { finalDict: true, finalModel: {} }, users: [a], systemOfArea: () => null });

export function permCell(p: Perm, col: PermCol): PermCell {
  if (col === '_view') return p.roles.includes('*') ? { kind: 'one', text: p.scope === 'view' ? '조회 범위' : '전체' } : { kind: 'none' };
  if (!p.roles.includes('*') && !p.roles.includes(col)) return { kind: 'none' };
  // 감사 로그 — 감리 단독의 좁은 범위는 PERMS scope가 아니라 rules auditScopeOf가 정한다(서버 목록 거르기와 같은 판정, 15-rbac §50 · TP4105-03 · T-P4-201)
  if (p.id === 'audit.view') {
    const a = colActor(col);
    if (auditScopeOf(colCtx(a), a).kind === 'auditor') return { kind: 'one', text: '조회 범위', tip: AUDIT_VIEW_TIP };
  }
  // 결재 줄 중 담당 시스템 범위 — 사전 신청은 기관 전체, 모델 확정은 담당 시스템(두 배지)
  if (p.id.startsWith('appr.') && p.scope === 'sys') return { kind: 'appr' };
  if (p.scope === 'view') return { kind: 'one', text: col === 'modeler' && p.id === 'out.export' ? '담당 시스템' : '조회 범위' };
  if (p.scope === 'sys' && !(p.adminAll && col === 'admin')) return { kind: 'one', text: '담당 시스템' };
  return { kind: 'one', text: '전체' };
}

/**
 * 참고 칸 — 목업 PERMS(app.js 81 ~ 112줄)의 note가 계약 PERMS note보다 자세한 줄(회수 · 영역 관리 · 내보내기 · 감리 등).
 * 표시 글만 덮고 권한 판정에는 쓰지 않는다. 계약 PERMS note로 옮기면 지운다(후속 — packages/rules).
 */
const MOCK_NOTE: Readonly<Partial<Record<Perm['id'], string>>> = {
  'model.view': '계정의 조회 범위대로 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 (R-11)',
  'area.create': 'DA는 주제 영역 체계를 먼저 잡는다 (R-19)',
  'area.info': '결재 없이 감사 로그 (25)',
  'area.manage': '결재 중인 영역은 회수 뒤 (25)',
  'model.submit': '회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA',
  'out.export': '모델러는 담당 시스템 · 내려받을 때마다 감사 로그 · 개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만, 사유 (R-14)',
  'dbcat.view': '계정의 조회 범위대로 · 구조 정보만 (사용자 승인 2026-12-01, 고객 피드백 FB-8)',
  'dbcat.collect': 'DA · Admin · 그 시스템 담당 모델러 (CAT-4)',
  'dbcat.source': '접속 정보(C4)도 Admin만',
  'dict.purge': 'Admin은 표준 내용을 바꾸지 않는다 (R-04)',
  'dict.group': '결재 없이 기록 · 감사 로그. 분류는 신청',
  'dict.common': '반영은 일반 품의(DA → 최종 승인)',
  'excel.viewall': '나머지는 자기 묶음만',
  'type.std': '결재 없이 바로 — 영향 확인 · 감사 로그 · 되돌리기 (27)',
  'type.add': '공통 또는 시스템 전용 · 축약명 2~3자',
  'type.map': '담당 시스템만 · 시스템을 등록하면 기본 매핑이 자동으로 생긴다',
  'type.request': '등록은 DA',
  'appr.biz': '할당된 업무 영역의 모델 확정 문서만 — 할당 밖 영역은 수정만, 승인 불가(FB-7a) · 신청자 · DA 승인자는 할 수 없음',
  'appr.final': '사전 신청은 기관 전체, 모델 확정은 담당 시스템만 · 신청자 · 1단계 승인자 · 업무 검토 승인자는 최종 승인할 수 없다',
  'appr.viewall': '결재 중 문서는 신청자 · 결재선만 · 감리는 조회 범위 안 · 나머지는 자기 신청 · 참조 문서만',
  'admin.confirm': '신청자 · 역할을 받는 사람은 확인할 수 없다 · 7일 지나면 자동 취소 (R-01 · R-03)',
  'audit.view': '감리는 기관 관리 기록(설정 · 계정) 빼고 조회 범위 안 (R-12 · R-15)',
  settings: '느슨해지는 결재 정책은 기관 담당자 확인 뒤 적용 (R-01)',
  'rules.edit': '표준 사전 › 검수 기준 — 모두 조회 (R-19)',
  users: '자기 역할 · 상태는 바꿀 수 없다 · DA · 기관 담당자 · Admin · 감리 부여는 기관 담당자 확인 (R-03)',
};

export const permNote = (p: Perm): string => MOCK_NOTE[p.id] ?? p.note ?? '';
