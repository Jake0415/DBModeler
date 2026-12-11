/**
 * codes 계약(T-P3-902) — 계약 조각 packages/api-client/contract/fragments/codes.openapi.json(T-P3-901)의 schemas(공용 오류 제외) · operation 글 · 매개변수 · 성공 응답.
 * 조각과 다른 곳 하나: DictBatchVerifyResult.batch는 조각의 DictBatchVerified(왕복 확인이 읽는 칸만) 대신 앱 문서의 DictBatch 전체를 가리킨다(조각 설명 그대로).
 * 조각과 같은지는 test/dict/codes-contract.test.ts가 대조한다.
 */
export const CODES_SCHEMAS = {
  CodeGroupList: {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: { items: { type: 'array', maxItems: 50, items: { $ref: '#/components/schemas/CodeGroup' } } },
  },
  CodeGroup: {
    type: 'object', additionalProperties: false, required: ['id', 'name', 'abbr', 'src', 'scope', 'targetSystem', 'domain', 'valueCount', 'match'],
    properties: {
      id: { type: 'string', description: '코드 id — 모델 속성의 codeId 칸에 그대로 둔다' },
      name: { type: 'string' },
      abbr: { type: 'string', description: '영문 코드명' },
      src: { type: 'string', enum: ['common', 'org'] },
      scope: { type: 'string', enum: ['common', 'system'] },
      targetSystem: { type: ['string', 'null'] },
      domain: {
        oneOf: [
          { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: { type: 'string' }, name: { type: 'string' } } },
          { type: 'null' },
        ],
        description: '코드의 도메인 — 자체 규격 코드는 null(컬럼 도메인과 견주지 않는다)',
      },
      valueCount: { type: 'integer', minimum: 0, description: '사용 중인 코드값 수' },
      match: { type: 'string', enum: ['domain', 'term', 'other'], description: 'domain 같은 도메인 · term 용어에 연결된 코드 · other 나머지' },
    },
  },
  DictBatchVerifyResult: {
    type: 'object', additionalProperties: false, required: ['total', 'diff', 'rows', 'batch'],
    properties: {
      total: { type: 'integer', minimum: 1, description: '견준 행 수(반영된 행)' },
      diff: { type: 'integer', minimum: 0, description: '지금 사전과 다른 행 수 — 0이면 왕복 완료' },
      rows: { type: 'array', maxItems: 200, items: { $ref: '#/components/schemas/DictBatchVerifyRow' }, description: '다른 행(파일 순서). 200건까지 — 수는 diff가 전부 센다' },
      partial: { type: 'boolean', const: true, description: '선택 칸(T-P3-052 · F-1218) — 볼 수 없어 뺀 행이 있을 때만 true(몇 행인지는 싣지 않는다). total · diff는 볼 수 있는 행만 센 수이고, 모두 같아도 왕복 완료로 기록하지 않는다. 볼 수 있는 행이 없으면 409 CONFLICT_STATE detail { reason: noRows, partial: true }' },
      batch: { $ref: '#/components/schemas/DictBatch' },
    },
  },
  DictBatchVerifyRow: {
    type: 'object', additionalProperties: false, required: ['n', 'r', 'itemId', 'name', 'fields', 'why'],
    properties: {
      n: { type: 'integer', minimum: 1 },
      r: { type: ['integer', 'null'], minimum: 1, description: '파일 행 번호' },
      itemId: { type: ['string', 'null'], description: '사전 항목 id(코드값 행은 코드 id)' },
      name: { type: 'string', description: '이름 — 코드값 행은 ‘코드 값’' },
      fields: {
        type: 'array', description: '다른 칸 — 사전에 없거나 사용상태만 다르면 빈 배열(why에 적는다)',
        items: {
          type: 'object', additionalProperties: false, required: ['field', 'label', 'file', 'cur'],
          properties: {
            field: { type: 'string', enum: ['name', 'abbr', 'eng', 'dom', 'dg', 'type', 'len', 'scale', 'desc', 'grp', 'v', 'nm', 'ord'] },
            label: { type: 'string' },
            file: { type: 'string', description: '반영본(올린 값)' },
            cur: { type: 'string', description: '지금 사전 값(빈 값은 빈 글)' },
          },
        },
      },
      why: { type: 'string', description: '화면 글 ‘반영본과 다름 — …’' },
    },
  },
} as const;

