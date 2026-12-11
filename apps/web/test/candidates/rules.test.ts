// 후보 큐 · 모델 후보 순수 규칙(T-P3-203)
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient, Candidate, CandidateDetail } from '@neodb/api-client';
import * as R from '../../src/pages/candidates/candRules';
import { areaCands, candRegistration, registerChunks, registerFailText } from '../../src/pages/candidates/candPort';
import { approvedText, dictPlace, waitingWords } from '../../src/pages/model/cand/waiting';
import { cand } from './server';

const err = (code: string, detail?: unknown) => ({ code, message: '서버 문구', ...(detail ? { detail } : {}) }) as never;

describe('주소 · 문구', () => {
  it('f는 상태 이름 · 대기는 생략 · c는 지우고 다른 키는 남긴다', () => {
    expect(R.readUrl('?f=반려&sel=x')).toEqual({ f: 'rejected', sel: 'x', c: null });
    expect(R.readUrl('?f=아무거나&c=y')).toEqual({ f: 'open', sel: null, c: 'y' });
    expect(R.writeUrl('?c=1&k=2&f=반려', 'open', null)).toBe('?k=2');
    expect(new URLSearchParams(R.writeUrl('', 'guided', 's')).get('f')).toBe('기존 표준어 안내');
  });
  it('목록 머리 · 빈 상태 · 번호를 볼 수 없는 신청', () => {
    expect(R.countText('open', 2, 9)).toBe('2건');
    expect(R.countText('done', 2, 9)).toBe('9건 중 2건');
    const counts = { all: 1, open: 0, converting: 1, done: 0, rejected: 0, guided: 0 };
    expect([R.emptyKind('open', counts), R.emptyKind('done', counts), R.emptyKind('open', { ...counts, all: 0 })]).toEqual(['done', 'none', 'first']);
    expect(R.docIdOf({ doc: { id: null, visible: false } })).toBeNull();
    expect(R.docIdOf({ doc: { id: 'REQ-1', visible: true } })).toBe('REQ-1');
  });
  it('발생 위치 — 열 수 있으면 주소와 표시 글자를 따로, 범위 밖이면 글자만', () => {
    const base = { systemName: null, ver: 1, entId: 'e&1', entName: '<b>', attrId: null, attrName: null, by: { id: 'u', name: null }, at: '' };
    expect(R.placeView({ ...base, areaId: 'a/1', areaName: '영역' })).toEqual({ text: '영역 › <b>', href: '/model?area=a%2F1&focus=e%261' });
    expect(R.placeView({ ...base, areaId: null, areaName: null, entId: null })).toEqual({ text: '다른 시스템 › <b>', href: null });
  });
  it('안내 문구 · 조사', () => {
    const s = { id: 'W1', kind: 'word', src: 'common', name: '수신자', abbr: 'RCVR' } as const;
    expect(R.guideMsg('수령자', s)).toBe('‘수령자’ 대신 같은 뜻의 공통 표준 ‘수신자(RCVR)’를 쓰세요. 표준 맞추기에서 바로 바꿀 수 있습니다.');
    expect(R.guideNote({ requesters: [{ id: 'a', name: 'a' }], placeCount: 4 } as unknown as CandidateDetail, s)).toBe('요청자 1명 · 발생 위치 4곳에 ‘수신자로 바꾸기’ 제안이 붙습니다.');
    expect([R.ro('수신인'), R.ro('파일'), R.ro('ERP')]).toEqual(['으로', '로', '로']);
  });
  it('처리 실패 — 낡은 판은 다시 읽고 창 유지, 이미 처리됨은 닫기', () => {
    expect(R.decideFailure(409, err('CONFLICT_STALE_REVISION'))).toMatchObject({ reload: true, close: false, text: R.STALE_TEXT });
    for (const reason of ['doc', 'standard', 'state']) expect(R.decideFailure(409, err('CONFLICT_STATE', { reason }))).toMatchObject({ reload: true, close: true });
    // 아직 읽지 않았는데 ‘다시 읽었다’고 말하지 않는다
    for (const e of [err('CONFLICT_STALE_REVISION'), err('CONFLICT_STATE', { reason: 'state' })]) expect(R.decideFailure(409, e).text).not.toContain('읽었');
    expect(R.decideFailure(404, err('NOT_FOUND')).close).toBe(true);
    expect(R.decideFailure(403, err('FORBIDDEN')).text).toBe('서버 문구');
    expect(R.decideFailure(500, err('SERVER_INTERNAL')).text).toContain('처리하지 않았습니다');
  });
});

