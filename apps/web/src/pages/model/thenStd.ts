// &then=std(BH-model-491 — 목업 model.html 2785 · 3407): 모델 화면을 열고 서버 저장이 확인되면 곧바로 표준 맞추기(f=todo)로 넘어간다.
// 화면 사이 넘겨받기(dbm-apply)는 제외 행(D-070 · D-094 덧붙임 1)이라 반영할 결과는 없다 — 저장 상태만 확인한다.
import type { ConnState, LockReason, SaveKind } from './collabPort';

export const wantsThenStd = (search: string): boolean => new URLSearchParams(search).get('then') === 'std';

export interface ThenStdInput {
  /** 사본(?snap=)으로 열었나 */
  snap: boolean;
  conn: ConnState;
  save: SaveKind;
  unsaved: number;
  lock: LockReason | null;
  /** 이 문서의 버전 상태 — work = 작업본, review · confirmed = 검토 중 · 확정 버전(처음부터 조회 전용 세션), off = 사용 중지 영역 */
  verState: 'work' | 'review' | 'confirmed' | 'off';
  /** 편집 권한(editAccessOf → show) — 역할 · 담당 시스템 · 포트 조회 전용까지 본 값 */
  canEdit: boolean;
}

/**
 * go = 넘어감, wait = 저장 확인을 기다림, stay = 넘어가지 않고 모델 화면에 남음(이유는 저장 표시 · 잠김 띠가 보인다).
 * 목업: thenStd && !SNAP && !saveFailed && !revConflict → go(stdUrl()). BH-model-491은 편집 가능한 작업본에만 —
 * 검토 중 · 확정 버전 · 사용 중지 영역은 곧바로, 편집 권한 없음은 연결 · 저장 확인 뒤 남는다(G6F3-01).
 */
export function thenStdStep(s: ThenStdInput): 'go' | 'wait' | 'stay' {
  if (s.snap || s.verState !== 'work' || s.lock || s.save === 'err' || s.save === 'kept' || s.conn === 'offline') return 'stay';
  if (s.conn !== 'online' || s.save === 'run' || s.unsaved > 0) return 'wait';
  if (!s.canEdit) return 'stay';
  return 'go';
}