export const CODES_OPS = {
  dictionaryListCodeGroups: {
    summary: '모델 컬럼에 연결할 코드 그룹 후보(MD-32)',
    description: '권한: dict.view. 사용 중이고 공통이거나 그 시스템의 코드만. 순서 · 거르기 = @neodb/rules codeGroupCandidates — 같은 도메인의 코드가 먼저(그중 용어에 연결된 코드가 맨 앞), 그다음 용어에 연결된 코드, 그다음 나머지. 나머지는 q를 줄 때나 domain이 없을 때만 낸다. 50건까지. 없는 도메인 · 용어 · 시스템은 오류가 아니라 맞는 코드가 없는 것으로 본다.',
    params: {
      system: { name: 'system', in: 'query', required: true, schema: { type: 'string', minLength: 1, maxLength: 64 }, description: '모델의 시스템 코드' },
      domain: { name: 'domain', in: 'query', required: false, schema: { type: 'string', maxLength: 128 }, description: '컬럼의 도메인 — 도메인 id 또는 이름(속성 dom 칸 그대로)' },
      term: { name: 'term', in: 'query', required: false, schema: { type: 'string', maxLength: 128 }, description: '컬럼에 연결한 용어 id — 있으면 domain 대신 그 용어의 지금 도메인으로 고르고, 그 용어에 연결된 코드를 앞에 둔다' },
      q: { name: 'q', in: 'query', required: false, schema: { type: 'string', maxLength: 100 }, description: '코드명 · 영문 코드명 찾기' },
    },
  },
  dictBatchesVerify: {
    summary: '반영본 확인 — 반영된 값과 지금 사전을 견준다(왕복 완료)',
    description: '권한: dict.request(자기 묶음 — 남의 묶음은 404). 목업 excel-import 5단계 ?verify. 마지막 연결 문서가 완료(done)인 묶음만 — 아니면 409 CONFLICT_STATE(화면 ‘아직 반영 완료된 묶음이 아닙니다’). 어느 행: 이 묶음의 행(intake.dict_batch_rows) 중 신청했고 그 문서에서 반영된(doc_items status applied) 행만 — @neodb/rules dictVerifySent(동일 · 보류 · 제외 · 반려 행은 뺀다). 하나도 없으면 409 CONFLICT_STATE(‘제출 행 상세가 없어 비교할 수 없습니다’). 무엇과: 그 행이 낸 칸(변경은 바뀐 칸, 신규는 채운 칸, 코드값은 그 값 한 줄)만 지금 사전 값과 — @neodb/rules dictBatchVerify. 사용 중지 행은 사용상태만 본다. 문서의 after(after.values는 올리지 않은 기존 값까지 합친 목록)는 견주는 데 쓰지 않고, 신규 행의 사전 id를 찾는 데만 쓴다. 이 묶음 뒤의 다른 신청이 바꾼 값도 다름으로 센다. diff 0이면 같은 트랜잭션에서 묶음의 roundTripAt을 적는다(이미 있으면 그대로). diff가 있으면 적지 않고, 예전에 적은 시각을 지우지도 않는다. 사전과 묶음의 다른 칸 · rev는 바꾸지 않으므로 If-Match가 없다. 화면 글: diff 0 ‘{total}행 모두 동일 → 왕복 완료.’ · 아니면 ‘{diff}행이 현재 사전과 다릅니다 — 반영 뒤 사전이 다시 바뀌었습니다. 왕복 완료로 기록하지 않습니다.’',
    params: {
      id: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      'Idempotency-Key': { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 128 }, description: '같은 제출 재시도를 한 번만 처리하는 키(0006)' },
    },
    ok: { status: 200, description: '견준 결과', content: { 'application/json': { schema: { $ref: '#/components/schemas/DictBatchVerifyResult' } } } },
  },
} as const;
