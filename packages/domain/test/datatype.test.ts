import { describe, expect, it } from 'vitest';
import {
  CLIENT_AUDIT_EVENTS, TYPE_CONFLICTS, TYPE_CONFLICT_MSG, TYPE_LOG_ACTS, TYPE_LOG_ACT_NAME, TYPE_LOG_BUMPS, checkMessageForm, checkTypeCreateBody, checkTypeImpactBody, checkTypeMoveBody,
  checkTypeRequestBody, checkTypeStatusBody, checkTypeUpdateBody, checkTypeWhyBody, clientAuditRow, importTemplateFileName, isNotifyHref, parseTypeLogQuery, typeAuditAct, typeRegisteredText, typeRejectedText,
  typeRequestNo, typeRequestedText,
} from '@neodb/domain';

// T-P3-401 데이터 타입 · 타입 요청 계약(domain) — 요청 본문 · 문구 · 알림
const CREATE = { kind: 'add', dbms: null, scope: 'ERP', ab: 'JS', name: 'JSON 문서', arg: '', phys: { Oracle: 'CLOB' }, description: '', why: '연계 원문' };

describe('요청 본문', () => {
  it('등록 — 앞뒤 공백을 떼고, 빈 물리 타입 칸은 싣지 않는다', () => {
    expect(checkTypeCreateBody({ ...CREATE, name: ' JSON 문서 ', phys: { Oracle: ' CLOB ', MySQL: ' ' }, requestId: 'TR-2026-0001', requestRev: 2 })).toEqual({ ok: true, value: { ...CREATE, requestId: 'TR-2026-0001', requestRev: 2 } });
    expect(checkTypeCreateBody(CREATE)).toEqual({ ok: true, value: { ...CREATE, requestId: null, requestRev: null } });
    expect(checkTypeCreateBody({ ...CREATE, kind: 'dbms', dbms: 'Oracle' }).ok).toBe(true);
  });
  it.each([
    [null, 'body'], [{ ...CREATE, zz: 1 }, 'zz'], [{ ...CREATE, kind: 'x' }, 'kind'], [{ ...CREATE, kind: 'dbms' }, 'dbms'], [{ ...CREATE, dbms: 'Oracle' }, 'dbms'],
    [{ ...CREATE, scope: 'erp' }, 'scope'], [{ ...CREATE, kind: 'std' }, 'scope'], [{ ...CREATE, ab: 'J1' }, 'ab'], [{ ...CREATE, ab: 'JSON' }, 'ab'], [{ ...CREATE, name: ' ' }, 'name'],
    [{ ...CREATE, arg: 'x' }, 'arg'], [{ ...CREATE, phys: { DB2: 'X' } }, 'phys'], [{ ...CREATE, phys: [] }, 'phys'], [{ ...CREATE, phys: { Oracle: 'A'.repeat(61) } }, 'phys'],
    [{ ...CREATE, description: 'x'.repeat(101) }, 'description'], [{ ...CREATE, why: '' }, 'why'], [{ ...CREATE, requestId: 'x' }, 'requestId'],
    // 요청을 닫는 등록이면 본 요청의 rev가 있어야 하고, 아니면 없어야 한다
    [{ ...CREATE, requestId: 'TR-2026-0001' }, 'requestRev'], [{ ...CREATE, requestId: 'TR-2026-0001', requestRev: null }, 'requestRev'], [{ ...CREATE, requestId: 'TR-2026-0001', requestRev: 0 }, 'requestRev'],
    [{ ...CREATE, requestId: 'TR-2026-0001', requestRev: '1' }, 'requestRev'], [{ ...CREATE, requestRev: 1 }, 'requestRev'],
  ])('등록 거절 %#', (b, field) => expect(checkTypeCreateBody(b)).toEqual({ ok: false, field }));

  it('수정 — 종류 · 대상 DBMS · 적용 범위는 받지 않는다(BH-datatypes-022)', () => {
    const b = { ab: 'JS', name: 'JSON', arg: '', phys: {}, description: '', why: '정비' };
    expect(checkTypeUpdateBody(b)).toEqual({ ok: true, value: b });
    for (const k of ['kind', 'scope', 'dbms']) expect(checkTypeUpdateBody({ ...b, [k]: 'add' })).toEqual({ ok: false, field: k });
  });

  it('옮기기 · 상태 · 사유', () => {
    expect(checkTypeMoveBody({ to: 'JN', why: ' a ' })).toEqual({ ok: true, value: { to: 'JN', why: 'a' } });
    expect(checkTypeMoveBody({ to: 'jn', why: 'a' })).toEqual({ ok: false, field: 'to' });
    expect(checkTypeStatusBody({ status: '중지', why: 'a' }).ok).toBe(true);
    expect(checkTypeStatusBody({ status: '사용 중지', why: 'a' })).toEqual({ ok: false, field: 'status' });
    expect(checkTypeWhyBody({ why: ' ' })).toEqual({ ok: false, field: 'why' });
  });

  it('요청 — 쓰려는 곳은 비워도 된다', () => {
    const b = { system: 'ERP', phys: 'JSON', where: '', why: '원문' };
    expect(checkTypeRequestBody(b)).toEqual({ ok: true, value: b });
    for (const [o, field] of [[{ system: 'x' }, 'system'], [{ phys: '' }, 'phys'], [{ why: '' }, 'why'], [{ where: 1 }, 'where']] as const) expect(checkTypeRequestBody({ ...b, ...o })).toEqual({ ok: false, field });
  });

  it('미리보기 — 동작마다 받는 칸이 다르다', () => {
    for (const ok of [{ act: 'add', kind: 'add', dbms: null, scope: '공통', phys: {} }, { act: 'edit', ab: 'JS', phys: {} }, { act: 'move', ab: 'JS', to: 'JN' }, { act: 'promote', ab: 'JS', to: 'J' }, { act: 'stop', ab: 'JS' }])
      expect(checkTypeImpactBody(ok), JSON.stringify(ok)).toEqual({ ok: true, value: ok });
    expect(checkTypeImpactBody({ act: 'zz' })).toEqual({ ok: false, field: 'act' });
    expect(checkTypeImpactBody({ act: 'stop', ab: 'JS', to: 'X' })).toEqual({ ok: false, field: 'to' });
    expect(checkTypeImpactBody({ act: 'move', ab: 'JS' })).toEqual({ ok: false, field: 'to' });
    expect(checkTypeImpactBody({ act: 'add', kind: 'std', dbms: null, scope: 'ERP', phys: {} })).toEqual({ ok: false, field: 'scope' });
  });

  it('변경 이력 쿼리', () => {
    expect(parseTypeLogQuery({})).toEqual({ ok: true, value: { limit: 50, cursor: null } });
    expect(parseTypeLogQuery({ limit: '200', cursor: '7' })).toEqual({ ok: true, value: { limit: 200, cursor: 7 } });
    expect(parseTypeLogQuery({ limit: '201' })).toEqual({ ok: false, field: 'limit' });
    expect(parseTypeLogQuery({ cursor: 'x' })).toEqual({ ok: false, field: 'cursor' });
  });
});

