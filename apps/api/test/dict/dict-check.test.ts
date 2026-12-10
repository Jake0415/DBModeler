import type { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type Actor, type CheckItem } from '@neodb/domain';
import { COMMON_CLASS_LOCKED_MSG, COMMON_LOCKED_MSG, openFor, runChecks, toCheckItem, type CheckEnv } from '../../src/dict/dict-check.ctx.js';
import { parseChangesQuery, parseCheckRequest } from '../../src/dict/dict-check.input.js';
import { DictCheckService } from '../../src/dict/dict-check.service.js';
import { itemCheckFail } from '../../src/approvals/item-check.port.js';

// T-P2-202b 단위 — 미리 검사 입력 · ctx 판정(F-362 · F-365) · 변경 내역 질의 · 서비스 재검사(403) · 신청 재검사 오류 모양
const err = (f: () => unknown) => {
  try { f(); } catch (e) { return (e as HttpException).getResponse() as Record<string, unknown>; }
  throw new Error('오류가 나지 않음');
};
const aerr = async (p: Promise<unknown>) => (await p.then(() => { throw new Error('오류가 나지 않음'); }, (e: HttpException) => e)).getResponse() as Record<string, unknown>;
const env = (o: Partial<CheckEnv['ctx']> = {}, common: string[] = []): CheckEnv => ({ ctx: { dict: [], open: [], policy: defaultCheckPolicy(), ...o }, common: new Set(common) });

describe('[T-P2-202b] 미리 검사 요청 해석', () => {
  it('정상 — items · docId 그대로', () => {
    expect(parseCheckRequest({ items: [{ key: 'a', kind: 'word', name: '가', syn: ['나'], isFormat: true, vals: [{ v: '1', nm: '일' }], codeScope: 'system' }], docId: 'REQ-1' }))
      .toEqual({ items: [{ key: 'a', kind: 'word', name: '가', syn: ['나'], isFormat: true, vals: [{ v: '1', nm: '일' }], codeScope: 'system' }], docId: 'REQ-1' });
  });
  it('틀린 칸마다 400 — 칸 이름 · 계약 문구', () => {
    const one = { key: 'a', kind: 'word', name: '가' };
    expect(err(() => parseCheckRequest(null))).toMatchObject({ code: 'VALIDATION_MALFORMED', message: '검사하지 않았습니다. 요청 본문을 읽지 못했습니다. JSON 형식을 확인하세요' });
    expect(err(() => parseCheckRequest({ items: [one], x: 1 }))).toMatchObject({ field: 'x' });
    expect(err(() => parseCheckRequest({ items: 'a' }))).toMatchObject({ field: 'items' });
    expect(err(() => parseCheckRequest({ items: [one], docId: 1 }))).toMatchObject({ field: 'docId' });
    expect(err(() => parseCheckRequest({ items: [1] }))).toMatchObject({ field: 'items[0]' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, key: '' }] }))).toMatchObject({ field: 'items[0].key' });
    expect(err(() => parseCheckRequest({ items: [{ key: 'a', kind: 'word' }] }))).toMatchObject({ field: 'items[0].name' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, name: 'x'.repeat(201) }] }))).toMatchObject({ field: 'items[0].name' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, kind: 'x' }] }))).toMatchObject({
      field: 'items[0].kind', message: '검사하지 않았습니다. 항목 종류 값이 올바르지 않습니다. word · domain · term · entity-term · code · class 중에서 고르세요',
    });
    expect(err(() => parseCheckRequest({ items: [{ ...one, op: 'x' }] }))).toMatchObject({ field: 'items[0].op' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, syn: [1] }] }))).toMatchObject({ field: 'items[0].syn' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, isFormat: 'Y' }] }))).toMatchObject({ field: 'items[0].isFormat' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, codeScope: 'x' }] }))).toMatchObject({ field: 'items[0].codeScope' });
    expect(err(() => parseCheckRequest({ items: [{ ...one, vals: [{ v: 1 }] }] }))).toMatchObject({ field: 'items[0].vals' });
  });
});

