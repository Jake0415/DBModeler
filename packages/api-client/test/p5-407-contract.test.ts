import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SYSCOL_AUDIT } from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-407 계약 보강 — ① 시스템 컬럼 빼기 [되돌리기](F-1690 · BH-settings-161): 별도 operation systemLifeRestoreColumn —
 * 원래 위치 · 원래 값(옛 기본 줄 termId null 포함)을 서버가 빼기 감사 기록에서 읽어 되살린다(화면이 값을 보내지 않음 — 사전 용어로만 더하는 규칙을 우회하지 못하게).
 * ② dict-links entityTerms[].active(F-1685 · BH-model-537).
 */
type Schema = { $ref?: string; type?: string; required?: string[]; properties?: Record<string, Schema>; items?: Schema; description?: string };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>;
  requestBody?: unknown;
  responses: Record<string, { headers?: Record<string, unknown>; content?: Record<string, { schema?: Schema; examples?: Record<string, { value: { code: string } }> }> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const read = (f: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${f}`), 'utf8')) as Doc;
const W2 = read('model-w2.openapi.json');
const P3 = read('model-p3.openapi.json');

describe('[T-P5-407] 시스템 컬럼 복원 operation', () => {
  const op = W2.paths['/api/v1/system-columns/cols/{name}/restore']?.post;

  it('[BH-settings-161] POST /system-columns/cols/{name}/restore — settings · 컬럼명 경로 · If-Match · 행위자 · 본문 없음 · 200 SystemColumnsW2 + ETag', () => {
    expect(op?.operationId).toBe('systemLifeRestoreColumn');
    expect(op!['x-perm']).toBe('settings');
    expect(op!.parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/ColName', '#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
    expect(op!.requestBody).toBeUndefined();
    expect(op!.responses['200']!.content!['application/json']!.schema).toEqual({ $ref: '#/components/schemas/SystemColumnsW2' });
    expect(Object.keys(op!.responses['200']!.headers ?? {})).toEqual(['ETag']);
  });

  it('[BH-settings-161] 오류 — 되살릴 빼기 기록이 없으면 404 NOT_FOUND · 옛 rev 409 · 감사 실패 500, 설명에 원래 위치 · 값 · 감사 글', () => {
    expect(op!['x-errors']).toEqual(expect.arrayContaining(['NOT_FOUND', 'CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'SESSION_ACTOR_MISMATCH', 'FORBIDDEN']));
    expect(op!.responses['404']!.content!['application/json']!.examples!.NOT_FOUND!.value.code).toBe('NOT_FOUND');
    expect(SYSCOL_AUDIT.restore).toBe('설정 변경 — 시스템 컬럼 빼기 되돌림');
    for (const s of [SYSCOL_AUDIT.restore, '원래 위치', 'termId null', '무변경']) expect(op!.description).toContain(s);
  });
});

describe('[T-P5-407] 라이브러리 공통 묶음 원천 없음(D-173)', () => {
  it('[BH-model-550] modelListEntityLibrary — 서버는 COMMON_GROUP_AREA 행을 싣지 않는다(설명 · 예시), 칸은 호환용으로 남는다', () => {
    const op = W2.paths['/api/v1/systems/{code}/entity-library']!.get!;
    expect(op.description).toContain('서버는 COMMON_GROUP_AREA(_common) 행을 싣지 않는다');
    expect(JSON.stringify(op.responses['200'])).not.toContain('"_common"');
    expect(W2.components.schemas.LibraryEntry!.properties!.areaId!.description).toContain('D-173');
    expect(W2.components.schemas.LibraryEntry!.properties!.common).toBeDefined();
  });
});

describe('[T-P5-407] dict-links entityTerms[].active', () => {
  it('[BH-model-537] active boolean 필수 — 준수율 판정(rules entityTermActive)과 같은 판정', () => {
    const item = P3.components.schemas.ModelDictLinks!.properties!.entityTerms!.items!;
    expect(item.required).toEqual(['id', 'phys', 'active']);
    expect(item.properties!.active!.type).toBe('boolean');
    expect(item.properties!.active!.description).toContain('entityTermActive');
  });
});
