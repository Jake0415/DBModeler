import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ERROR_CODES, httpStatusOf } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { checkContract, formatViolations, listOperations, type ContractContext } from '../src/contract-check.js';

const ctx: ContractContext = { permIds: PERM_IDS, errorCodes: ERROR_CODES, statusOf: httpStatusOf };
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/sample.openapi.json', import.meta.url), 'utf8'));

/** 최소 문서 — operation 하나 */
function doc(op: Record<string, unknown>, path = '/api/v1/things', method = 'get') {
  return {
    openapi: '3.1.0',
    info: { title: 't', version: '0' },
    paths: { [path]: { [method]: { responses: { '200': { description: 'ok' } }, ...op } } },
  };
}
const ok = { operationId: 'thingsList', 'x-perm': 'dict.view', 'x-errors': [] as string[] };
const reasons = (d: unknown) => checkContract(d, ctx).map((v) => `${v.where} | ${v.reason}`);

describe('checkContract — 계약 검사(api:check)', () => {
  it('시험용 조각(로그인 · 목록)은 위반 0건이다', () => {
    expect(checkContract(fixture(), ctx)).toEqual([]);
  });

  it('공개 표시(@public) · 로그인만(@session) · 권한 id 배열은 허용한다', () => {
    expect(checkContract(doc({ ...ok, 'x-perm': '@public' }), ctx)).toEqual([]);
    expect(checkContract(doc({ ...ok, 'x-perm': '@session' }), ctx)).toEqual([]);
    expect(checkContract(doc({ ...ok, 'x-perm': ['appr.da', 'appr.biz'] }), ctx)).toEqual([]);
  });

  it('PERMS에 없는 권한 id는 거부하고 어느 operation인지 알린다', () => {
    const r = reasons(doc({ ...ok, 'x-perm': 'dict.fly' }));
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('GET /api/v1/things (thingsList)');
    expect(r[0]).toContain('「dict.fly」');
    expect(r[0]).toContain('PERMS에 없는 권한 id');
  });

  it('권한 id 배열 안의 없는 id · 빈 배열 · 배열 속 특수 값 · 문자열 아닌 값을 거부한다', () => {
    expect(reasons(doc({ ...ok, 'x-perm': ['appr.da', 'nope'] }))[0]).toContain('「nope」');
    expect(reasons(doc({ ...ok, 'x-perm': [] }))[0]).toContain('빈 배열');
    expect(reasons(doc({ ...ok, 'x-perm': ['@public'] }))[0]).toContain('「@public」');
    expect(reasons(doc({ ...ok, 'x-perm': 3 }))[0]).toContain('x-perm 값의 모양');
  });

  it('x-perm이 없으면 거부한다', () => {
    const { 'x-perm': _p, ...noPerm } = ok;
    const r = reasons(doc(noPerm));
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('x-perm이 없습니다');
  });

  it('operationId가 없거나 이름 규칙에 어긋나거나 겹치면 거부한다', () => {
    const { operationId: _o, ...noId } = ok;
    expect(reasons(doc(noId))[0]).toMatch(/GET \/api\/v1\/things \| operationId가 없습니다/);
    expect(reasons(doc({ ...ok, operationId: 'ThingsController_list' }))[0]).toContain('이름 규칙');
    // 생성기가 타입 이름을 바꿔 버리는 모양(연속 대문자 · 숫자 뒤 소문자)도 거부 — getHTMLThing → GetHtmlThing
    expect(reasons(doc({ ...ok, operationId: 'getHTMLThing' }))[0]).toContain('이름 규칙');
    expect(reasons(doc({ ...ok, operationId: 'users2fa' }))[0]).toContain('이름 규칙');
    expect(checkContract(doc({ ...ok, operationId: 'areasGetV2' }), ctx)).toEqual([]);
    expect(checkContract(doc({ ...ok, operationId: 'areaV2Snapshot' }), ctx)).toEqual([]);
    const dup = doc(ok);
    (dup.paths['/api/v1/things'] as Record<string, unknown>).post = { ...ok, responses: { '201': { description: 'ok' } } };
    const r = reasons(dup);
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('겹칩니다');
  });

  it('domain에 없는 오류 코드(x-errors)를 거부한다', () => {
    const r = reasons(doc({ ...ok, 'x-errors': ['NO_SUCH_CODE'] }));
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('「NO_SUCH_CODE」');
    expect(r[0]).toContain('domain 오류 코드가 아닙니다');
  });

  it('x-errors가 없거나 배열이 아니면 거부한다', () => {
    const { 'x-errors': _e, ...noErr } = ok;
    expect(reasons(doc(noErr))[0]).toContain('x-errors가 없습니다');
    expect(reasons(doc({ ...ok, 'x-errors': 'FORBIDDEN' }))[0]).toContain('문자열 배열');
  });

  it('x-errors 코드의 HTTP 상태에 맞는 응답이 없으면 거부한다(4XX · default 응답은 인정)', () => {
    expect(reasons(doc({ ...ok, 'x-errors': ['FORBIDDEN'] }))[0]).toContain('응답 403이 responses에 없습니다');
    const withRange = doc({ ...ok, 'x-errors': ['FORBIDDEN'], responses: { '200': { description: 'ok' }, '4XX': { description: 'e' } } });
    expect(checkContract(withRange, ctx)).toEqual([]);
    const withDefault = doc({ ...ok, 'x-errors': ['FORBIDDEN'], responses: { '200': { description: 'ok' }, default: { description: 'e' } } });
    expect(checkContract(withDefault, ctx)).toEqual([]);
  });

  it('오류 응답 예시의 code가 domain에 없거나 · 상태가 다르거나 · x-errors에 없으면 거부한다($ref 응답도 따라간다)', () => {
    const json = (example: unknown) => ({ description: 'e', content: { 'application/json': { example } } });
    const bad = doc({ ...ok, 'x-errors': ['FORBIDDEN'], responses: { '200': { description: 'ok' }, '403': json({ code: 'NOPE', message: 'm' }) } });
    expect(reasons(bad)[0]).toContain('예시 code 「NOPE」');
    const wrongStatus = doc({ ...ok, 'x-errors': ['FORBIDDEN', 'NOT_FOUND'], responses: { '200': { description: 'ok' }, '403': json({ code: 'FORBIDDEN' }), '404': json({ code: 'FORBIDDEN' }) } });
    expect(reasons(wrongStatus)[0]).toContain('HTTP 상태는 403');
    const notListed = doc({ ...ok, 'x-errors': ['FORBIDDEN'], responses: { '200': { description: 'ok' }, '403': json({ code: 'FORBIDDEN_SCOPE' }) } });
    expect(reasons(notListed)[0]).toContain('x-errors에 없습니다');
    const viaRef = {
      ...doc({ ...ok, 'x-errors': ['FORBIDDEN'], responses: { '200': { description: 'ok' }, '403': { $ref: '#/components/responses/Denied' } } }),
      components: { responses: { Denied: { description: 'e', content: { 'application/json': { examples: { a: { value: { code: 'NOPE' } } } } } } } },
    };
    expect(reasons(viaRef)[0]).toContain('예시 code 「NOPE」');
  });

  it('성공 응답(2xx)이 없거나 경로가 /api/v1/로 시작하지 않으면 거부한다', () => {
    expect(reasons(doc({ ...ok, responses: { '400': { description: 'e' } } }))[0]).toContain('성공 응답(2xx)이 없습니다');
    expect(reasons(doc(ok, '/healthz'))[0]).toContain('/api/v1/');
  });

  it('빈 문서 · operation 0개 · 3.1이 아닌 판 · 객체가 아닌 값을 거부한다', () => {
    expect(reasons({})[0]).toContain('3.1');
    expect(reasons({ openapi: '3.1.0', info: {}, paths: {} })).toEqual(['문서 | operation이 하나도 없습니다 — 빈 문서입니다']);
    expect(reasons({ openapi: '3.0.3', paths: doc(ok).paths })[0]).toContain('3.0.3');
    expect(reasons(null)).toEqual(['문서 | JSON 객체가 아닙니다']);
    expect(reasons([])).toEqual(['문서 | JSON 객체가 아닙니다']);
  });

  it('위반이 여럿이면 모두 모아 알린다', () => {
    const r = reasons(doc({ operationId: 'Bad Name', 'x-perm': 'nope', 'x-errors': ['NOPE'] }));
    expect(r).toHaveLength(3);
  });
});

describe('listOperations · formatViolations', () => {
  it('경로 · 메서드 순서대로 operation을 뽑고 path-item의 다른 키는 무시한다', () => {
    const ops = listOperations(fixture());
    expect(ops.map((o) => `${o.method} ${o.path}`)).toEqual(['POST /api/v1/auth/login', 'GET /api/v1/dictionary/terms']);
    const withParams = doc(ok);
    (withParams.paths['/api/v1/things'] as Record<string, unknown>).parameters = [];
    expect(listOperations(withParams)).toHaveLength(1);
  });

  it('위반 목록을 한국어 여러 줄로 만든다', () => {
    const text = formatViolations([{ where: 'GET /a (x)', reason: '이유' }]);
    expect(text).toBe('계약 검사 실패 — 1건\n- GET /a (x): 이유');
  });
});