describe('문구 · 감사 · 알림', () => {
  it('충돌 문구는 실패 형식(§11.2) — 이유마다 하나', () => {
    expect(Object.keys(TYPE_CONFLICT_MSG).sort()).toEqual([...TYPE_CONFLICTS].sort());
    for (const r of TYPE_CONFLICTS) expect(checkMessageForm(TYPE_CONFLICT_MSG[r], 'failure'), r).toEqual([]);
  });
  it('변경 기록 — 판을 올리는 동작과 감사 글', () => {
    expect(Object.keys(TYPE_LOG_ACT_NAME).sort()).toEqual([...TYPE_LOG_ACTS].sort());
    expect(TYPE_LOG_ACTS.filter((a) => !TYPE_LOG_BUMPS.includes(a))).toEqual(['rename', 'reject']);
    expect(typeAuditAct('promote')).toBe('데이터 타입 — 표준으로 올리기');
    expect(typeAuditAct('rename')).toBe('사전 — 도메인 이름 변경(축약명 옮김)');
  });
  it('요청 번호 · 알림 글(목업 datatypes.html 223 · 315 · 330줄)', () => {
    expect([typeRequestNo(2026, 1), typeRequestNo(2026, 12345)]).toEqual(['TR-2026-0001', 'TR-2026-12345']);
    const r = { id: 'TR-2026-0001', phys: 'JSON', why: '원문 보관' };
    const all = [typeRequestedText(r, '박설계', '통합ERP'), typeRegisteredText(r, { ab: 'JS', name: 'JSON' }, '통합ERP'), typeRejectedText(r, 'L을 쓰세요')];
    expect(all.map((x) => [x.title, x.body])).toEqual([
      ['타입 추가 요청 TR-2026-0001 — 박설계: JSON', '통합ERP · 원문 보관'],
      ['타입 추가 요청 TR-2026-0001 등록됨 — JS JSON', '통합ERP에서 쓸 수 있습니다. 모델의 도메인 칸 목록에서 고르세요'],
      ['타입 추가 요청 TR-2026-0001 거절', 'L을 쓰세요'],
    ]);
    for (const x of all) expect(isNotifyHref(x.href)).toBe(true);
  });
  it('화면 사건 감사 — 가져오기 양식 내려받기(F-1135)', () => {
    expect(CLIENT_AUDIT_EVENTS['import.template_download']).toEqual({ perm: 'model.view', act: '내려받기 — 가져오기 양식' });
    expect(importTemplateFileName('A/B')).toBe('테이블설계_양식_A_B.xlsx');
    expect(clientAuditRow('import.template_download', { system: 'ERP', sys: '통합ERP' })).toEqual({ act: '내려받기 — 가져오기 양식', target: '테이블설계_양식_ERP.xlsx', why: '통합ERP' });
  });
});
