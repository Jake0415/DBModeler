// 표준 맞추기 순수 규칙(SC-34) — 주소 풀기 · 돌아갈 주소 · 칩 · 할 일 · 기본 선택 · 처리 흐리게 · 일괄 줄 숫자 · 용어 신청 묶기(U-13) · was 비교 · 결과 문구 · 실패 해석.
import { describe, expect, it } from 'vitest';
import {
  actionDim,
  applyFlash,
  barSummary,
  chipCount,
  defaultChecked,
  firstAction,
  parseStdSearch,
  rowMatches,
  safeBack,
  excludedAll,
  staleInputs,
  stateFailure,
  termRequestItems,
  wasDiff,
} from '../../src/pages/standardize/rules';
import { ROWS, countsOf, row } from './stdServer';

describe('주소 매개변수', () => {
  it('[SC-34][BH-standardize-001] area · ver · f · e · a · from · imp · redo · back 를 푼다', () => {
    const s = parseStdSearch('?area=a1&ver=4&f=todo&e=E1&a=at1&from=import&imp=x-1&redo=REQ-1&back=%2Fmodel%3Farea%3Da1');
    expect(s).toEqual({ area: 'a1', ver: 4, f: 'todo', e: 'E1', a: 'at1', from: 'import', imp: 'x-1', redo: 'REQ-1', back: '/model?area=a1' });
  });
  it('[BH-standardize-022] f는 칩 값과 글자로 비교 — 모르는 값 · 이상한 ver는 버림, 목업 apply = 사전에 있음', () => {
    expect(parseStdSearch('?area=a1&f=apply').f).toBe('okapply');
    expect(parseStdSearch('?area=a1&f=zz&ver=-1').f).toBe('');
    expect(parseStdSearch('?area=a1&ver=x').ver).toBeNull();
    expect(parseStdSearch('').area).toBeNull();
  });
  it('[BH-standardize-051] back은 같은 출처 경로만 — //밖 · 스킴 · 역슬래시는 버림', () => {
    expect(safeBack('/model?area=a1&focus=E1')).toBe('/model?area=a1&focus=E1');
    expect(safeBack('//evil.example/x')).toBeNull();
    expect(safeBack('https://evil.example')).toBeNull();
    expect(safeBack('/\\evil')).toBeNull();
    expect(safeBack(null)).toBeNull();
  });
});

describe('칩 · 할 일 · 선택', () => {
  const c = countsOf(ROWS);
  it('[BH-standardize-018] 칩 수는 서버 head.counts — 전체 = total, 할 일 = todo', () => {
    expect(chipCount(c, '')).toBe(8);
    expect(chipCount(c, 'todo')).toBe(c.todo);
    expect(chipCount(c, 'okapply')).toBe(2);
  });
  it('[BH-standardize-018] 할 일 = 사전에 있음 · 조합 가능 · 미등록 · 검수 위반(신청 중 제외)', () => {
    const todo = ROWS.filter((r) => rowMatches(r, 'todo')).map((r) => r.st);
    expect(todo).toEqual(['comb', 'okapply', 'okapply', 'unreg', 'rule']);
    expect(ROWS.filter((r) => rowMatches(r, 'req')).length).toBe(1);
    expect(ROWS.filter((r) => rowMatches(r, '')).length).toBe(8);
  });
  it('[BH-standardize-016] 기본 체크 = 사전에 있음 · 맞출 수 있는 신청 중만(조합 가능은 아님)', () => {
    expect(ROWS.filter(defaultChecked).map((r) => r.itemId)).toEqual(['at1', 'at2', 'at7']);
  });
  it('[BH-standardize-015] 처리 기본값 = 서버 actions 중 흐리지 않은 첫 것', () => {
    expect(firstAction(ROWS[1]!, true)).toBe('apply_term');
    expect(firstAction(ROWS[3]!, true)).toBe('keep_ex');
    expect(firstAction(ROWS[0]!, false)).toBe('keep_ex');
    expect(firstAction(row({ itemId: 'x', actions: [] }), true)).toBeNull();
  });
  it('[SC-34] 후보 등록 · 선행 승인 대기는 흐리게 + 이유, dict.request 없으면 용어 신청 흐리게', () => {
    expect(actionDim('cand_register', true)).toBe('후보 등록은 준비 중입니다');
    expect(actionDim('wait_prior', true)).toBe('후보 등록은 준비 중입니다');
    expect(actionDim('request_term', false)).toBe('용어 신청 권한이 없습니다');
    expect(actionDim('decompose_request', false)).toBe('용어 신청 권한이 없습니다');
    expect(actionDim('request_term', true)).toBeNull();
    expect(actionDim('apply_term', false)).toBeNull();
  });
});

