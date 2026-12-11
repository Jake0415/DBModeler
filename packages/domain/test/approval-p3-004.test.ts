import { describe, expect, it } from 'vitest';
import {
  APPR_EFFECTS,
  APPR_HIST_ACTS,
  APPR_UNDO_ACTS,
  APPR_UNDO_DENY_ERROR,
  APPR_UNDO_DENY_REASONS,
  APPR_UNDO_MSG,
  APPR_UNDO_WINDOW_SEC,
  CLIENT_AUDIT_EVENTS,
  CLIENT_AUDIT_RATE,
  ERROR_CODES,
  apprActLabel,
  clientAuditRow,
  erdImageFileName,
  isApprPartAct,
  type DictApplyImpact,
} from '../src/index.js';

// T-P3-004 결재 · 감사 계약 보강 — 처리 [실행 취소](BH-approvals-131 · 132) · 클라이언트 사건 감사(F-642) · 반영 영향(F-366)
describe('결재 처리 [실행 취소] 계약(F-690 · F-358)', () => {
  it('[BH-approvals-131] 실행 취소는 대기함의 승인 · 반려만(목업 approvals.html 948줄 kind approve · reject)', () => {
    expect(APPR_UNDO_ACTS).toEqual(['approve', 'reject']);
  });

  it('[BH-approvals-132] 이력 act undo — 이력 표에 있고 결재 참여로 세지 않으며 문구에 ‘취소’가 들어간다(단계 승인 찾기에서 빠짐)', () => {
    expect(APPR_HIST_ACTS).toContain('undo');
    expect(isApprPartAct('undo')).toBe(false);
    expect(apprActLabel('da', 'undo')).toBe('실행 취소');
    expect(apprActLabel('da', 'undo')).toMatch(/취소/);
  });

  it('[BH-approvals-132] 되돌릴 때의 부수 효과 이름 — 최종 단계 떼기 · 예약 다시 잡기 · 모델 버전 review로', () => {
    expect(APPR_EFFECTS).toEqual(expect.arrayContaining(['line.detach_final', 'reservations.restore', 'model.version_review', 'items.restore', 'reservations.restore_items']));
  });

  it('[BH-approvals-132] 거부 이유 → 오류 코드 · 문구(목업 832 · 834줄 글자 그대로)', () => {
    expect([...APPR_UNDO_DENY_REASONS]).toEqual(['UNDO_NONE', 'UNDO_NOT_DECIDER', 'UNDO_FORBIDDEN', 'UNDO_LATER', 'UNDO_CHANGED', 'UNDO_EXPIRED', 'UNDO_APPLIED']);
    for (const r of APPR_UNDO_DENY_REASONS) {
      expect(ERROR_CODES).toContain(APPR_UNDO_DENY_ERROR[r]);
      expect(APPR_UNDO_MSG[r].length).toBeGreaterThan(0);
    }
    expect(APPR_UNDO_MSG.UNDO_LATER).toBe('이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다');
    expect(APPR_UNDO_MSG.UNDO_CHANGED).toBe('그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다');
    expect(APPR_UNDO_DENY_ERROR.UNDO_NOT_DECIDER).toBe('FORBIDDEN');
    expect(APPR_UNDO_DENY_ERROR.UNDO_FORBIDDEN).toBe('FORBIDDEN');
    expect(APPR_UNDO_DENY_ERROR.UNDO_CHANGED).toBe('CONFLICT_STALE_REVISION');
    expect(APPR_UNDO_DENY_ERROR.UNDO_LATER).toBe('CONFLICT_STATE');
  });

  it('[BH-approvals-132] 되돌릴 수 있는 시간 — 결정 뒤 5분', () => {
    expect(APPR_UNDO_WINDOW_SEC).toBe(300);
  });
});

describe('클라이언트 사건 감사(F-642 · BH-model-504)', () => {
  it('[F-642] 허용 사건 목록 · 권한 · 횟수 제한', () => {
    expect(Object.keys(CLIENT_AUDIT_EVENTS)).toEqual(['model.discard_leave', 'model.erd_export', 'import.template_download']);
    expect(CLIENT_AUDIT_EVENTS['model.discard_leave'].perm).toBe('model.edit');
    expect(CLIENT_AUDIT_RATE).toEqual({ max: 30, perSec: 60 });
  });

  it('[R-14] ERD 그림 내보내기(T-P3-033) — out.export · act ‘내려받기 — ERD’ · 파일 이름은 목업 expBase 규칙(model.html 2692줄) · why ‘<시스템> · <범위>’', () => {
    expect(CLIENT_AUDIT_EVENTS['model.erd_export']).toEqual({ perm: 'out.export', act: '내려받기 — ERD' });
    expect(clientAuditRow('model.erd_export', { sys: '통합ERP', model: '인사 · 급여 관리', scope: 'view', format: 'png', mode: 'logical' })).toEqual({
      act: '내려받기 — ERD',
      target: '통합ERP_인사_급여_관리_논리_ERD.png',
      why: '통합ERP · 보이는 영역',
    });
    expect(clientAuditRow('model.erd_export', { sys: '통합ERP', model: '인사', scope: 'area', format: 'pdf', mode: 'all' })).toMatchObject({ target: '통합ERP_인사_논리물리통합_ERD.pdf', why: '통합ERP · 전체' });
    // 경로 문자는 _ (산출물 파일 이름 규칙과 같다)
    expect(erdImageFileName({ sys: 'A/B', model: 'C\\D', mode: 'physical', format: 'svg' })).toBe('A_B_C_D_물리_ERD.svg');
  });

  it('[BH-model-504] 버리고 이동 감사 행 — 목업 model.html 2267줄 act · target · why 그대로', () => {
    expect(clientAuditRow('model.discard_leave', { sys: 'ERP', model: '인사', ver: 3, unsaved: 2, keepWhy: '' })).toEqual({
      act: '저장 안 된 편집 버리고 이동',
      target: 'ERP · 인사 v3',
      why: '편집 2건 · 서버 미저장',
    });
    // 편집 0건이 와도 1건으로(목업 Math.max(unsaved, 1)) · 남긴 이유가 있으면 그것
    expect(clientAuditRow('model.discard_leave', { sys: 'ERP', model: '인사', ver: 3, unsaved: 0, keepWhy: '연결 끊김' }).why).toBe('편집 1건 · 연결 끊김');
  });
});

describe('반영 영향(F-366 — MD-11)', () => {
  it('[F-366] DictApplyImpact 칸 — 항목 키 · 종류 · 항목 ID · 이름 · 기대는 수 · 이름들', () => {
    const x: DictApplyImpact = { key: 'b1', kind: 'word', itemId: 'W1', name: '고객', dependents: 2, names: ['고객번호', '고객명'] };
    expect(Object.keys(x)).toEqual(['key', 'kind', 'itemId', 'name', 'dependents', 'names']);
  });
});