describe('등록 포트', () => {
  it('항목 100 · 위치 200 한도로 나눈다', () => {
    const places = Array.from({ length: 450 }, (_, i) => ({ areaId: 'a', ver: 1, entId: `e${i}`, entName: 'E' }));
    expect(registerChunks([{ kind: 'word', name: 'w', places }])[0]!.map((x) => x.places!.length)).toEqual([200, 200, 50]);
    expect(registerChunks(Array.from({ length: 101 }, (_, i) => ({ kind: 'word' as const, name: `w${i}` }))).map((x) => x.length)).toEqual([100, 1]);
  });
  it('다시 부르면 끝난 묶음은 건너뛰고 실패한 묶음만 같은 키로', async () => {
    let k = 0;
    const keys: string[] = [];
    const call = vi.fn(async (_op: string, o: { headers: Record<string, string> }) => {
      keys.push(o.headers['Idempotency-Key']!);
      return keys.length === 2 ? { ok: false, status: 0, error: err('SERVER_INTERNAL') } : { ok: true, status: 200, data: { items: [{}] } };
    });
    const reg = candRegistration({ call } as unknown as ApiClient, Array.from({ length: 101 }, (_, i) => ({ kind: 'word' as const, name: `w${i}` })), () => `k${k++}`);
    expect(await reg.run()).toMatchObject({ items: [{}], failed: { status: 0 } });
    expect(await reg.run()).toMatchObject({ items: [{}], failed: null });
    expect(keys).toEqual(['k0', 'k1', 'k1']);
  });
  it('가운데 묶음이 거절돼도 나머지를 보내고, 성공 · 실패 위치 수를 나눠 준다. 확정된 거절(4xx)은 새 키로 다시', async () => {
    let k = 0;
    const keys: string[] = [];
    const call = vi.fn(async (_op: string, o: { headers: Record<string, string> }) => {
      keys.push(o.headers['Idempotency-Key']!);
      return keys.length === 2 ? { ok: false, status: 400, error: err('VALIDATION_FORMAT') } : { ok: true, status: 200, data: { items: [{}] } };
    });
    const items = Array.from({ length: 201 }, (_, i) => ({ kind: 'word' as const, name: `w${i}`, places: [{ areaId: 'a', ver: 1, entId: 'e', entName: 'E' }] }));
    const reg = candRegistration({ call } as unknown as ApiClient, items, () => `k${k++}`);
    const r = await reg.run();
    expect(r).toMatchObject({ done: 101, left: 100, failed: { status: 400 } });
    expect(registerFailText(r)).toBe('후보 발생 위치 101건을 등록했습니다 — 나머지 100건은 등록하지 않았습니다 — 서버 문구');
    expect(await reg.run()).toMatchObject({ done: 100, left: 0, failed: null });
    expect(keys).toEqual(['k0', 'k1', 'k2', 'k3']);
  });
  it('응답 유실 → 처리 중 409는 결과 불명이라 같은 키를 지키고, 키 재사용 409는 새 키로', async () => {
    let k = 0;
    const keys: string[] = [];
    const dup = (reason: string) => ({ ok: false, status: 409, error: err('CONFLICT_DUPLICATE', { reason }) });
    const answers = [{ ok: false, status: 0, error: err('SERVER_INTERNAL') }, dup('idempotency_in_progress'), dup('idempotency_in_progress'), dup('idempotency_key_reused')];
    const call = vi.fn(async (_op: string, o: { headers: Record<string, string> }) => {
      keys.push(o.headers['Idempotency-Key']!);
      return answers.shift() ?? { ok: true, status: 200, data: { items: [{}] } };
    });
    const reg = candRegistration({ call } as unknown as ApiClient, [{ kind: 'word', name: 'w' }], () => `k${k++}`);
    for (let i = 0; i < 5; i++) await reg.run();
    expect(keys).toEqual(['k0', 'k0', 'k0', 'k0', 'k1']);
  });
  it('로그인이 끊겼으면(401) 남은 묶음을 보내지 않는다', async () => {
    const call = vi.fn(async () => ({ ok: false, status: 401, error: err('UNAUTHENTICATED') }));
    await candRegistration({ call } as unknown as ApiClient, Array.from({ length: 101 }, (_, i) => ({ kind: 'word' as const, name: `w${i}` }))).run();
    expect(call).toHaveBeenCalledTimes(1);
  });
  it('영역 후보 — 쪽을 끝까지 이어 받고, 실패하면 null', async () => {
    const counts = { all: 2, open: 2, converting: 0, done: 0, rejected: 0, guided: 0 };
    const call = vi.fn(async (_op: string, o: { query: { cursor?: string } }) => ({ ok: true, status: 200, data: { items: [cand({ id: o.query.cursor ?? '1' })], nextCursor: o.query.cursor ? null : '2', total: 2, counts } }));
    expect((await areaCands({ call } as unknown as ApiClient, 'a'))!.items.map((x) => x.id)).toEqual(['1', '2']);
    expect(await areaCands({ call: async () => ({ ok: false, status: 500 }) } as unknown as ApiClient, 'a')).toBeNull();
  });
});