describe('일괄 줄 숫자(목업 352줄)', () => {
  it('[BH-standardize-024][BH-standardize-025] 모델 변경 · 결재 신청 · 후보 · 남는 미준수 · 물리명', () => {
    const picks = new Map([
      ['at1', { action: 'apply_term' as const }],
      ['E2', { action: 'request_term' as const }],
      ['at3', { action: 'cand_register' as const }],
      ['at4', { action: 'keep_ex' as const, why: '외부' }],
    ]);
    const s = barSummary(ROWS, picks);
    expect(s).toEqual({ n: 4, mod: 3, req: 1, cand: 1, left: 2, phys: 1 });
  });
  it('[BH-standardize-025] 선택이 없으면 모두 0 · 남는 미준수 = 할 일 행 수', () => {
    expect(barSummary(ROWS, new Map())).toEqual({ n: 0, mod: 0, req: 0, cand: 0, left: 5, phys: 0 });
  });
});

describe('용어 신청 묶기(U-13)', () => {
  it('[BH-standardize-042] 같은 이름 + 약어는 한 번 — 키 · 종류 · 약어 · 도메인', () => {
    const a = { kind: 'entity' as const, name: '배송기본', phys: 'DLV_M', domainId: null };
    const r = termRequestItems([a, { ...a }, { kind: 'attr', name: '주문상세', phys: 'ORD_D', domainId: 'D-1' }]);
    expect(r.blank).toBe(0);
    expect(r.noDom).toEqual([]);
    expect(r.items).toEqual([
      { key: 't1', kind: 'entity-term', op: 'add', name: '배송기본', abbr: 'DLV_M' },
      { key: 't2', kind: 'term', op: 'add', name: '주문상세', abbr: 'ORD_D', dom: 'D-1' },
    ]);
  });
  it('[BH-standardize-042] 이름 · 약어가 비었거나 ‘—’면 blank로 센다', () => {
    expect(termRequestItems([{ kind: 'entity', name: '—', phys: 'X', domainId: null }, { kind: 'entity', name: 'A', phys: ' ', domainId: null }]).blank).toBe(2);
  });
  it('[TP2504-02] 속성 용어는 도메인 필수 — 비면 noDom(이름)으로 빼고 항목을 만들지 않음 · 엔터티 용어는 도메인 없음', () => {
    const r = termRequestItems([{ kind: 'attr', name: '고객메모', phys: 'CUST_MEMO', domainId: null }, { kind: 'entity', name: '고객메모', phys: 'CUST_MEMO', domainId: 'D-1' }]);
    expect(r.noDom).toEqual(['고객메모']);
    expect(r.items).toEqual([{ key: 't1', kind: 'entity-term', op: 'add', name: '고객메모', abbr: 'CUST_MEMO' }]);
  });
});

describe('was 비교(재검토)', () => {
  it('[BH-standardize-065] 같이 가진 필드만 비교 — 바뀐 필드의 전 → 지금', () => {
    expect(wasDiff({ name: 'a', phys: 'X' }, { name: 'a', phys: 'Y', s: 'ok' })).toEqual({ phys: { before: 'X', after: 'Y' } });
    expect(wasDiff({ name: 'a', s: null }, { name: 'a', s: null })).toBeNull();
    expect(wasDiff({ name: 'a' }, { name: 'a', doc: 'R1' })).toBeNull();
  });
});