describe('[T-P2-202b] ctx 판정 — runChecks', () => {
  it('[F-362] 결재 중 항목은 검사 항목과 같은 종류만 — 다른 종류 문서 번호를 쓰지 않는다', () => {
    const items: CheckItem[] = [{ key: 't', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }];
    const open = [{ doc: null, item: { kind: 'word' as const, op: 'add' as const, name: '고객번호' } }, { doc: 'REQ-B', item: { kind: 'term' as const, op: 'add' as const, name: '고객번호' } }];
    const msgs = runChecks(items, env({ open }))[0]!.problems.filter((p) => p.f === 'name' && p.lvl === 'block').map((p) => p.msg);
    expect(msgs).toContain('REQ-B에서 같은 이름을 신청 중');
    expect(msgs).not.toContain('같은 이름으로 다른 신청이 진행 중입니다');
  });
  it('[TP2202b-01] 용어 분해에는 결재 중 신규 단어(다른 문서 · 못 보는 문서 포함)를 쓴다 — 미등록이 아니라 승인 전 경고', () => {
    const open = [{ doc: null, item: { kind: 'word' as const, op: 'add' as const, name: '대기', abbr: 'PEND' } }];
    const dict = [{ id: 'W-2', kind: 'word' as const, name: '번호', abbr: 'NO', ver: 1, status: 'active' as const, isFormat: true }, { id: 'D-1', kind: 'domain' as const, name: '번호V20', abbr: '', ver: 1, status: 'active' as const }];
    const [t, e] = runChecks([{ key: 't', kind: 'term', name: '대기번호', abbr: 'PEND_NO', dom: '번호V20' }, { key: 'e', kind: 'entity-term', name: '대기번호정보', abbr: 'PEND_NO_I' }], env({ dict, open }));
    expect(t!.problems).toEqual([{ f: 'name', msg: '승인 전 단어: 대기', lvl: 'warn' }]);
    expect(e!.problems.filter((p) => p.lvl === 'block')).toEqual([]);
    expect(e!.problems).toContainEqual({ f: 'name', msg: '승인 전 단어: 대기', lvl: 'warn' });
  });
  it('[TP2202b-01][F-362] openFor — 같은 종류를 앞에(번호 선택), 용어 · 엔터티 용어만 그 뒤에 신규 단어, 그 밖 종류는 같은 종류만', () => {
    const w = { doc: 'REQ-W', item: { kind: 'word' as const, op: 'add' as const, name: '가' } };
    const t = { doc: 'REQ-T', item: { kind: 'term' as const, op: 'add' as const, name: '가' } };
    const c = { doc: 'REQ-C', item: { kind: 'code' as const, op: 'add' as const, name: '가' } };
    expect(openFor([w, t, c], { kind: 'term', name: '가' }).map((o) => o.doc)).toEqual(['REQ-T', 'REQ-W']);
    expect(openFor([w, t, c], { kind: 'entity-term', name: '가' }).map((o) => o.doc)).toEqual(['REQ-W']);
    expect(openFor([w, t, c], { kind: 'code', name: '가' }).map((o) => o.doc)).toEqual(['REQ-C']);
    expect(openFor([w, t, c], { kind: 'word', name: '가' }).map((o) => o.doc)).toEqual(['REQ-W']);
  });
  it('[F-365] 변경 · 미사용 · 삭제 대상이 공통 표준이면 맨 앞에 막음(분류는 분류 문구) · 추가 · 기관 항목은 아님', () => {
    const items: CheckItem[] = [
      { key: 'a', kind: 'word', op: 'change', id: 'W-C1', name: '가', abbr: 'GA' },
      { key: 'b', kind: 'class', op: 'retire', id: 'C-1', name: '분류' },
      { key: 'c', kind: 'word', op: 'change', id: 'W-O1', name: '나', abbr: 'NA' },
      { key: 'd', kind: 'word', id: 'W-C1', name: '라', abbr: 'RA' },
    ];
    const r = runChecks(items, env({}, ['word:W-C1', 'class:C-1']));
    expect(r[0]!.problems[0]).toEqual({ f: 'name', msg: COMMON_LOCKED_MSG, lvl: 'block', rule: 'dict.commonLocked' });
    expect(r[1]!.problems[0]).toMatchObject({ msg: COMMON_CLASS_LOCKED_MSG });
    expect(r[2]!.problems.some((p) => p.rule === 'dict.commonLocked')).toBe(false);
    expect(r[3]!.problems[0]).toMatchObject({ msg: COMMON_LOCKED_MSG }); // op 없음 + id = 변경(목업 opOf)
  });
  it('toCheckItem — approvalsCreate 계약 after(camelCase · 코드 values[{value, meaning}] · scope · targetSystem) → rules 모양, 계약에 없는 칸은 읽지 않음', () => {
    expect(toCheckItem({ key: 'k', kind: 'word', op: 'change', itemId: 'W-1', name: '가', abbr: 'GA', after: { eng: 'Ga', description: '설명', synonyms: ['나'], forbidden: ['다'], isFormat: true, desc: 'x', syn: ['y'], cls: '번호' } }))
      .toEqual({ key: 'k', kind: 'word', op: 'change', id: 'W-1', name: '가', abbr: 'GA', eng: 'Ga', desc: '설명', syn: ['나'], forbid: ['다'], isFormat: true, chg: ['eng', 'description', 'synonyms', 'forbidden', 'isFormat'] }); // chg = 바뀐 칸(TP2203b-02)
    expect(toCheckItem({ key: 'k', kind: 'code', op: 'add', name: '가', after: { dom: '코드C1', scope: ' system ', targetSystem: ' ERP ', values: [{ value: '1', meaning: '일', sort: 1 }, { value: 2 }, { value: '3' }], vals: [{ v: 'x' }], codeScope: 'common' } }))
      .toEqual({ key: 'k', kind: 'code', op: 'add', name: '가', abbr: '', dom: '코드C1', codeScope: 'system', sys: 'ERP', vals: [{ v: '1', nm: '일' }, { v: '3', nm: '' }] }); // 범위 칸은 신청 값 그대로(다듬음) — 최종값은 rules finalDictScope(T-P3-008) // scopeRaw = 범위 칸 원문(최종값은 finalCodeScope — TP2203b-R1-03)
    // 변경은 바뀐 뒤 값(after.name · after.abbr — 반영 최종 값과 같은 출처, 앞뒤 공백 다듬음)
    expect(toCheckItem({ key: 'k', kind: 'word', op: 'change', itemId: 'W-1', name: '옛', abbr: 'OLD', after: { name: ' 새이름　', abbr: 'NEW' } })).toMatchObject({ name: '새이름', abbr: 'NEW', id: 'W-1' });
    expect(toCheckItem({ key: 'k', kind: 'word', op: 'change', itemId: 'W-1', name: '옛', abbr: 'OLD', after: { name: '  ' } })).toMatchObject({ name: '옛', abbr: 'OLD' });
    // 빈 scope = 기본값(싣지 않음) · 공백 대상 시스템 = 명시적 비움('') — TP3007-01
    expect(toCheckItem({ key: 'k', kind: 'code', op: 'add', name: '가', after: { scope: '   ', targetSystem: '  ' } })).toEqual({ key: 'k', kind: 'code', op: 'add', name: '가', abbr: '', sys: '' });
    // 적용 범위는 다섯 종류 모두(F-801) · 코드값은 코드만
    expect(toCheckItem({ key: 'k', kind: 'word', op: 'add', name: '가', after: { scope: 'system', values: [{ value: '1', meaning: '일' }] } })).toEqual({ key: 'k', kind: 'word', op: 'add', name: '가', abbr: '', codeScope: 'system' });
  });
  it('itemCheckFail — 400 VALIDATION_FORMAT field items · detail.items · reason은 막음만', () => {
    const e = itemCheckFail([{ key: 'a', problems: [{ f: 'name', msg: '막음1', lvl: 'block' }, { f: 'abbr', msg: '경고', lvl: 'warn' }] }]);
    expect(e.getStatus()).toBe(400);
    expect(e.getResponse()).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items', detail: { reason: 'a: 막음1', items: [{ key: 'a', problems: [{ msg: '막음1' }, { msg: '경고' }] }] } });
  });
});

