import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { APPR_ACTS, apprActLabel, type ApprHistAct, type Step } from '@neodb/domain';
import {
  ACT_KIND,
  APPR_APPROVE_AUDIT_ACTS,
  APPR_AUDIT_ACTS,
  AUDIT_LIST_KINDS,
  auditActStep,
  auditDocCompletes,
  auditKindsOf,
  auditPurgeOf,
  kindOfAct,
  type AuditKindInput,
} from '../../src/audit/kinds.js';
import { SELF_APPROVE_AUDIT, UNDO_AUDIT_ACT, recheckFailAudit } from '../../src/approvals/approvals.service.js';
import { changedKeys } from '../../src/audit/audit-log.service.js';
import { SUBMIT_ACT } from '../../src/model-versions/model-versions.service.js';
import { adminDecisionAudit } from '../../src/org/admin-requests.service.js';
import { ADMIN_REQUEST_EXPIRED_AUDIT_ACT, adminRequestAudit } from '../../src/org/org-store.js';

// T-P4-APL — 감사 종류 표(F-1449 · F-1451)와 목록 행 꼬리 자료(F-1450).
// 목업 docs/ux/mockups/audit.html 53 ~ 54줄(결재 이력 행 f = 'appr' + self · model · dict) · 61줄 F2(감사 기록 종류) · 63줄(영구 삭제 꼬리).

/** 목업 audit.html 61줄 F2 그대로 — 감사 기록(결재 이력 · 공표 · 영구 삭제 밖)의 종류 */
const F2 = (a: string) => (/역할|계정|사용자|인증|비밀번호|잠금/.test(a) ? 'role' : /설정|검수 기준/.test(a) ? 'set' : /후보/.test(a) ? 'dict' : 'set');

const steps: Step[] = ['da', 'biz', 'final'];
/** 서버가 결재 감사에 쓰는 act 전부 — 이력 문구(apprActLabel) · 신청 · 자기 승인 · 실행 취소 · 재검사 실패 · 모델 확정 신청 */
const serverApprActs = (): string[] => {
  const acts = new Set<string>(['신청', SELF_APPROVE_AUDIT, UNDO_AUDIT_ACT, '재검사 실패', SUBMIT_ACT]);
  for (const s of steps) for (const a of ['approve', 'reject', 'reject_items', 'withdraw', 'comment', 'biz_unassigned', 'final_unassigned'] as ApprHistAct[]) acts.add(apprActLabel(s, a));
  return [...acts];
};
const row = (act: string, o: Partial<AuditKindInput> = {}): AuditKindInput => ({ act, doc: null, before: null, after: null, ...o });
const dictDoc = (step: Step) => ({ id: 'REQ-1', type: 'dict' as const, step });
const modelDoc = (step: Step) => ({ id: 'REQ-2', type: 'model' as const, step });

