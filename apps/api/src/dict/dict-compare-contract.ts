/**
 * 사전 시점 비교 계약(T-P5-301 · SC-16 W2) — 계약 조각 packages/api-client/contract/fragments/model-w2.openapi.json(T-P5-402)의
 * DictComparePoint · DictCompareRow · DictCompareSum · DictCompareResult · DictCompareDownload와 operation 2개(dictionaryCompareChanges · dictionaryDownloadCompare),
 * 그리고 기존 조각에 x-adds-to로 더하는 칸(DictChangeSeqFields → DictChange.seq · ExportCreateAppendixFields · ExportAppendixFields → outputs ExportCreate · Export의 appendix).
 * 스키마는 조각 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 같은지는 test/entity-library/model-w2-contract.test.ts가 본다.
 */
const POINT_PATTERN = '^(start|now|pub[1-9][0-9]{0,5}|d(7|30)|\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d{1,6})?)?(Z|[+-]\\d{2}:\\d{2}))$';

export const DICT_COMPARE_SCHEMAS = {
  DictComparePoint: {
    type: 'object', additionalProperties: false, required: ['v', 'at', 'label'],
    properties: { v: { type: 'string', pattern: POINT_PATTERN }, at: { type: 'string', format: 'date-time' }, label: { type: 'string' } },
  },
  DictCompareRow: {
    type: 'object', additionalProperties: false, required: ['item', 'itemId', 'kind', 'res', 'n', 'det', 'last', 'docs'],
    description: '@neodb/domain DictCompareRow',
    properties: {
      item: { type: 'string' },
      itemId: { type: ['string', 'null'] },
      kind: { type: 'string', description: 'ApprovalItemKind(dict-changes 조각)' },
      res: { type: 'string', enum: ['added', 'added_retired', 'changed', 'retired', 'archived'] },
      n: { type: 'integer', minimum: 1, description: '변경 수' },
      det: { type: 'string', description: 'A → B — 필드마다 첫 변경의 이전 값 → 마지막 변경의 새 값(‘ / ’로)' },
      last: { type: 'string', format: 'date-time' },
      docs: { type: 'array', items: { type: 'string' }, description: '신청(결재 문서 id)' },
    },
  },
  DictCompareSum: {
    type: 'object', additionalProperties: false, required: ['added', 'added_retired', 'changed', 'retired', 'archived'],
    properties: {
      added: { type: 'integer', minimum: 0 }, added_retired: { type: 'integer', minimum: 0 }, changed: { type: 'integer', minimum: 0 },
      retired: { type: 'integer', minimum: 0 }, archived: { type: 'integer', minimum: 0 },
    },
  },
  DictCompareResult: {
    type: 'object', additionalProperties: false, required: ['a', 'b', 'points', 'why', 'rows', 'sum', 'summary', 'total', 'truncated'],
    properties: {
      a: { $ref: '#/components/schemas/DictComparePoint' },
      b: { $ref: '#/components/schemas/DictComparePoint' },
      points: { type: 'array', items: { $ref: '#/components/schemas/DictComparePoint' }, description: '고를 수 있는 시점(시각 순)' },
      why: { type: 'string', description: 'a ≥ b면 DICT_COMPARE_TEXT.order, 그 밖 빈 문자열' },
      rows: { type: 'array', items: { $ref: '#/components/schemas/DictCompareRow' } },
      sum: { $ref: '#/components/schemas/DictCompareSum' },
      summary: { type: 'string', description: 'dictCompareSummary — ‘<n>개 항목 · 추가 <a> · …’' },
      total: { type: 'integer', minimum: 0 },
      truncated: { type: 'boolean' },
    },
  },
  DictCompareDownload: {
    type: 'object', additionalProperties: false, required: ['a', 'b'],
    properties: { a: { type: 'string', pattern: POINT_PATTERN }, b: { type: 'string', pattern: POINT_PATTERN } },
  },
  /* ---- 산출물 부록(OUT-R05 · OUT-R03) — outputs ExportCreate · Export에 더하는 칸이 가리키는 스키마 ---- */
  ExportAppendix: {
    type: 'object', additionalProperties: false,
    properties: {
      rate: { type: 'boolean', default: false, description: '표준 준수율 요약' },
      unmap: { type: 'boolean', default: false, description: '미매핑 목록' },
    },
    description: '부록(OUT-R05) — rate 표준 준수율 요약(complianceOf — 모델 화면과 같은 계산) · unmap 미매핑 목록(rules complianceUnmapped · 열 UNMAPPED_HEADERS). 처음엔 꺼짐',
  },
  ExportAppendixWhy: {
    type: 'string', enum: ['image', 'dupRate', 'dupUnmap'],
    description: 'image 이미지 형식 · dupRate · dupUnmap 본문과 같은 결과(같은 결과 옵션 중복 제거 — OUT-R03)',
  },
} as const;

