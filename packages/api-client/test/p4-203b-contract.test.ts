import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { ERRORS } from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P4-203b(F-1441) — iam-me 조각에 더한 내 연락처 · 표시 이름 · 이메일 중복 검사 · 세션 · 세션 로그아웃 · 최근 로그인 · MyAccount.company.
 * 오류 문구는 목업 mypage.html 174 ~ 179줄(PROF_CHECK) 그대로, 쓰기는 행위자 헤더, 프로필 저장은 If-Match, 남의 세션은 404.
 */
type Json = Record<string, unknown>;
type Media = { schema: Json; examples?: Record<string, { value: { code: string; message: string; field?: string } }> };
type Op = { operationId: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Json>; parameters: Record<string, Json> } };
const IAM = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments/iam-me.openapi.json'), 'utf8')) as Doc;
const ops = Object.fromEntries(Object.entries(IAM.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));
const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'iam', components: IAM.components });
const v = (name: string, x: unknown) => ajv.validate({ $ref: `iam#/components/schemas/${name}` }, x) as boolean;
const ex = (o: Op, st: string) => Object.values(o.responses[st]?.content?.['application/json']?.examples ?? {}).map((e) => e.value);
const refs = (o: Op) => (o.parameters ?? []).map((p) => p.$ref);

describe('[T-P4-203b] iam-me 조각 — 마이페이지 프로필 · 보안(F-1441)', () => {
  it('새 operation 6개 — 경로 · 메서드 · 모두 @session', () => {
    expect(['iamGetMyProfile', 'iamSetMyProfile', 'iamCheckMyMail', 'iamGetMySessions', 'iamEndMySession', 'iamGetMyLogins'].map((id) => [id, ops[id]?.at, ops[id]?.['x-perm']])).toEqual([
      ['iamGetMyProfile', 'GET /api/v1/me/profile', '@session'],
      ['iamSetMyProfile', 'PUT /api/v1/me/profile', '@session'],
      ['iamCheckMyMail', 'GET /api/v1/me/profile/mail-check', '@session'],
      ['iamGetMySessions', 'GET /api/v1/me/sessions', '@session'],
      ['iamEndMySession', 'POST /api/v1/me/sessions/end', '@session'],
      ['iamGetMyLogins', 'GET /api/v1/me/logins', '@session'],
    ]);
  });

  it('[BH-mypage-005][BH-mypage-006][BH-mypage-007][BH-mypage-008] 프로필 저장 — 오류 코드 · 칸 · 문구가 목업 그대로, If-Match + 행위자 헤더', () => {
    const o = ops.iamSetMyProfile!;
    expect(refs(o)).toEqual(['#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
    for (const c of ['VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'SERVER_AUDIT_FAILED', 'SESSION_ACTOR_MISMATCH']) expect(o['x-errors']).toContain(c);
    const e400 = ex(o, '400').map((e) => [e.code, e.field, e.message]);
    expect(e400).toContainEqual(['VALIDATION_REQUIRED_INPUT', 'dispName', '표시 이름을 입력하세요']);
    expect(e400).toContainEqual(['VALIDATION_FORMAT', 'phone', '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)']);
    expect(e400).toContainEqual(['VALIDATION_FORMAT', 'mail', '이메일 형식이 맞지 않습니다']);
    expect(ex(o, '409').map((e) => [e.code, e.field, e.message])).toContainEqual(['CONFLICT_DUPLICATE', 'mail', '다른 사용자가 쓰는 이메일입니다']);
    // 예시의 상태 = domain ERRORS의 상태
    for (const st of ['400', '401', '403', '409', '500']) for (const e of ex(o, st)) expect(String(ERRORS[e.code as keyof typeof ERRORS]?.status), `${st} ${e.code}`).toBe(st);
  });

  it('[BH-mypage-004] 프로필 본문 · 응답 모양 — 세 칸 모두 필수, 남을 고르는 칸 없음', () => {
    expect(v('MyProfileBody', { dispName: '김모델', phone: '010-1234-5678', mail: 'kim@example.go.kr' })).toBe(true);
    expect(v('MyProfileBody', { dispName: '김모델', phone: '010-1234-5678' })).toBe(false);
    expect(v('MyProfileBody', { dispName: '김모델', phone: '', mail: 'a@b.c', userId: 'tda' })).toBe(false);
    expect(v('MyProfile', { dispName: '김모델', phone: '', mail: 'kim@example.go.kr', rev: 1 })).toBe(true);
    expect(v('MyProfile', { dispName: '김모델', phone: '', mail: 'kim@example.go.kr', rev: 0 })).toBe(false);
    expect(v('MailCheck', { mail: 'a@b.c', taken: true })).toBe(true);
    expect(refs(ops.iamCheckMyMail!)).toEqual(['#/components/parameters/MailQuery']);
  });

  it('[BH-mypage-048][BH-mypage-049] 세션 — 목록 모양 · 로그아웃은 sessionId + 행위자 헤더, 남의 세션 · 끝난 세션은 404', () => {
    const s = { id: 'a1b2c3', device: 'Windows · Chrome', ip: '10.12.3.41', lastSeen: '2026-12-14T08:52:00Z', current: true };
    expect(v('MySessions', { items: [s, { ...s, id: 'd4', ip: null, current: false }] })).toBe(true);
    expect(v('MySessions', { items: [{ ...s, token: 'x' }] })).toBe(false);
    const o = ops.iamEndMySession!;
    expect(refs(o)).toEqual(['#/components/parameters/SessionId', '#/components/parameters/ActorId']);
    expect(o['x-errors']).toEqual(expect.arrayContaining(['NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'SERVER_AUDIT_FAILED', 'SESSION_ACTOR_MISMATCH']));
    expect(ex(o, '404').map((e) => e.code)).toEqual(['NOT_FOUND']);
    expect(IAM.components.parameters.SessionId).toMatchObject({ in: 'query', required: true });
  });

  it('[BH-mypage-050] 최근 로그인 — 일시 · IP · 결과(ok · failed)', () => {
    expect(v('MyLogins', { items: [{ at: '2026-12-14T08:52:00Z', ip: '10.12.3.41', result: 'ok' }, { at: '2026-12-13T08:47:00Z', ip: null, result: 'failed' }] })).toBe(true);
    expect(v('MyLogins', { items: [{ at: '2026-12-14T08:52:00Z', ip: '10.12.3.41', result: 'denied' }] })).toBe(false);
  });

  it('[BH-mypage-003] MyAccount에 회사명(company) 필수', () => {
    const s = IAM.components.schemas.MyAccount as { required: string[]; properties: Record<string, Json> };
    expect(s.required).toContain('company');
    expect(s.properties.company).toMatchObject({ type: 'string' });
  });
});