describe('[F-1449] 결재 이력 act → 결재(appr) 칩 — 감사 종류 표 한 곳(kinds.ts)', () => {
  it('[BH-audit-012] 서버가 쓰는 결재 감사 act(신청 · DA/업무 검토/최종 승인 · 반려 · 항목 반려 · 회수 · 의견 · 실행 취소 · 재검사 실패 · 담당자 없음)는 모두 종류가 있다', () => {
    for (const a of serverApprActs()) {
      expect(APPR_AUDIT_ACTS, a).toContain(a);
      expect(kindOfAct(a), a).toBe(a === SELF_APPROVE_AUDIT ? 'self' : 'appr');
    }
    for (const a of ['신청', 'DA 승인', '업무 담당자 승인', '업무 검토 승인', '기관 담당자 승인', '최종 승인', '반려', '항목 반려', '회수', '의견']) expect(kindOfAct(a), a).toBe('appr');
    // 반려 문구가 바뀌기 전(F-1439)에 쌓인 감사 행도 결재 칩에 남는다(‘로그인 잠김’과 같은 옛 기록)
    for (const a of ['DA 반려', '업무 검토 반려', '최종 반려']) expect(auditKindsOf(row(a)), a).toEqual(['appr']);
    // 결재 행위(APPR_ACTS) 이력 문구는 단계마다 빠짐없이 — recheck_fail 감사 act는 ‘재검사 실패’(이력 문구와 다름)
    for (const s of steps) for (const a of APPR_ACTS) if (a !== 'recheck_fail') expect(kindOfAct(apprActLabel(s, a)), `${s} ${a}`).toBe('appr');
  });

  it('[BH-audit-012] 자기 승인 = 자기 승인(self) 칩이 첫 종류, 결재(appr) 칩에도 든다(목업 f ‘appr self’)', () => {
    expect(auditKindsOf(row(SELF_APPROVE_AUDIT, { doc: dictDoc('final'), after: { step: 'final' } }))).toEqual(['self', 'appr']);
    expect(kindOfAct(SELF_APPROVE_AUDIT)).toBe('self');
  });

  it('[BH-audit-012] 모델 확정(model) 칩 — 모델 문서의 최종 단계 이력 · ‘확정’이 든 act(목업 53줄 h.step === final || /확정/)', () => {
    expect(auditKindsOf(row('최종 승인', { doc: modelDoc('done'), before: { step: 'final' }, after: { step: 'done' } }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row('반려', { doc: modelDoc('rejected'), before: { step: 'final' }, after: { step: 'rejected' } }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row('의견', { doc: modelDoc('final'), after: { step: 'final' } }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row(SUBMIT_ACT, { doc: modelDoc('da') }))).toEqual(['appr', 'model']);
    // DA 단계 승인 · 사전 문서 최종 단계는 모델 칩이 아니다
    expect(auditKindsOf(row('DA 승인', { doc: modelDoc('final'), before: { step: 'da' }, after: { step: 'final' } }))).toEqual(['appr']);
    expect(auditKindsOf(row('반려', { doc: dictDoc('rejected'), before: { step: 'final' }, after: { step: 'rejected' } }))).toEqual(['appr']);
  });

  it('[BH-audit-012] 사전 반영(dict) 칩 — 사전 문서를 승인 완료로 끝낸 승인(지금도 완료) · 자기 승인으로 끝내면 세 칩', () => {
    expect(auditKindsOf(row('최종 승인', { doc: dictDoc('done'), before: { step: 'final' }, after: { step: 'done' } }))).toEqual(['appr', 'dict']);
    expect(auditKindsOf(row('DA 승인', { doc: dictDoc('done'), before: { step: 'da' }, after: { step: 'done' } }))).toEqual(['appr', 'dict']);
    expect(auditKindsOf(row(SELF_APPROVE_AUDIT, { doc: dictDoc('done'), before: { step: 'da' }, after: { step: 'done' } }))).toEqual(['self', 'appr', 'dict']);
    // 끝내지 않은 승인 · 지금은 완료가 아닌 문서(실행 취소로 되돌아감) · 반려는 사전 반영이 아니다
    expect(auditKindsOf(row('DA 승인', { doc: dictDoc('done'), before: { step: 'da' }, after: { step: 'final' } }))).toEqual(['appr']);
    expect(auditKindsOf(row('최종 승인', { doc: dictDoc('final'), before: { step: 'final' }, after: { step: 'done' } }))).toEqual(['appr']);
    expect(auditKindsOf(row('최종 승인 담당자 없음 — 담당 지정 필요', { doc: dictDoc('done'), after: { step: 'done' } }))).toEqual(['appr']);
    // 결재 문서가 아닌 기록은 이 규칙과 무관 — 표 그대로
    expect(auditKindsOf(row('사전 공표'))).toEqual(['dict']);
    expect(auditKindsOf(row('새로 생긴 기록'))).toEqual([]);
  });

  it('[F-1450][BH-audit-005] 완료 꼬리(· 확정본 · 사전 반영) — 문서를 승인 완료로 끝낸 결정 행이고 문서가 지금도 완료일 때만', () => {
    expect(auditDocCompletes(row('최종 승인', { doc: modelDoc('done'), before: { step: 'final' }, after: { step: 'done' } }))).toBe(true);
    expect(auditDocCompletes(row(SELF_APPROVE_AUDIT, { doc: dictDoc('done'), after: { step: 'done' } }))).toBe(true);
    expect(auditDocCompletes(row('DA 승인', { doc: dictDoc('done'), after: { step: 'final' } }))).toBe(false);
    expect(auditDocCompletes(row('최종 승인', { doc: dictDoc('final'), after: { step: 'done' } }))).toBe(false);
    expect(auditDocCompletes(row('의견', { doc: dictDoc('done'), after: { step: 'done' } }))).toBe(false);
    expect(auditDocCompletes(row('최종 승인', { after: { step: 'done' } }))).toBe(false);
  });
});

describe('[F-1451] 관리 변경 요청 감사 문구 — 목업 F2(역할이 들면 역할·권한, 그 밖 설정)', () => {
  const profile = { kind: 'profile', no: 'AR-1', title: '이름 · 부서', target: 'tmod', why: '오타', before: { name: '가', org: '나' }, after: { name: '다', org: '나' } };
  const role = { ...profile, kind: 'role_change', title: '역할 추가 — DA', before: null, after: { want: 'role', role: 'da' } };
  const loosen = { ...profile, kind: 'policy_loosen', title: '사전 최종 승인 끄기', before: null, after: null };
  const acts = [
    adminRequestAudit(profile).act, adminRequestAudit(role).act, adminRequestAudit(loosen).act, ADMIN_REQUEST_EXPIRED_AUDIT_ACT,
    ...(['ok', 'no', 'withdrawn', 'stale'] as const).flatMap((to) => [profile, role, loosen].map((r) => adminDecisionAudit(r, to, '사유', '가').act)),
  ];

  it('만들기 · 결정 · 취소 · 자동 취소 act가 모두 종류 표에 있고, 종류 = 목업 F2', () => {
    expect(acts).toEqual(expect.arrayContaining(['이름 · 부서 수정 요청', '역할 · 담당 변경 요청', '관리 변경 확인 요청']));
    for (const a of acts) {
      expect(Object.hasOwn(ACT_KIND, a), a).toBe(true);
      expect(kindOfAct(a), a).toBe(F2(a));
    }
    expect(kindOfAct('이름 · 부서 수정 요청')).toBe('set');
    expect(kindOfAct('역할 · 담당 변경 요청')).toBe('role');
    expect(kindOfAct('관리 변경 확인 요청')).toBe('set');
  });

  it('표의 종류는 모두 목업 칩 값', () => {
    for (const k of Object.values(ACT_KIND)) expect(AUDIT_LIST_KINDS).toContain(k);
  });
});

describe('[F-1450][BH-audit-008] 영구 삭제 꼬리 — ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 자료(감사 before)', () => {
  it('영구 삭제 행만 — 항목 종류 코드 · 이름 · 근거 신청 번호(없으면 null)', () => {
    expect(auditPurgeOf(row('영구 삭제', { before: { kind: 'term', id: 'T1', name: '고객번호', ver: 2, docId: 'REQ-2026-0005' } }))).toEqual({ itemKind: 'term', itemKindName: '용어', docId: 'REQ-2026-0005' });
    expect(auditPurgeOf(row('영구 삭제', { before: { kind: 'word', id: 'W1', name: '고객', ver: 1, docId: null } }))).toEqual({ itemKind: 'word', itemKindName: '단어', docId: null });
    expect(auditPurgeOf(row('영구 삭제', { before: { kind: '이상한', docId: 7 } }))).toEqual({ itemKind: null, itemKindName: null, docId: null });
    expect(auditPurgeOf(row('영구 삭제'))).toEqual({ itemKind: null, itemKindName: null, docId: null });
    expect(auditPurgeOf(row('사전 공표', { before: { kind: 'term', docId: 'REQ-1' } }))).toBeNull();
  });
});

describe('[T-P4-APL 수정 1] 공통표준 일괄 반영 완료 꼬리(TP4APL-01) · 감사 행위 단계(TP4APL-02)', () => {
  const cmn = (step: Step, rev: number) => ({ id: 'REQ-C', type: 'dict' as const, step, rev });
  const queued = (o: Partial<AuditKindInput>) => row('최종 승인', { before: { step: 'final', rev: 4 }, after: { step: 'final', rev: 5, apply: 'queued', run: 2 }, ...o });

  it('[TP4APL-01][BH-audit-005] 마지막 승인이 반영 대기(apply: queued)면 worker가 문서를 완료(단계 done · rev 그대로)한 뒤에만 사전 반영', () => {
    // 반영 전 — 문서는 아직 최종 단계
    expect(auditDocCompletes(queued({ doc: cmn('final', 5) }))).toBe(false);
    expect(auditKindsOf(queued({ doc: cmn('final', 5) }))).toEqual(['appr']);
    // 반영 끝 — worker가 같은 rev로 done
    expect(auditDocCompletes(queued({ doc: cmn('done', 5) }))).toBe(true);
    expect(auditKindsOf(queued({ doc: cmn('done', 5) }))).toEqual(['appr', 'dict']);
    expect(auditKindsOf(row(SELF_APPROVE_AUDIT, { doc: cmn('done', 5), before: { step: 'da', rev: 4 }, after: { step: 'da', rev: 5, apply: 'queued', run: 1, self: true } }))).toEqual(['self', 'appr', 'dict']);
    // 반영 실패 뒤 다시 승인해 끝난 문서 — 앞선(실패한 회차) 대기 승인은 마지막 승인이 아니다
    expect(auditDocCompletes(queued({ doc: cmn('done', 7), after: { step: 'final', rev: 5, apply: 'queued', run: 1 } }))).toBe(false);
    // rev를 모르는 문서 자료 · 대기 표시 없는 중간 승인은 완료가 아니다
    expect(auditDocCompletes(queued({ doc: { id: 'REQ-C', type: 'dict', step: 'done' } }))).toBe(false);
    expect(auditDocCompletes(row('DA 승인', { doc: cmn('done', 5), before: { step: 'da', rev: 4 }, after: { step: 'final', rev: 5 } }))).toBe(false);
  });

  it('[TP4APL-02][BH-audit-012] 모델 확정 칩은 감사 행위가 일어난 단계로 — 최종 재검사 실패 포함 · DA 승인 실행 취소 제외', () => {
    // 재검사 실패 — 감사 before.step = 재검사한 단계
    expect(auditKindsOf(row('재검사 실패', { doc: modelDoc('final'), before: { step: 'final', rev: 3 } }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row('재검사 실패', { doc: modelDoc('da'), before: { step: 'da', rev: 1 } }))).toEqual(['appr']);
    // TP4APL-R01(BH-audit-004) — 서버가 쓰는 재검사 실패 감사 자료: 단계 · rev 그대로라 before = after, 바뀐 칸 없음 · 모델 확정 칩은 그대로
    const rfa = recheckFailAudit({ step: 'final', rev: '3' });
    expect(rfa).toEqual({ before: { step: 'final', rev: 3 }, after: { step: 'final', rev: 3 } });
    expect(changedKeys(rfa.before, rfa.after)).toEqual([]);
    expect(auditKindsOf(row('재검사 실패', { doc: modelDoc('final'), ...rfa }))).toEqual(['appr', 'model']);
    // 실행 취소 — 행위 단계 = 되돌린 결정의 단계(after.step). 취소 직전(before.step) · 지금 문서 단계가 final이어도 DA 승인 취소는 모델 확정이 아니다
    expect(auditKindsOf(row(UNDO_AUDIT_ACT, { doc: modelDoc('final'), before: { step: 'final', rev: 2 }, after: { step: 'da', rev: 3, undone: 'approve' } }))).toEqual(['appr']);
    expect(auditKindsOf(row(UNDO_AUDIT_ACT, { doc: modelDoc('final'), before: { step: 'done', rev: 4 }, after: { step: 'final', rev: 5, undone: 'approve' } }))).toEqual(['appr', 'model']);
    // 단계 기록이 없는 옛 행 — 행위 종류 표(최종 단계 문구)
    expect(auditKindsOf(row('최종 승인', { doc: modelDoc('done') }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row('최종 승인 담당자 없음 — 담당 지정 필요', { doc: modelDoc('final') }))).toEqual(['appr', 'model']);
    expect(auditKindsOf(row('DA 승인', { doc: modelDoc('final') }))).toEqual(['appr']);
    expect(auditKindsOf(row('재검사 실패', { doc: modelDoc('final') }))).toEqual(['appr']);
    expect(auditActStep(row(UNDO_AUDIT_ACT, { before: { step: 'final' }, after: { step: 'da' } }))).toBe('da');
    expect(auditActStep(row('업무 담당자 승인'))).toBe('biz'); // 지금 문구(F-1509 — 목업 STEP_ROLE.biz)
    expect(auditActStep(row('업무 검토 승인'))).toBe('biz'); // F-1509 전에 쌓인 감사 행(TP5001-01)
    expect(APPR_APPROVE_AUDIT_ACTS).toEqual(expect.arrayContaining(['업무 담당자 승인', '업무 검토 승인']));
    expect(auditActStep(row('반려'))).toBeNull();
  });
});