/** x-adds-to 칸 — 기존 스키마(dict-changes DictChange · outputs ExportCreate · Export)의 properties에 더한다 */
export const DICT_CHANGE_SEQ_PROP = {
  seq: { type: ['integer', 'null'], minimum: 1, description: '반영 순번(appr.doc_items.applied_seq) — 같은 반영 시각이면 작은 것이 먼저. 공표 행은 null' },
} as const;
export const EXPORT_CREATE_APPENDIX_PROP = { appendix: { $ref: '#/components/schemas/ExportAppendix' } } as const;
export const EXPORT_APPENDIX_PROP = {
  appendix: {
    type: 'object', additionalProperties: false, required: ['rate', 'unmap', 'dropped'],
    properties: {
      rate: { type: 'boolean' },
      unmap: { type: 'boolean' },
      dropped: {
        type: 'object', additionalProperties: false,
        properties: { rate: { $ref: '#/components/schemas/ExportAppendixWhy' }, unmap: { $ref: '#/components/schemas/ExportAppendixWhy' } },
      },
    },
  },
} as const;

const pointParam = (name: 'a' | 'b', description: string) => ({ name, in: 'query', required: false, description, schema: { type: 'string', pattern: POINT_PATTERN } }) as const;

export const DICT_COMPARE_OPS = {
  dictionaryCompareChanges: {
    summary: '사전 시점 비교(SC-16 W2) — 두 시점 사이 반영 변경을 항목 · 종류별로(BH-dict-history-023 ~ 025)',
    description:
      '권한: dict.view(전체). 원천 = dictionaryListChanges와 같은 반영 행(appr.doc_items status applied + documents done_at — 공표 행 제외) + 반영 순번 applied_seq(0045 — 같은 반영 시각이면 작은 것이 먼저). ' +
      'a · b = 시점 값(@neodb/domain DICT_COMPARE_POINT_RE — start · now · pub<n> · d7 · d30 · ISO 날짜-시각). 없으면 a = 현재 제정 차수 공표 시각(없으면 start), b = now. ' +
      '목록 값은 rules dictComparePoints, 풀기는 dictPointAt — 없는 차수 · 틀린 값은 400 VALIDATION_FORMAT(field a | b). 결과 = rules dictCompare(a 초과 · b 이하): rows(항목이 처음 나온 순) · sum · ' +
      'why(a ≥ b면 DICT_COMPARE_TEXT.order와 빈 rows — 400이 아니다, 화면이 경고 띠). rows가 DICT_COMPARE_LIMIT.rows(5000)를 넘으면 앞 5000줄과 truncated true.',
    params: { a: pointParam('a', '앞 시점(없으면 현재 제정 차수 공표 시각, 없으면 start)'), b: pointParam('b', '뒤 시점(없으면 now)') },
  },
  dictionaryDownloadCompare: {
    summary: '사전 시점 비교 결과 내려받기(CSV · 감사 — BH-dict-history-027)',
    description:
      '권한: dict.view. 본문 { a, b }는 비교와 같은 시점 값. CSV(UTF-8 BOM) = 첫 줄 dictCompareCsvTitle(<A 이름>, <B 이름>) → 머리 DICT_COMPARE_CSV_HEADERS → 행(결과 = DICT_COMPARE_RESULT_NAME). ' +
      '파일 이름 dictCompareFileName(<n>)(Content-Disposition, RFC 5987 filename*). 감사 ‘내려받기 — 사전 시점 비교’(두 시점 · 건수)를 남기고 실패하면 내려주지 않는다(500 SERVER_AUDIT_FAILED). ' +
      'a ≥ b 또는 결과 0건이면 409 CONFLICT_STATE detail { reason: order | empty }. 내려받을 때마다 감사(Idempotency-Key 없음).',
    ok: {
      description: 'CSV 파일',
      headers: { 'Content-Disposition': { description: "attachment; filename*=UTF-8''<dictCompareFileName>", schema: { type: 'string' } } },
      content: { 'text/csv': { schema: { type: 'string' } } },
    },
  },
} as const;
