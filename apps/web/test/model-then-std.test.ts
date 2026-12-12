// [BH-model-491] 주소에 &then=std — 모델 화면이 (넘겨받은 결과를 반영 · 저장한 뒤) 곧바로 표준 맞추기(f=todo)로 넘어가는 판정.
// 목업 model.html 2785 · 3407: thenStd && !SNAP && !saveFailed && !revConflict → go(stdUrl()). 넘겨받기(dbm-apply)는 제외 행(D-070)이라 반영할 결과는 없다.
import { describe, expect, it } from 'vitest';
import { thenStdStep, wantsThenStd } from '../src/pages/model/thenStd';

const base = { snap: false, conn: 'online' as const, save: 'ok' as const, unsaved: 0, lock: null, verState: 'work' as const, canEdit: true };

describe('thenStdStep', () => {
  it('[BH-model-491] 주소 읽기 — then=std일 때만', () => {
    expect(wantsThenStd('?area=a1&then=std')).toBe(true);
    expect(wantsThenStd('?area=a1')).toBe(false);
    expect(wantsThenStd('?area=a1&then=ddl')).toBe(false);
  });
  it('[BH-model-491] 서버 저장이 확인된 작업본 → 넘어감(저장할 것이 없어도)', () => {
    expect(thenStdStep(base)).toBe('go');
    expect(thenStdStep({ ...base, save: 'idle' })).toBe('go');
  });
  it('[BH-model-491] 연결 중 · 저장 중 · 미저장 편집 → 기다림', () => {
    expect(thenStdStep({ ...base, conn: 'connecting' })).toBe('wait');
    expect(thenStdStep({ ...base, save: 'run' })).toBe('wait');
    expect(thenStdStep({ ...base, unsaved: 1 })).toBe('wait');
  });
  it('[BH-model-491] 사본 · 저장 실패 · 다른 탭 충돌(잠김) · 연결 끊김(보관) → 넘어가지 않고 모델 화면에 남음', () => {
    expect(thenStdStep({ ...base, snap: true })).toBe('stay');
    expect(thenStdStep({ ...base, save: 'err' })).toBe('stay');
    expect(thenStdStep({ ...base, save: 'kept' })).toBe('stay');
    expect(thenStdStep({ ...base, lock: 'stale-tab' })).toBe('stay');
    expect(thenStdStep({ ...base, conn: 'offline' })).toBe('stay');
  });
  it('[BH-model-491] 편집 가능한 작업본에만 — ?snap= 없이 연 검토 중 · 확정 버전 · 사용 중지 영역 · 편집 권한 없음 → 모델 화면에 남음(G6F3-01)', () => {
    // 버전 상태(검토 중 · 확정 · 사용 중지)는 연결 · 저장을 기다리지 않고 곧바로 남음
    expect(thenStdStep({ ...base, verState: 'review' })).toBe('stay');
    expect(thenStdStep({ ...base, verState: 'confirmed' })).toBe('stay');
    expect(thenStdStep({ ...base, verState: 'review', conn: 'connecting' })).toBe('stay');
    expect(thenStdStep({ ...base, verState: 'off', save: 'idle' })).toBe('stay');
    // 작업본이어도 편집 권한이 없으면(역할 없음 · 담당 밖 · 포트 조회 전용) 남음
    expect(thenStdStep({ ...base, canEdit: false })).toBe('stay');
    // 권한 판정은 연결 · 저장 확인 뒤 — 기다리는 중에는 기다림
    expect(thenStdStep({ ...base, canEdit: false, conn: 'connecting' })).toBe('wait');
  });
});
