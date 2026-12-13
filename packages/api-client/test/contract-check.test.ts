import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ERROR_CODES, httpStatusOf } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { DEFAULT_ACTOR_RULE, checkContract, formatViolations, listOperations, parseOpenOperations, type ContractContext } from '../src/contract-check.js';

/** 공개 · 세션 전용 허용 목록이 빈 기본 문맥 — C14(행위자 확인)는 문맥으로 끌 수 없어 모든 시험이 C14 켜진 상태로 돈다(TP3001-02) */
const ctx: ContractContext = { permIds: PERM_IDS, errorCodes: ERROR_CODES, statusOf: httpStatusOf, openOperations: [] };
const on = ctx;
type Open = ContractContext['openOperations'][number];
const entry = (operationId: string, perm: '@public' | '@session', reason = '시험', method: Open['method'] = 'GET', path = '/api/v1/things'): Open => ({
  operationId,
  method,
  path,
  perm,
  reason,
});
const withOpen = (...entries: Open[]): ContractContext => ({ ...ctx, openOperations: entries });
/** 시험용 조각의 허용 목록(test/fixtures/sample.open-operations.json과 같은 내용) */
const FIXTURE_OPEN = [entry('authLogin', '@public', '로그인 전 흐름 — 로그인', 'POST', '/api/v1/auth/login')];
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/sample.openapi.json', import.meta.url), 'utf8'));
const json = (example: unknown) => ({ description: 'e', content: { 'application/json': { example } } });

/** 최소 문서 — operation 하나 */
function doc(op: Record<string, unknown>, path = '/api/v1/things', method = 'get') {
  return {
    openapi: '3.1.0',
    info: { title: 't', version: '0' },
    paths: { [path]: { [method]: { responses: { '200': { description: 'ok' } }, ...op } } },
  };
}
const ok = { operationId: 'thingsList', 'x-perm': 'dict.view', 'x-errors': [] as string[] };
/** C14(F-721)를 지킨 쓰기 operation — 행위자 헤더(필수 header) · x-errors SESSION_ACTOR_MISMATCH · 409 응답을 덧붙인다. 다른 규칙 시험의 쓰기 operation도 C14 켠 채로 통과시키려고 쓴다 */
const ACTOR_HEADER_PARAM = { name: 'X-NeoDB-Actor', in: 'header', required: true, schema: { type: 'string' } };
const ACTOR_409 = { description: 'c', content: { 'application/json': { example: { code: 'SESSION_ACTOR_MISMATCH', message: 'm' } } } };
function actorOk<T extends Record<string, unknown>>(op: T): T {
  const errors = Array.isArray(op['x-errors']) ? (op['x-errors'] as string[]) : [];
  const responses = (op.responses as Record<string, unknown> | undefined) ?? { '200': { description: 'ok' } };
  return { ...op, parameters: [ACTOR_HEADER_PARAM], 'x-errors': [...errors, 'SESSION_ACTOR_MISMATCH'], responses: { ...responses, '409': ACTOR_409 } };
}
const reasons = (d: unknown) => checkContract(d, ctx).map((v) => `${v.where} | ${v.reason}`);

