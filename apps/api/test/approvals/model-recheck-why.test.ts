// F-841 · F-1222 — 모델 문서 재검사 실패 이력 사유(목업 approvals.html 895 ~ 896줄). 나눔은 검증 결과의 묶음(grp) — key(엔터티.속성 이름)가 아니다
import { describe, expect, it } from 'vitest';
import type { ModelCheckItem } from '@neodb/domain';
import { modelRecheckWhy } from '../../src/approvals/approvals.service.js';
import { recheckProblemsOf } from '../../src/approvals/model-effects.js';

const item = (grp: ModelCheckItem['grp'], code: string, en: string, a: string | null, lvl: ModelCheckItem['lvl'] = 'block'): ModelCheckItem => ({ grp, code, lvl, e: 'e1', en, a, ai: a ? 'a1' : null, msg: code });
const why = (...items: ModelCheckItem[]) => modelRecheckWhy(recheckProblemsOf(items));
describe('modelRecheckWhy', () => {
  it('[BH-approvals-114] 미준수와 논리 · 물리 미동기화를 나눠 세고 없는 쪽은 뺀다', () => {
    expect(why(item('std', 'x', '부서', '부서명'), item('struct', 'noPk', '부서', null))).toBe('제출 모델 미준수 2건');
    expect(why(item('sync', 'syncPend', '부서', '부서명'), item('sync', 'syncPend', '직원', null))).toBe('제출 모델 논리 · 물리 미동기화 2건');
    expect(why(item('std', 'x', '부서', null), item('sync', 'syncPend', '부서', '부서명'), item('name', 'entDef', '직원', null))).toBe('제출 모델 미준수 2건 · 논리 · 물리 미동기화 1건');
  });
  it('[BH-approvals-114] 이름에 sync가 든 엔터티 · 속성의 미준수는 미동기화로 세지 않는다(F-1222)', () => {
    expect(why(item('std', 'x', 'SyncLog', 'sync_id'), item('struct', 'noPk', 'SYNC', null))).toBe('제출 모델 미준수 2건');
    expect(why(item('struct', 'noPk', 'SyncLog', null), item('sync', 'syncPend', '부서', '부서명'))).toBe('제출 모델 미준수 1건 · 논리 · 물리 미동기화 1건');
  });
  it('묶음이 없는 문제(사본 없음 · 사전 못 읽음)는 미준수로, 경고는 문제에 넣지 않는다', () => {
    expect(modelRecheckWhy([{ key: 'std', message: 'x' }])).toBe('제출 모델 미준수 1건');
    expect(recheckProblemsOf([item('std', 'x', '부서', null, 'warn'), item('sync', 'syncPend', '', null)])).toEqual([{ key: 'sync', message: 'syncPend', grp: 'sync' }]);
  });
});