describe('모델 — 기다리는 속성', () => {
  const ent = (attrs: object[]) => ({ entities: [{ id: 'e1', name: '고객', attrs }] }) as never;
  const here = (o: object = {}) => [{ ver: 3, entId: 'e1', entName: '고객', attrId: 'a1', attrName: '수령자명', ...o }];
  const C = (o: Partial<Candidate> = {}) => [cand({ name: '수령자', here: here(), ...o })];
  it('이 버전 · 같은 이름 · 미등록 속성만', () => {
    const m = ent([{ id: 'a1', name: '수령자명', s: 'unreg' }]);
    expect(waitingWords(C(), m, 3)).toMatchObject([{ word: '수령자', state: '대기', doc: null, done: false, attrs: [{ attrId: 'a1' }] }]);
    expect(waitingWords(C(), m, 4)).toEqual([]);
    expect(waitingWords(C({ kind: 'term' }), m, 3)).toEqual([]);
    expect(waitingWords(C({ here: here({ attrId: null }) }), m, 3)).toEqual([]);
    expect(waitingWords(C(), ent([{ id: 'a1', name: '다른이름', s: 'unreg' }]), 3)).toEqual([]);
    // 사전 패널에서 아무 단어나 등록한 위치 — 이름에 그 단어가 없는 속성은 기다리지 않는다
    for (const state of ['open', 'done'] as const) expect(waitingWords(C({ name: '납기', state }), m, 3)).toEqual([]);
    expect(waitingWords(C(), ent([{ id: 'a1', name: '수령자명', s: 'ex' }]), 3)).toEqual([]);
    expect(waitingWords(C({ state: 'converting', doc: { id: 'REQ-1', visible: true } }), m, 3)).toMatchObject([{ state: '신청 전환', doc: 'REQ-1' }]);
    expect(waitingWords(C({ state: 'done' }), m, 3)[0]!.done).toBe(true);
  });
  it('사전 패널 등록의 위치 — 첫 미등록 · 조합 속성, 없으면 엔터티만, 선택이 없으면 없음', () => {
    const e = (attrs: object[]) => ({ id: 'e1', name: '고객', attrs }) as never;
    expect(dictPlace('A', 2, e([{ id: 'x', name: '번호', s: 'ok' }, { id: 'y', name: '수령자', s: 'comb' }]))).toEqual([{ areaId: 'A', ver: 2, entId: 'e1', entName: '고객', attrId: 'y', attrName: '수령자' }]);
    expect(dictPlace('A', 2, e([]))[0]).toMatchObject({ attrId: null, attrName: null });
    expect(dictPlace('A', 2, undefined)).toEqual([]);
  });
  it('승인 안내', () => expect(approvedText([{ word: '수령자', n: 2 }])).toBe('후보 ‘수령자’ 승인 — 속성 2건을 표준 맞추기에서 다시 판정하세요'));
});