describe('checkContract — 계약 검사(api:check)', () => {
  it('시험용 조각(로그인 · 목록)은 위반 0건이다', () => {
    expect(checkContract(fixture(), withOpen(...FIXTURE_OPEN))).toEqual([]);
    expect(checkContract(fixture(), { ...on, openOperations: FIXTURE_OPEN })).toEqual([]); // C14 켬 — 로그인(제외) · 목록(GET)뿐
  });

  it('공개 표시(@public) · 로그인만(@session)은 허용 목록에 있으면, 권한 id 배열은 그대로 허용한다', () => {
    expect(checkContract(doc({ ...ok, 'x-perm': '@public' }), withOpen(entry('thingsList', '@public')))).toEqual([]);
    expect(checkContract(doc({ ...ok, 'x-perm': '@session' }), withOpen(entry('thingsList', '@session')))).toEqual([]);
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
    (dup.paths['/api/v1/things'] as Record<string, unknown>).post = actorOk({ ...ok, responses: { '201': { description: 'ok' } } });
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

type AnyDoc = { paths: Record<string, unknown>; components?: Record<string, unknown> };
/** operation 하나(x-errors 기본 FORBIDDEN) + 덧붙일 응답 · components */
function errDoc(responses: Record<string, unknown>, components?: Record<string, unknown>, errors = ['FORBIDDEN']): AnyDoc {
  const d: AnyDoc = doc({ ...ok, 'x-errors': errors, responses: { '200': { description: 'ok' }, ...responses } });
  if (components) d.components = components;
  return d;
}
const R = (name: string) => ({ $ref: `#/components/responses/${name}` });
const OP = 'GET /api/v1/things (thingsList) | ';
const AT = (status: string) => `참조 #/paths/~1api~1v1~1things/get/responses/${status} | `;

describe('[TP102-01] $ref — 문서 안 참조를 끝까지 풀고, 못 푸는 참조는 위반', () => {
  it('[TP102-01] 2단 연쇄 응답 참조 안의 없는 오류 코드를 거부한다', () => {
    const d = errDoc({ '403': R('A') }, { responses: { A: R('B'), B: json({ code: 'NOPE', message: 'm' }) } });
    expect(reasons(d)).toEqual([`${OP}403 응답 예시 code 「NOPE」는 packages/domain 오류 코드가 아닙니다`]);
  });

  it('[TP102-01] 2단 연쇄 예시 참조(examples → components/examples) 안의 상태가 다른 코드를 거부한다', () => {
    const media = { description: 'e', content: { 'application/json': { examples: { a: { $ref: '#/components/examples/X' } } } } };
    const d = errDoc({ '403': media, '404': { description: 'e' } }, { examples: { X: { $ref: '#/components/examples/Y' }, Y: { value: { code: 'NOT_FOUND' } } } }, ['FORBIDDEN', 'NOT_FOUND']);
    expect(reasons(d)).toEqual([`${OP}403 응답 예시 code 「NOT_FOUND」의 HTTP 상태는 404입니다`]);
  });

  it('[TP102-01] Path Item 참조 안 operation의 없는 x-perm을 거부한다 — 그 operation도 검사 · 생성 대상으로 센다', () => {
    const d: AnyDoc = doc(ok);
    d.paths['/api/v1/others'] = { $ref: '#/components/pathItems/Other' };
    d.components = { pathItems: { Other: { post: actorOk({ ...ok, operationId: 'othersCreate', 'x-perm': 'dict.fly', responses: { '201': { description: 'ok' } } }) } } };
    expect(reasons(d)).toEqual(['POST /api/v1/others (othersCreate) | x-perm 「dict.fly」은 packages/rules PERMS에 없는 권한 id입니다']);
    expect(listOperations(d).map((o) => `${o.method} ${o.path}`)).toEqual(['GET /api/v1/things', 'POST /api/v1/others']);
  });

  it('[TP102-01] 연쇄 참조가 모두 풀리면 통과한다 — Path Item 2단 · 응답 2단 · 스키마', () => {
    const d: AnyDoc = doc(ok);
    d.paths['/api/v1/others'] = { $ref: '#/components/pathItems/A' };
    d.components = {
      pathItems: { A: { $ref: '#/components/pathItems/B' }, B: { post: actorOk({ ...ok, operationId: 'othersCreate', 'x-errors': ['FORBIDDEN'], responses: { '201': { description: 'ok' }, '403': R('E1') } }) } },
      responses: { E1: R('E2'), E2: { description: 'e', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' }, example: { code: 'FORBIDDEN', message: 'm' } } } } },
      schemas: { ApiError: { type: 'object', properties: { code: { type: 'string' } } } },
    };
    expect(checkContract(d, ctx)).toEqual([]);
    expect(listOperations(d)).toHaveLength(2);
  });

  it('[TP102-01] 순환 참조는 멈추지 않고 위반으로 알린다 — 응답 2단 순환 · 자기 자신 · Path Item', () => {
    const d = errDoc({ '403': R('A'), '404': R('Self') }, { responses: { A: R('B'), B: R('A'), Self: R('Self') } });
    d.paths['/api/v1/loop'] = { $ref: '#/paths/~1api~1v1~1loop' };
    const r = reasons(d);
    expect(r).toContain(`${AT('403')}$ref 「#/components/responses/A」가 순환합니다(#/components/responses/A → #/components/responses/B → #/components/responses/A)`);
    expect(r).toContain('참조 #/paths/~1api~1v1~1loop | $ref 「#/paths/~1api~1v1~1loop」가 순환합니다(#/paths/~1api~1v1~1loop → #/paths/~1api~1v1~1loop)');
    expect(r.filter((x) => x.includes('순환합니다'))).toHaveLength(6); // 403 · 404 · A · B · Self · loop
  });

  it('[TP102-01] 가리키는 곳이 없는 참조(바로 · 연쇄 중간 · 스키마 · 예시)를 거부한다', () => {
    const d = errDoc(
      { '403': R('Missing'), '404': R('Mid'), '409': { $ref: '#/components/responses/%E0%A4%A' } },
      { responses: { Mid: R('Gone') }, examples: { E: { $ref: '#/components/examples/None' } }, schemas: { T: { type: 'object', properties: { x: { $ref: '#/components/schemas/Nope' } } } } },
    );
    const r = reasons(d);
    expect(r).toContain(`${AT('403')}$ref 「#/components/responses/Missing」가 가리키는 곳이 문서에 없습니다`);
    expect(r).toContain(`${AT('404')}$ref 「#/components/responses/Mid」를 따라가다 「#/components/responses/Gone」가 가리키는 곳이 문서에 없습니다`);
    expect(r).toContain(`${AT('409')}$ref 「#/components/responses/%E0%A4%A」가 가리키는 곳이 문서에 없습니다`); // 깨진 % 인코딩
    expect(r).toContain('참조 #/components/schemas/T/properties/x | $ref 「#/components/schemas/Nope」가 가리키는 곳이 문서에 없습니다');
    expect(r).toContain('참조 #/components/examples/E | $ref 「#/components/examples/None」가 가리키는 곳이 문서에 없습니다');
  });

  it('[TP102-01] 문서 밖 참조(외부 파일 · URL) · JSON 포인터가 아닌 참조 · 문자열이 아닌 $ref를 거부한다', () => {
    const d = errDoc({ '403': { $ref: 'errors.json#/Denied' }, '404': { $ref: 'https://example.com/e.json' }, '409': { $ref: '#Denied' }, '500': { $ref: 5 } });
    const r = reasons(d);
    expect(r).toContain(`${AT('403')}$ref 「errors.json#/Denied」는 문서 밖 참조입니다 — 문서 안 참조(#/…)만 씁니다(외부 파일 · URL 금지)`);
    expect(r).toContain(`${AT('404')}$ref 「https://example.com/e.json」는 문서 밖 참조입니다 — 문서 안 참조(#/…)만 씁니다(외부 파일 · URL 금지)`);
    expect(r).toContain(`${AT('409')}$ref 「#Denied」는 JSON 포인터(#/…)가 아닙니다`);
    expect(r).toContain(`${AT('500')}$ref 값이 문자열이 아닙니다`);
  });

  it('[TP102-01] 예시 값 · 기본값처럼 글자 그대로의 데이터 안 $ref는 참조로 보지 않고, 이름 표(properties 등) 안은 참조로 본다', () => {
    const d = errDoc(
      { '403': json({ code: 'FORBIDDEN', message: 'm', detail: { $ref: 'https://not-a-ref' } }) },
      { schemas: { T: { type: 'object', default: { $ref: 'x.json' }, enum: [{ $ref: 'y.json' }], properties: { value: { $ref: '#/components/schemas/Missing' }, example: { $ref: '#/components/schemas/U' } } }, U: { type: 'string' } } },
    );
    expect(reasons(d)).toEqual(['참조 #/components/schemas/T/properties/value | $ref 「#/components/schemas/Missing」가 가리키는 곳이 문서에 없습니다']);
  });

  it('[TP102-01] JSON 포인터의 ~1 · ~0 · % 인코딩을 풀어 따라간다', () => {
    const d = errDoc(
      { '403': { $ref: '#/components/responses/a~1b~0c' }, '409': { $ref: '#/components/responses/My%20Err' } },
      { responses: { 'a/b~c': json({ code: 'NOPE' }), 'My Err': json({ code: 'NOPE2' }) } },
      ['FORBIDDEN', 'CONFLICT_STATE'],
    );
    expect(reasons(d)).toEqual([`${OP}403 응답 예시 code 「NOPE」는 packages/domain 오류 코드가 아닙니다`, `${OP}409 응답 예시 code 「NOPE2」는 packages/domain 오류 코드가 아닙니다`]);
  });

  it('[TP102-01] Path Item $ref와 같은 자리에 operation을 함께 적으면 거부한다', () => {
    const d: AnyDoc = doc(ok, '/api/v1/a');
    d.paths['/api/v1/b'] = { $ref: '#/components/pathItems/B', post: actorOk({ ...ok, operationId: 'bCreate', responses: { '201': { description: 'ok' } } }) };
    d.components = { pathItems: { B: { get: { ...ok, operationId: 'bList', responses: { '200': { description: 'ok' } } } } } };
    expect(reasons(d)).toEqual(['경로 /api/v1/b | Path Item $ref와 같은 자리에 operation(post)을 함께 적었습니다 — OpenAPI에서 동작이 정해지지 않습니다. 한 곳에만 적습니다']);
  });

  it('[TP102-01] Path Item · 응답이 객체가 아니면(참조가 가리킨 값 포함) 거부한다', () => {
    const d = errDoc({ '403': { $ref: '#/info/title' } });
    d.paths['/api/v1/junk'] = 'junk';
    expect(reasons(d)).toEqual(['경로 /api/v1/junk | Path Item이 객체가 아닙니다', `${OP}403 응답이 객체가 아닙니다`]);
  });
});

describe('[TP102-04] Path Item 참조 연쇄 — 연쇄의 모든 Path Item에서 $ref + operation 병기 금지', () => {
  const op = (operationId: string, extra: Record<string, unknown> = {}) => actorOk({ ...ok, operationId, responses: { '200': { description: 'ok' } }, ...extra });
  const P = (name: string) => ({ $ref: `#/components/pathItems/${name}` });
  const TOGETHER = (methods: string) => `Path Item $ref와 같은 자리에 operation(${methods})을 함께 적었습니다 — OpenAPI에서 동작이 정해지지 않습니다. 한 곳에만 적습니다`;
  /** /api/v1/b → P1 → P2 → P3(get bList) 3단 연쇄 — 시작(경로 자리) · 가운데(P1) · 끝(P2, 마지막 $ref 자리)에 키를 덧붙인다 */
  function chain(extra: { start?: Record<string, unknown>; mid?: Record<string, unknown>; end?: Record<string, unknown> } = {}): AnyDoc {
    const d: AnyDoc = doc(ok, '/api/v1/a');
    d.paths['/api/v1/b'] = { ...P('P1'), ...extra.start };
    d.components = { pathItems: { P1: { ...P('P2'), ...extra.mid }, P2: { ...P('P3'), ...extra.end }, P3: { get: op('bList') } } };
    return d;
  }

  it('[TP102-04] 병기가 없는 3단 연쇄는 통과하고 끝의 operation을 센다', () => {
    expect(reasons(chain())).toEqual([]);
    expect(listOperations(chain()).map((o) => `${o.method} ${o.path}`)).toEqual(['GET /api/v1/a', 'GET /api/v1/b']);
  });

  it('[TP102-04] 3단 연쇄의 가운데 Path Item에 $ref와 operation을 함께 적으면 거부한다', () => {
    expect(reasons(chain({ mid: { post: op('bCreate') } }))).toEqual([`참조 #/components/pathItems/P1 | ${TOGETHER('post')}`]);
  });

  it('[TP102-04] 3단 연쇄의 끝(마지막 $ref 자리) Path Item에 함께 적으면 거부한다', () => {
    expect(reasons(chain({ end: { put: op('bReplace'), delete: op('bRemove') } }))).toEqual([`참조 #/components/pathItems/P2 | ${TOGETHER('put · delete')}`]);
  });

  it('[TP102-04] 3단 연쇄의 시작(경로 자리)에 함께 적으면 거부한다', () => {
    expect(reasons(chain({ start: { post: op('bCreate') } }))).toEqual([`경로 /api/v1/b | ${TOGETHER('post')}`]);
  });

  it('[TP102-04] 시작 · 가운데 · 끝에 모두 적으면 자리마다 알린다', () => {
    const d = chain({ start: { post: op('bCreate') }, mid: { put: op('bReplace') }, end: { patch: op('bPatch') } });
    expect(reasons(d)).toEqual([`경로 /api/v1/b | ${TOGETHER('post')}`, `참조 #/components/pathItems/P1 | ${TOGETHER('put')}`, `참조 #/components/pathItems/P2 | ${TOGETHER('patch')}`]);
  });

  it('[TP102-04] 가운데에 함께 적은 operation도 검사 · 생성 대상으로 센다 — 없는 x-perm을 숨기지 못한다', () => {
    const d = chain({ mid: { post: op('bCreate', { 'x-perm': 'dict.fly' }) } });
    expect(reasons(d)).toEqual([`참조 #/components/pathItems/P1 | ${TOGETHER('post')}`, 'POST /api/v1/b (bCreate) | x-perm 「dict.fly」은 packages/rules PERMS에 없는 권한 id입니다']);
    expect(listOperations(d).map((o) => `${o.method} ${o.path}`)).toEqual(['GET /api/v1/a', 'POST /api/v1/b', 'GET /api/v1/b']);
  });

  it('[TP102-04] 두 경로가 같은 연쇄를 지나도 같은 Path Item의 병기는 한 번만 알린다', () => {
    const d = chain({ mid: { post: op('bCreate') } });
    d.paths['/api/v1/c'] = P('P1');
    expect(reasons(d).filter((x) => x.includes('함께 적었습니다'))).toEqual([`참조 #/components/pathItems/P1 | ${TOGETHER('post')}`]);
  });

  it('[TP102-04] 경로가 참조하지 않는 components.pathItems 항목의 병기도 거부한다', () => {
    const d = chain();
    (d.components!.pathItems as Record<string, unknown>)['Un~used'] = { ...P('P3'), post: op('bCreate') };
    expect(reasons(d)).toEqual([`참조 #/components/pathItems/Un~0used | ${TOGETHER('post')}`]);
  });
});

describe('[TP102-05] $ref — 가리킨 곳의 하위를 거쳐 돌아오는 순환(재귀 구조)', () => {
  const S = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const withSchemas = (schemas: Record<string, unknown>): AnyDoc => ({ ...doc(ok), components: { schemas } });
  /** `at` 자리의 참조가 refs 순서로 돌아 처음으로 돌아온다 */
  const LOOP = (at: string, ...refs: string[]) =>
    `참조 #/components/schemas/${at} | $ref 「#/components/schemas/${refs[0]}」가 순환합니다(${[...refs, refs[0]].map((r) => `#/components/schemas/${r}`).join(' → ')}) — 가리킨 곳의 하위(속성 · 항목 · 조합 등)에서 다시 이 참조로 돌아옵니다. 재귀 구조는 쓰지 않습니다`;

  it.each([
    ['properties', { type: 'object', properties: { child: S('Node') } }, 'Node/properties/child'],
    ['items', { type: 'array', items: S('Node') }, 'Node/items'],
    ['allOf', { allOf: [{ type: 'object' }, S('Node')] }, 'Node/allOf/1'],
    ['oneOf', { oneOf: [S('Node'), { type: 'null' }] }, 'Node/oneOf/0'],
    ['anyOf', { anyOf: [{ type: 'null' }, S('Node')] }, 'Node/anyOf/1'],
    ['additionalProperties', { type: 'object', additionalProperties: S('Node') }, 'Node/additionalProperties'],
    ['properties → items(트리 노드)', { type: 'object', properties: { children: { type: 'array', items: S('Node') } } }, 'Node/properties/children/items'],
  ])('[TP102-05] %s 경유로 자기 자신을 다시 참조하는 스키마를 거부한다', (_via, schema, at) => {
    expect(reasons(withSchemas({ Node: schema }))).toEqual([LOOP(at, 'Node')]);
  });

  it('[TP102-05] 두 스키마가 서로 참조하면 거부한다', () => {
    const d = withSchemas({ A: { type: 'object', properties: { b: S('B') } }, B: { type: 'object', properties: { a: S('A') } } });
    expect(reasons(d)).toEqual([LOOP('B/properties/a', 'A', 'B')]);
  });

  it('[TP102-05] 연쇄 참조와 하위 경유가 섞인 순환도 거부한다(X.a → Y → X)', () => {
    const d = withSchemas({ X: { type: 'object', properties: { a: S('Y') } }, Y: S('X') });
    expect(reasons(d)).toEqual([LOOP('Y', 'X', 'Y')]);
  });

  it('[TP102-05] operation이 재귀 스키마를 참조하면 순환을 닫는 자리마다 한 번씩만 알린다', () => {
    const d = errDoc({ '403': { description: 'e', content: { 'application/json': { schema: S('Node'), example: { code: 'FORBIDDEN', message: 'm' } } } } });
    d.components = { schemas: { Node: { type: 'object', properties: { left: S('Node'), right: S('Node') } } } };
    expect(reasons(d)).toEqual([LOOP('Node/properties/left', 'Node'), LOOP('Node/properties/right', 'Node')]);
  });

  it('[TP102-05] 큰 고리(스키마 60개)도 멈추지 않고 한 건으로 알린다', () => {
    const names = Array.from({ length: 60 }, (_, i) => `R${i}`);
    const d = withSchemas(Object.fromEntries(names.map((n, i) => [n, { type: 'object', properties: { next: S(names[(i + 1) % names.length]!) } }])));
    expect(reasons(d)).toEqual([LOOP('R59/properties/next', 'R0', ...names.slice(1))]);
  });

  it('[TP102-05] 순환이 아닌 공유 참조(같은 스키마를 여러 곳에서 · 여러 단계로)는 통과한다', () => {
    const d = withSchemas({
      Leaf: { type: 'string' },
      Pair: { type: 'object', properties: { left: S('Leaf'), right: S('Leaf') } },
      Box: { allOf: [S('Pair')], properties: { pairs: { type: 'array', items: S('Pair') }, leaf: S('Leaf'), extra: { type: 'object', additionalProperties: S('Pair') } } },
    });
    expect(reasons(d)).toEqual([]);
  });

  it('[TP102-05] 글자 그대로의 데이터(example · default) 안에서 자기 자신을 가리키는 $ref는 순환으로 보지 않는다', () => {
    const d = withSchemas({ T: { type: 'object', example: { self: S('T') }, default: S('T'), properties: { name: { type: 'string' } } } });
    expect(reasons(d)).toEqual([]);
  });
});

describe('[TP102-02] 오류 응답 예시 — code 필수 · 상태 계열', () => {
  const both = ['FORBIDDEN', 'SERVER_INTERNAL'];

  it('[TP102-02] 4XX 예시의 5xx 코드 · 5XX 예시의 4xx 코드를 거부하고, 같은 계열은 허용한다', () => {
    const bad = errDoc({ '4XX': json({ code: 'SERVER_INTERNAL' }), '5XX': json({ code: 'FORBIDDEN' }) }, undefined, both);
    expect(reasons(bad)).toEqual([
      `${OP}4XX 응답 예시 code 「SERVER_INTERNAL」의 HTTP 상태(500)가 4XX 계열이 아닙니다`,
      `${OP}5XX 응답 예시 code 「FORBIDDEN」의 HTTP 상태(403)가 5XX 계열이 아닙니다`,
    ]);
    const good = errDoc({ '4XX': json({ code: 'FORBIDDEN' }), '5XX': json({ code: 'SERVER_INTERNAL' }) }, undefined, both);
    expect(checkContract(good, ctx)).toEqual([]);
  });

  it('[TP102-02] default 예시는 4xx · 5xx 코드만 허용한다', () => {
    const odd: ContractContext = { ...ctx, errorCodes: [...ERROR_CODES, 'ODD_REDIRECT'], statusOf: (c) => (c === 'ODD_REDIRECT' ? 302 : httpStatusOf(c)) };
    const bad = errDoc({ default: json({ code: 'ODD_REDIRECT' }) }, undefined, ['ODD_REDIRECT']);
    expect(checkContract(bad, odd).map((x) => x.reason)).toEqual(['default 응답 예시 code 「ODD_REDIRECT」의 HTTP 상태(302)가 4xx · 5xx가 아닙니다']);
    expect(checkContract(errDoc({ default: json({ code: 'FORBIDDEN' }) }), odd)).toEqual([]);
    expect(checkContract(errDoc({ default: json({ code: 'SERVER_UNAVAILABLE' }) }, undefined, ['SERVER_UNAVAILABLE']), odd)).toEqual([]);
  });

  it('[TP102-02] 오류 예시에 code가 없거나 문자열이 아니면 거부한다 — example · examples.value · externalValue', () => {
    const noCode = (label: string) => `${OP}403 응답 예시(application/json ${label})에 code 문자열이 없습니다 — 오류 예시는 { code, message } 모양입니다`;
    expect(reasons(errDoc({ '403': json({ message: 'm' }) }))).toEqual([noCode('example')]);
    expect(reasons(errDoc({ '403': json({ code: 403 }) }))).toEqual([noCode('example')]);
    expect(reasons(errDoc({ '403': json('권한 없음') }))).toEqual([noCode('example')]);
    expect(reasons(errDoc({ '403': json(null) }))).toEqual([noCode('example')]);
    const external = { description: 'e', content: { 'application/json': { examples: { a: { externalValue: 'https://example.com/e.json' } } } } };
    expect(reasons(errDoc({ '403': external }))).toEqual([noCode('examples.a')]);
    const arr = { description: 'e', content: { 'application/json': { examples: [{ code: 'NOPE' }] } } };
    expect(reasons(errDoc({ '403': arr }))).toEqual([`${OP}403 응답(application/json)의 examples는 이름 → 예시 객체 표여야 합니다`]);
  });

  it('[TP102-02] 예시가 없는 오류 응답 · 성공 응답 예시는 code를 요구하지 않는다', () => {
    expect(checkContract(errDoc({ '403': { description: 'e' } }), ctx)).toEqual([]);
    expect(checkContract(doc({ ...ok, responses: { '200': json({ items: [] }) } }), ctx)).toEqual([]);
  });
});

describe('[TP102-03] 공개 · 세션 전용 표시 — 허용 목록에 있는 operation만', () => {
  const notListed = (perm: string) =>
    `x-perm 「${perm}」은 공개 · 세션 전용 허용 목록(packages/api-client/contract/open-operations.json)에 있는 operation만 씁니다 — 공개는 로그인 전 흐름, 세션은 자기 자신 대상만. 목록에 넣으면 보고에 ‘권한 영향 있음’`;
  const with_ = (d: unknown, c: ContractContext) => checkContract(d, c).map((x) => `${x.where} | ${x.reason}`);

  it('[TP102-03] 목록 밖 operation의 @public · @session을 거부한다', () => {
    expect(reasons(doc({ ...ok, 'x-perm': '@public' }))).toEqual([`${OP}${notListed('@public')}`]);
    expect(reasons(doc({ ...ok, 'x-perm': '@session' }))).toEqual([`${OP}${notListed('@session')}`]);
    expect(reasons(fixture())).toEqual([`POST /api/v1/auth/login (authLogin) | ${notListed('@public')}`]);
  });

  it('[TP102-03] 목록 안 operation은 통과한다(시험용 조각 + 그 목록 포함)', () => {
    expect(checkContract(doc({ ...ok, 'x-perm': '@public' }), withOpen(entry('thingsList', '@public')))).toEqual([]);
    expect(checkContract(fixture(), withOpen(...FIXTURE_OPEN))).toEqual([]);
    expect(checkContract(fixture(), { ...on, openOperations: FIXTURE_OPEN })).toEqual([]); // C14 켬 — 로그인(제외) · 목록(GET)뿐
  });

  it('[TP102-03] 목록의 표시와 다르면 거부한다(@session 목록 ↔ @public 문서)', () => {
    expect(with_(doc({ ...ok, 'x-perm': '@public' }), withOpen(entry('thingsList', '@session')))).toEqual([`${OP}x-perm 「@public」이 허용 목록의 「@session」과 다릅니다`]);
  });

  it('[TP102-03] 목록에 있는데 문서 x-perm이 권한 id면 거부한다(목록이 낡음)', () => {
    expect(with_(doc(ok), withOpen(entry('thingsList', '@public')))).toEqual([`${OP}허용 목록에는 「@public」으로 있는데 x-perm이 권한 id입니다 — 목록에서 빼거나 표시를 맞춥니다`]);
  });

  it('[TP102-03] 목록 항목인데 문서에 없는 operation은 실패다 — 남겨 두면 같은 이름의 새 operation이 목록 변경 없이 공개된다', () => {
    expect(with_(doc(ok), withOpen(entry('authLogout', '@session')))).toEqual([
      '허용 목록 | 「authLogout」(@session)는 문서에 없는 operation입니다 — 지운 operation이면 목록에서도 뺍니다(남겨 두면 같은 이름의 새 operation이 목록 변경 없이 공개됩니다)',
    ]);
  });

  it('[TP102-03] operationId 없는 operation의 @public도 거부한다', () => {
    const { operationId: _o, ...noId } = ok;
    const r = checkContract(doc({ ...noId, 'x-perm': '@public' }), ctx).map((x) => x.reason);
    expect(r).toEqual(['operationId가 없습니다', notListed('@public')]);
  });
});

describe('[TP102-03] parseOpenOperations — 허용 목록 파일', () => {
  it('[TP102-03] 맞는 모양이면 항목을 돌려주고 위반 0', () => {
    const r = parseOpenOperations({
      $comment: 'x',
      operations: [entry('authLogin', '@public', '로그인', 'POST', '/api/v1/auth/login'), entry('authMe', '@session', '내 정보', 'GET', '/api/v1/auth/me')],
    });
    expect(r.violations).toEqual([]);
    expect(r.entries.map((e) => `${e.operationId}:${e.method} ${e.path}:${e.perm}`)).toEqual(['authLogin:POST /api/v1/auth/login:@public', 'authMe:GET /api/v1/auth/me:@session']);
  });

  it('[TP102-03] 모양이 틀리면 항목마다 위반으로 알리고 그 항목은 쓰지 않는다', () => {
    expect(parseOpenOperations([]).violations).toEqual([{ where: '허용 목록', reason: '{ "operations": [ … ] } 모양이 아닙니다' }]);
    expect(parseOpenOperations({ operations: {} }).violations).toHaveLength(1);
    const r = parseOpenOperations({
      operations: [
        'authLogin',
        { perm: '@public', reason: 'r' },
        { operationId: 'Auth_Login', perm: '@public', reason: 'r' },
        { operationId: 'authA', perm: '@admin', reason: 'r' },
        { operationId: 'authB', method: 'GET', path: '/api/v1/b', perm: '@public', reason: '  ' },
        { operationId: 'authC', method: 'GET', path: '/api/v1/c', perm: '@public', reason: 'r' },
        { operationId: 'authC', method: 'GET', path: '/api/v1/c2', perm: '@session', reason: 'r' },
      ],
    });
    expect(r.violations.map((x) => x.reason)).toEqual([
      '1번째 항목: { operationId, method, path, perm, reason } 객체가 아닙니다',
      '2번째 항목: operationId가 이름 규칙에 맞는 문자열이 아닙니다',
      '3번째 항목: operationId가 이름 규칙에 맞는 문자열이 아닙니다',
      '4번째 항목(authA): perm은 "@public" · "@session" 중 하나입니다',
      '5번째 항목(authB): reason(이유 한 줄)이 비었습니다',
      '7번째 항목(authC): operationId가 목록에 이미 있습니다',
    ]);
    expect(r.entries.map((e) => e.operationId)).toEqual(['authC']);
  });

  it('[TP102-03] 저장소의 허용 목록 파일 · 시험용 조각의 목록 파일은 모양이 맞다', () => {
    for (const rel of ['../contract/open-operations.json', './fixtures/sample.open-operations.json']) {
      const r = parseOpenOperations(JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')));
      expect(r.violations).toEqual([]);
      expect(r.entries.length).toBeGreaterThan(0);
    }
  });
});

describe('[F-114] 허용 목록 — operationId · 메서드 · 경로 · 표시 넷이 모두 같아야 한다', () => {
  const differs = (perm: string, got: string, listed: string) =>
    `「${perm}」 operation의 메서드 · 경로(${got})가 허용 목록의 「${listed}」와 다릅니다 — 공개 · 세션 operation의 메서드 · 경로를 바꾸면 허용 목록도 같이 바꿉니다(목록 변경 = 보고에 ‘권한 영향 있음’)`;
  const pub = { ...ok, 'x-perm': '@public' };
  const check = (d: unknown, ...e: Open[]) => checkContract(d, withOpen(...e)).map((x) => `${x.where} | ${x.reason}`);

  it('[F-114] 메서드만 다르면 거부한다(목록 GET ↔ 문서 POST)', () => {
    expect(check(doc(actorOk(pub), '/api/v1/things', 'post'), entry('thingsList', '@public'))).toEqual([
      `POST /api/v1/things (thingsList) | ${differs('@public', 'POST /api/v1/things', 'GET /api/v1/things')}`,
    ]);
  });

  it('[F-114] 경로만 다르면 거부한다(목록 /api/v1/things ↔ 문서 /api/v1/stuff)', () => {
    expect(check(doc({ ...ok, 'x-perm': '@session' }, '/api/v1/stuff'), entry('thingsList', '@session'))).toEqual([
      `GET /api/v1/stuff (thingsList) | ${differs('@session', 'GET /api/v1/stuff', 'GET /api/v1/things')}`,
    ]);
  });

  it('[F-114] 넷이 모두 같으면 통과한다 — @session · 시험용 조각 포함', () => {
    expect(check(doc(pub), entry('thingsList', '@public'))).toEqual([]);
    expect(check(doc(actorOk({ ...ok, 'x-perm': '@session' }), '/api/v1/things', 'delete'), entry('thingsList', '@session', 'r', 'DELETE'))).toEqual([]);
    expect(check(fixture(), ...FIXTURE_OPEN)).toEqual([]);
  });

  it('[F-114] Path Item $ref로 옮겨도 문서의 경로 키로 대조한다', () => {
    const d = {
      openapi: '3.1.0',
      paths: { '/api/v1/other': { $ref: '#/components/pathItems/T' } },
      components: { pathItems: { T: { get: { responses: { '200': { description: 'ok' } }, ...pub } } } },
    };
    expect(check(d, entry('thingsList', '@public'))).toEqual([`GET /api/v1/other (thingsList) | ${differs('@public', 'GET /api/v1/other', 'GET /api/v1/things')}`]);
  });

  it('[F-114] 목록 항목에 method · path가 빠지거나 틀리면 모양 위반이고 그 항목은 쓰지 않는다', () => {
    const r = parseOpenOperations({
      operations: [
        { operationId: 'authA', perm: '@public', reason: 'r', path: '/api/v1/a' },
        { operationId: 'authB', perm: '@public', reason: 'r', method: 'POST' },
        { operationId: 'authC', perm: '@public', reason: 'r', method: 'post', path: '/api/v1/c' },
        { operationId: 'authD', perm: '@public', reason: 'r', method: 'FETCH', path: '/api/v1/d' },
        { operationId: 'authE', perm: '@public', reason: 'r', method: 'GET', path: 'api/v1/e' },
        { operationId: 'authF', perm: '@public', reason: 'r', method: 'GET', path: 7 },
        { operationId: 'authG', perm: '@public', reason: 'r', method: 'GET', path: '/api/v1/g' },
      ],
    });
    const METHODS = 'GET · PUT · POST · DELETE · OPTIONS · HEAD · PATCH · TRACE';
    expect(r.violations.map((x) => x.reason)).toEqual([
      `1번째 항목(authA): method는 ${METHODS} 중 하나(대문자)입니다`,
      '2번째 항목(authB): path는 /로 시작하는 문서 경로 문자열입니다',
      `3번째 항목(authC): method는 ${METHODS} 중 하나(대문자)입니다`,
      `4번째 항목(authD): method는 ${METHODS} 중 하나(대문자)입니다`,
      '5번째 항목(authE): path는 /로 시작하는 문서 경로 문자열입니다',
      '6번째 항목(authF): path는 /로 시작하는 문서 경로 문자열입니다',
    ]);
    expect(r.entries).toEqual([{ operationId: 'authG', method: 'GET', path: '/api/v1/g', perm: '@public', reason: 'r' }]);
  });
});

describe('[F-112] webhooks · callbacks — 지원 전이라 있으면 실패', () => {
  const UNSUPPORTED = (key: string) =>
    `${key}는 아직 지원하지 않습니다(지원 전) — 그 안의 operation은 검사 · 생성 대상이 아니라 검사를 거치지 않은 operation 통로가 됩니다. 지원할 때까지 문서에 적지 않습니다`;
  const hook = { post: { operationId: 'thingsHook', responses: { '200': { description: 'ok' } } } };

  it('[F-112] 문서에 webhooks가 있으면(비어 있어도) 거부한다', () => {
    expect(reasons({ ...doc(ok), webhooks: { thingChanged: hook } })).toEqual([`문서 | ${UNSUPPORTED('webhooks')}`]);
    expect(reasons({ ...doc(ok), webhooks: {} })).toEqual([`문서 | ${UNSUPPORTED('webhooks')}`]);
  });

  it('[F-112] operation 안에 callbacks가 있으면 거부한다($ref로 가리킨 callbacks 포함)', () => {
    expect(reasons(doc({ ...ok, callbacks: { onDone: { '{$request.body#/url}': hook } } }))).toEqual([`${OP}${UNSUPPORTED('callbacks')}`]);
    const d = { ...doc({ ...ok, callbacks: { onDone: { $ref: '#/components/callbacks/Done' } } }), components: { callbacks: { Done: { '{$request.body#/url}': hook } } } };
    expect(reasons(d)).toEqual([`${OP}${UNSUPPORTED('callbacks')}`]);
  });

  it('[F-112] webhooks · callbacks가 둘 다 없으면 통과한다', () => {
    expect(reasons(doc(ok))).toEqual([]);
    expect(checkContract(fixture(), withOpen(...FIXTURE_OPEN))).toEqual([]);
    expect(checkContract(fixture(), { ...on, openOperations: FIXTURE_OPEN })).toEqual([]); // C14 켬 — 로그인(제외) · 목록(GET)뿐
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

describe('[F-721] C14 행위자 확인 — 쓰기 operation은 SESSION_ACTOR_MISMATCH · 409 · 행위자 헤더를 가진다(T-P3-001)', () => {
  const onOpen = (...e: Open[]): ContractContext => ({ ...on, openOperations: e });
  const ACTOR_PARAM = { name: 'X-NeoDB-Actor', in: 'header', required: true, schema: { type: 'string' } };
  const conflict = { description: 'c', content: { 'application/json': { example: { code: 'SESSION_ACTOR_MISMATCH', message: 'm' } } } };
  type WriteDoc = { paths: Record<string, Record<string, { responses: Record<string, unknown> }>>; components?: Record<string, unknown> };
  /** 쓰기 operation 하나 — 행위자 규칙을 다 지킨 모양(components.parameters.ActorId를 $ref로) */
  function writeDoc(method: string, over: Record<string, unknown> = {}, path = '/api/v1/things') {
    const d = doc({ ...ok, operationId: 'thingsChange', parameters: [{ $ref: '#/components/parameters/ActorId' }], 'x-errors': ['SESSION_ACTOR_MISMATCH'], ...over }, path, method) as WriteDoc;
    d.paths[path]![method]!.responses['409'] = conflict;
    d.components = { parameters: { ActorId: ACTOR_PARAM } };
    return d;
  }
  const c14 = (d: unknown, c: ContractContext = on) => checkContract(d, c).map((v) => v.reason).filter((r) => r.includes('행위자'));

  it('[F-721] 헤더 parameter($ref) · x-errors · 409를 모두 가진 쓰기 operation(POST · PUT · PATCH · DELETE)은 통과한다', () => {
    for (const m of ['post', 'put', 'patch', 'delete']) expect(checkContract(writeDoc(m), on), m).toEqual([]);
    // 참조 없이 바로 적은 헤더 · 대소문자 다른 이름도 같은 헤더
    expect(checkContract(writeDoc('post', { parameters: [{ ...ACTOR_PARAM, name: 'x-neodb-actor' }] }), on)).toEqual([]);
  });

  it('[F-721] x-errors에 SESSION_ACTOR_MISMATCH가 없으면 실패(RED 사례)', () => {
    const r = c14(writeDoc('put', { 'x-errors': [] }));
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('SESSION_ACTOR_MISMATCH');
  });

  it('[F-721] 행위자 헤더 parameter가 없거나 · 필수가 아니거나 · header가 아니면 실패', () => {
    for (const parameters of [undefined, [], [{ ...ACTOR_PARAM, required: false }], [{ ...ACTOR_PARAM, in: 'query' }], [{ name: 'X-Other', in: 'header', required: true }]]) {
      const r = c14(writeDoc('patch', { parameters }));
      expect(r, JSON.stringify(parameters)).toHaveLength(1);
      expect(r[0]).toContain('X-NeoDB-Actor');
    }
  });

  it('[F-721] x-errors에 넣었는데 409 응답이 없으면 C7로 실패한다', () => {
    const d = writeDoc('delete');
    delete d.paths['/api/v1/things']!['delete']!.responses['409'];
    expect(checkContract(d, on).map((v) => v.reason).join('\n')).toContain('「SESSION_ACTOR_MISMATCH」(HTTP 409)');
  });

  it('[F-838] 409 칸을 직접 확인한다 — 4XX · default 범위 응답만 있으면 C14 실패(범위 응답은 행위자 거절 본문을 정하지 않는다)', () => {
    for (const range of ['4XX', 'default']) {
      const d = writeDoc('post');
      const rs = d.paths['/api/v1/things']!['post']!.responses;
      delete rs['409'];
      rs[range] = conflict;
      const r = checkContract(d, on).filter((v) => v.rule === 'C14').map((v) => v.reason);
      expect(r, range).toHaveLength(1);
      expect(r[0], range).toContain("responses['409']");
    }
    // 409와 범위 응답이 함께 있으면 통과
    const both = writeDoc('put');
    both.paths['/api/v1/things']!['put']!.responses['4XX'] = conflict;
    expect(checkContract(both, on).filter((v) => v.rule === 'C14')).toEqual([]);
  });

  it('[F-721] GET · 제외 operation(로그인 · 로그아웃)은 헤더 · 코드 없이 통과, 비밀번호 변경은 대상', () => {
    expect(c14(doc(ok))).toEqual([]);
    const bare = (operationId: string, path: string) => doc({ ...ok, operationId, 'x-perm': operationId === 'authLogin' ? '@public' : '@session' }, path, 'post');
    expect(checkContract(bare('authLogin', '/api/v1/auth/login'), onOpen(entry('authLogin', '@public', 'r', 'POST', '/api/v1/auth/login')))).toEqual([]);
    expect(checkContract(bare('authLogout', '/api/v1/auth/logout'), onOpen(entry('authLogout', '@session', 'r', 'POST', '/api/v1/auth/logout')))).toEqual([]);
    const pw = c14(bare('authChangePassword', '/api/v1/auth/password'), onOpen(entry('authChangePassword', '@session', 'r', 'POST', '/api/v1/auth/password')));
    expect(pw).toHaveLength(2);
  });

  it('[F-721] C14 위반에만 rule: C14 표시가 붙는다(CLI 서버 문서 분기가 거르는 표시) — 다른 규칙 위반에는 없다', () => {
    const r = checkContract(writeDoc('put', { 'x-errors': [], parameters: [], 'x-perm': 'dict.fly' }), on);
    expect(r.filter((v) => v.rule === 'C14').map((v) => v.reason)).toHaveLength(2);
    expect(r.filter((v) => v.rule === undefined).map((v) => v.reason).join()).toContain('dict.fly');
  });
});

describe('[F-721] C14는 문맥으로 끄거나 바꾸지 못한다(TP3001-02 · D-092 덧붙임 2)', () => {
  const bare = () => doc({ ...ok, operationId: 'thingsMake' }, '/api/v1/things', 'post');
  const actorReasons = (c: unknown) => checkContract(bare(), c as ContractContext).map((v) => v.reason).filter((x) => x.includes('행위자'));

  it('[F-721] 문맥에 끄는 값(actorRule: null · 빈 메서드 · 다른 헤더 · 제외 목록)을 넣어도 C14는 기본 규칙 그대로 켜져 있다', () => {
    const base = actorReasons(ctx);
    expect(base).toHaveLength(2);
    const tries = [
      { ...ctx, actorRule: null },
      { ...ctx, actorRule: { header: 'X-Other', methods: [], code: 'NOPE', exempt: [{ method: 'POST', path: '/api/v1/things' }] } },
      { ...ctx, actorRule: false, c14: false, skipActor: true },
    ];
    for (const c of tries) expect(actorReasons(c), JSON.stringify(Object.keys(c))).toEqual(base);
    expect(base.join()).toContain('SESSION_ACTOR_MISMATCH');
    expect(base.join()).toContain('X-NeoDB-Actor');
    // T-P4-301: 비상 로그인 · SAML 돌아오기(로그인 전 · IdP 폼 POST)
    expect(DEFAULT_ACTOR_RULE.exempt.map((e) => `${e.method} ${e.path}`)).toEqual(['POST /api/v1/auth/login', 'POST /api/v1/auth/logout', 'POST /api/v1/auth/break-glass', 'POST /api/v1/auth/sso/saml/acs']);
  });
});