describe('[T-P2-202b] 변경 내역 질의', () => {
  it('정상 · 낱말 · 기본값', () => {
    expect(parseChangesQuery({})).toMatchObject({ act: 'all', per: '30', offset: 0, limit: 50, words: [] });
    expect(parseChangesQuery({ q: '고객  번호', act: 'add', per: '7', page: '2', limit: '10' })).toMatchObject({ words: ['고객', '번호'], act: 'add', per: '7', offset: 10, limit: 10 });
  });
  it('틀린 값 400 — 계약 문구', () => {
    expect(err(() => parseChangesQuery({ act: 'x' }))).toMatchObject({ field: 'act', message: '목록을 불러오지 않았습니다. 변경 종류 값이 올바르지 않습니다. all · add · change · retire · publish 중에서 고르세요' });
    expect(err(() => parseChangesQuery({ per: 'x' }))).toMatchObject({ field: 'per', message: '목록을 불러오지 않았습니다. 기간 값이 올바르지 않습니다. 7 · 30 · pub · all 중에서 고르세요' });
    expect(err(() => parseChangesQuery({ page: '51', limit: '200' }))).toMatchObject({ field: 'page', message: '목록을 불러오지 않았습니다. 10,000건 뒤 쪽은 볼 수 없습니다. 기간이나 검색어로 좁혀 보세요' });
    expect(err(() => parseChangesQuery({ page: '0' }))).toMatchObject({ field: 'page' });
    // [F-406][T-P3-008] 쪽 상한(10,000건)만 detail { reason: 'pageCap', cap } — 화면이 일반 쪽 형식 오류와 상한 안내를 가른다
    expect(err(() => parseChangesQuery({ page: '51', limit: '200' }))).toMatchObject({ detail: { reason: 'pageCap', cap: 10000 } });
    expect((err(() => parseChangesQuery({ page: '0' })) as { detail?: unknown }).detail).toBeUndefined();
    expect(err(() => parseChangesQuery({ limit: '201' }))).toMatchObject({ field: 'limit' });
    expect(err(() => parseChangesQuery({ q: ['a', 'b'] }))).toMatchObject({ field: 'q' });
  });
});

describe('[T-P2-202b] 서비스 재검사 — 가드를 지나도 실행 직전에(DB 읽기 전)', () => {
  const svc = new DictCheckService(null as never);
  const mk = (o: Partial<Actor>) => ({ id: 'u', name: 'u', roles: ['modeler'], systems: ['ERP'], status: 'active', ...o }) as Actor;
  it('기한 만료 · 사용 중지 · 신청 권한 없는 역할 → 미리 검사 403 FORBIDDEN(perm dict.request)', async () => {
    for (const a of [mk({ status: 'stopped' }), mk({ until: '2000-01-01' }), mk({ roles: ['owner'] })])
      expect(await aerr(svc.check(a, { items: [] }))).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'dict.request' } });
  });
  it('기한 만료 · 사용 중지 → 변경 내역 403 FORBIDDEN(perm dict.view)', async () => {
    for (const a of [mk({ status: 'stopped' }), mk({ until: '2000-01-01' })])
      expect(await aerr(svc.listChanges(a, {}))).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'dict.view' } });
  });
});