describe('결과 문구 · 실패 해석', () => {
  it('[BH-standardize-067] 적용 n · 재검토 m · 시점 · 신청 접수', () => {
    expect(applyFlash({ applied: 3, kept: 1, confirmed: 0, requested: 0, docId: null })).toBe('표준 맞추기 — 적용 3건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다');
    expect(applyFlash({ applied: 2, kept: 0, confirmed: 1, requested: 2, docId: 'REQ-1' })).toBe(
      '표준 맞추기 — 적용 2건 · 재검토로 남김 0건(바뀐 대상 중 확인해 적용 1건) · 적용 직전 시점을 작업본 기록에 남겼습니다 · 용어 신청 2건은 접수됨(REQ-1)',
    );
    expect(applyFlash({ applied: 0, kept: 2, confirmed: 0, requested: 0, docId: null })).toBe('표준 맞추기 — 적용 0건 · 재검토로 남김 2건');
  });
  it('[TP2504-03] 빠진 행과 사유를 결과 문구에 — 3건까지 이름, 나머지는 ‘외 n건’', () => {
    const ex = (label: string, why: string) => ({ label, why });
    expect(applyFlash({ applied: 1, kept: 1, confirmed: 0, requested: 0, docId: null, excluded: [ex('고객기본.고객명', 'gone')] })).toBe(
      '표준 맞추기 — 적용 1건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: 고객기본.고객명(삭제됨)',
    );
    expect(
      applyFlash({ applied: 1, kept: 4, confirmed: 0, requested: 0, docId: null, excluded: [ex('a', 'not_allowed'), ex('b', 'changed'), ex('c', 'no_term'), ex('d', 'no_doc')] }),
    ).toBe('표준 맞추기 — 적용 1건 · 재검토로 남김 4건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: a(고를 수 없는 처리), b(그사이 바뀜 — 확인 안 함), c(연결할 용어 없음) 외 1건');
  });
  it('[TP2504-03] 빠진 행 전부와 사유(‘외 n건 보기’로 여는 전체 목록)', () => {
    expect(excludedAll([{ label: 'a', why: 'gone' }, { label: 'b', why: 'changed' }, { label: 'c', why: 'no_term' }, { label: 'd', why: 'not_allowed' }])).toBe(
      '표준 맞추기 — 빠진 행 4건: a(삭제됨), b(그사이 바뀜 — 확인 안 함), c(연결할 용어 없음), d(고를 수 없는 처리)',
    );
  });
  it('[BH-standardize-043] 결재 중 · 확정본 · 고정 · 권한 바뀜 → 문구 + 조회 전용, 그 밖은 null', () => {
    expect(stateFailure(409, { code: 'LOCK_HELD', message: 'm' })).toEqual({ text: '지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다', readOnly: true });
    expect(stateFailure(409, { code: 'CONFLICT_STATE', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(409, { code: 'CONFLICT_FROZEN', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(403, { code: 'FORBIDDEN_STALE_PERMISSION', message: 'm' })).toEqual({ text: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', readOnly: true });
    expect(stateFailure(403, { code: 'FORBIDDEN', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(500, { code: 'SERVER_INTERNAL', message: 'm' })).toBeNull();
  });
});

describe('수정 4 — 요청은 보낼 때의 입력으로: 대조 입력 전부(staleInputs)', () => {
  const g = { itemId: 'g1', action: 'relink' as const, termId: 'T-500' };
  const x = { itemId: 'at4', action: 'keep_ex' as const, why: '외부 연계' };
  const w = { itemId: 'at7', action: 'wait_term' as const, docId: 'REQ-7' };
  it('[TP2504-01] 처리 방법 — relink → request_term이면 그 행', () => {
    expect(staleInputs([g, x], [{ itemId: 'g1', action: 'request_term' }, x], false)).toEqual(['g1']);
  });
  it('[TP2504-01] 고른 용어 — termId가 다르면 그 행', () => {
    expect(staleInputs([g], [{ ...g, termId: 'T-502' }], false)).toEqual(['g1']);
  });
  it('[TP2504-01] 사유 — why가 다르면 그 행', () => {
    expect(staleInputs([x], [{ ...x, why: '외부 연계 2' }], false)).toEqual(['at4']);
  });
  it('[TP2504-01] 신청 문서 — docId가 다르면 그 행', () => {
    expect(staleInputs([w], [{ ...w, docId: 'REQ-8' }], false)).toEqual(['at7']);
  });
  it('[TP2504-01] 고른 행 — exact면 새로 고른 행 · 뺀 행도 다름, exact 아니면(보낸 일부) 보낸 행만 봄', () => {
    expect(staleInputs([g, x], [g], true)).toEqual(['at4']);
    expect(staleInputs([g], [g, x], true)).toEqual(['at4']);
    expect(staleInputs([g], [g, x], false)).toEqual([]);
  });
  it('[TP2504-01] 적용 순서가 신청 행을 wait_term(+ 접수 문서)으로 바꾼 것은 같은 입력 · 그대로면 빈 목록', () => {
    expect(staleInputs([{ itemId: 'E2', action: 'wait_term', docId: 'REQ-9' }], [{ itemId: 'E2', action: 'request_term' }], false)).toEqual([]);
    expect(staleInputs([g, x, w], [g, x, w], true)).toEqual([]);
  });
});
