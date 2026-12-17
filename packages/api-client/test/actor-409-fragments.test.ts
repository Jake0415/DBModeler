import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { ACTOR_MISMATCH_CODE, ACTOR_MISMATCH_REASONS, needsActorHeader } from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * [F-721] TP3001-01(T-P3-001 수정 1) — 모든 계약 조각의 행위자 확인 대상 쓰기 operation은 409 응답 스키마가
 * SESSION_ACTOR_MISMATCH 본문(detail.reason = missing · mismatch)을 받아야 한다. 409 전용 스키마(oneOf)를 쓰는 operation이
 * 새 오류를 설명에만 적고 스키마에서 빠뜨리는 일을 막는다.
 */
type Json = Record<string, unknown>;
const DIR = resolve(PACKAGE_ROOT, 'contract/fragments');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.openapi.json')).sort();
const WRITE = ['post', 'put', 'patch', 'delete'];
const bodies = ACTOR_MISMATCH_REASONS.map((reason) => ({
  code: ACTOR_MISMATCH_CODE,
  message: '요청을 처리하지 않았습니다. 이 화면을 연 뒤 로그인한 계정이 바뀌었습니다. 화면을 새로 고친 뒤 다시 하세요',
  detail: { reason },
}));

function deref(doc: Json, v: unknown): unknown {
  let cur = v as Json | undefined;
  for (let i = 0; i < 10 && cur && typeof cur.$ref === 'string'; i++) {
    cur = (cur.$ref as string).split('/').slice(1).reduce<unknown>((a, k) => (a as Json | undefined)?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], doc) as Json | undefined;
  }
  return cur;
}

/** 조각 하나의 행위자 대상 쓰기 operation — operationId · 409 스키마 검사 함수 */
function targets(file: string) {
  const doc = JSON.parse(readFileSync(resolve(DIR, file), 'utf8')) as Json;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'frag', components: doc.components ?? {} });
  const out: { opId: string; validate: (b: unknown) => boolean; examples: Json }[] = [];
  for (const [path, raw] of Object.entries((doc.paths ?? {}) as Json)) {
    const item = deref(doc, raw) as Json;
    for (const m of WRITE) {
      const op = item[m] as Json | undefined;
      if (!op || !needsActorHeader(m.toUpperCase(), path)) continue;
      const res = deref(doc, (op.responses as Json)['409']) as Json | undefined;
      const media = (res?.content as Json | undefined)?.['application/json'] as Json | undefined;
      const schema = JSON.parse(JSON.stringify(media?.schema ?? { not: {} }).replace(/"#\/components/g, '"frag#/components'));
      const fn = ajv.compile(schema);
      out.push({ opId: String(op.operationId), validate: (b) => fn(b) as boolean, examples: (media?.examples ?? {}) as Json });
    }
  }
  return out;
}

const ALL = FILES.flatMap((f) => targets(f).map((t) => ({ file: f, ...t })));

describe('[F-721] 409 응답 스키마가 행위자 확인 거절 본문을 받는다(TP3001-01)', () => {
  it('[F-721] 대조 대상 — 조각 33개(T-P5-402 model-w2 쓰기 5개 · T-P5-101 model-imports DDL 올리기 1개 · model-work-cross-area 영역 이동 1개 · T-P5-001 iam-users 쓰기 2개 · home 쓰기 없음 · T-P5-202 dbcat 쓰기 8개 · T-P4-201 iam-me 쓰기 2개 + T-P4-203b 2개 · org 역할 변경 요청 쓰기 2개 · T-P4-301 auth-sso 쓰기 3개 — 공개 비상 로그인 · SAML 돌아오기는 제외 · T-P4-101 org 쓰기 10개 · T-P3-056 dict-version — 쓰기 없음)의 행위자 대상 쓰기 operation 104개(T-P3-601 common-editions 5개 · term-analysis 3개 · T-P3-901 codes 1개 · T-P3-401 datatypes 9개 · T-P3-301 rules 4개 · domain-groups 3개 · T-P3-201 candidates 5개 · dict-publish 3개 · T-P3-011 model-p3 2개 · T-P3-701 notify 2개 · T-P3-101 dict-batch 8개 · T-P3-004 approvals 실행 취소 · 반려 표시 재검사 + client-audit 1개 추가)', () => {
    expect(FILES).toHaveLength(36); // T-P6-102 audit-log 조각(쓰기 없음 — 목록 · 내보내기 GET) · ops 조각(쓰기 1개 — opsAckAlert) + T-P6-101 area-life 조각(쓰기 9개 — 정리 · 다시 사용 · 되살리기 · 영구 삭제 · 자동 영구 삭제 · 옮기기 · 복제 · 모두 처리 · 정리 요청)
    expect(ALL).toHaveLength(126); // T-P6-102 ops opsAckAlert 1개 + T-P6-101 area-life 9개 +// T-P5-407 systemLifeRestoreColumn · T-P5-402 modelRegisterLibraryEntity · modelUnregisterLibraryEntity · systemLifeAddColumn · systemLifeRemoveColumn · dictionaryDownloadCompare · T-P5-208 dbcatImportPreview · dbcatImport · T-P5-101 modelImportsUploadDdl · modelEntitiesMove · T-P4-203b iamSetMyProfile · iamEndMySession · T-P5-202 dbcat 8개 · T-P5-001 iamDeleteUser · iamChangeUserAuth
  });

  it.each(ALL.map((t) => [`${t.file} ${t.opId}`, t] as const))('[F-721] %s — missing · mismatch 본문이 409 스키마에 맞는다', (_n, t) => {
    for (const b of bodies) expect(t.validate(b), `${t.opId} ${b.detail.reason}`).toBe(true);
  });

  it('[F-721] 409 전용 스키마를 쓰던 5개 operation은 분기(SessionActorMismatchError)로 받고, 다른 코드 · 다른 reason · detail 없는 본문은 그 분기로 받지 않는다', () => {
    const five = ['modelVersionsSetWork', 'modelVersionsStartNext', 'modelCheckpointRestore', 'stdAlignPreview', 'stdAlignApply'];
    for (const id of five) {
      const t = ALL.find((x) => x.opId === id)!;
      expect(t, id).toBeDefined();
      const reasons = Object.values(t.examples).map((e) => ((e as Json).value as Json)).filter((v) => v.code === ACTOR_MISMATCH_CODE).map((v) => (v.detail as Json).reason);
      expect(reasons.sort(), id).toEqual(['mismatch', 'missing']);
      expect(t.validate({ code: ACTOR_MISMATCH_CODE, message: 'm', detail: { reason: 'other' } }), id).toBe(false);
      expect(t.validate({ code: ACTOR_MISMATCH_CODE, message: 'm' }), id).toBe(false);
      expect(t.validate({ code: 'NOT_A_CODE', message: 'm', detail: { reason: 'missing' } }), id).toBe(false);
    }
  });

  it('[F-721] 409 예시는 모두 그 operation의 409 스키마에 맞는다', () => {
    for (const t of ALL) for (const [k, e] of Object.entries(t.examples)) expect(t.validate((e as Json).value), `${t.opId} ${k}`).toBe(true);
  });
});
