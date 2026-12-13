// org 조각과 화면의 얇은 타입(apps/web/src/pages/settings/org/orgApi.ts)이 어긋나지 않았는지 — 조각 JSON을 읽어 operation 경로 · 메서드와
// 화면이 읽는 응답의 필수 칸 · 보내는 본문의 칸을 비교한다(조정자 결정 2026-12-13 — 102 병합 뒤 생성 타입으로 바꾸면 이 시험도 지운다, F-1355).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ORG_OPS } from '../src/pages/settings/org/orgApi';
import { adminReq, project } from './orgServer';

type Schema = { required?: string[]; properties?: Record<string, unknown>; $ref?: string };
type Doc = { paths: Record<string, Record<string, { operationId: string; requestBody?: { content: Record<string, { schema: Schema }> } }>>; components: { schemas: Record<string, Schema> } };
const read = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../packages/api-client/contract/fragments/${name}`, import.meta.url)), 'utf8')) as Doc;
const org = read('org.openapi.json');
const appr = read('approvals.openapi.json');
const S = org.components.schemas;
const keysOf = (n: string) => Object.keys(S[n]!.properties ?? {}).sort();

describe('[SC-40][N-03] org 조각 ↔ 화면 orgApi', () => {
  it('operationId마다 경로 · 메서드가 조각과 같다', () => {
    const found: Record<string, { method: string; url: string }> = {};
    for (const [url, ops] of Object.entries(org.paths)) for (const [m, op] of Object.entries(ops)) found[op.operationId] = { method: m.toUpperCase(), url };
    for (const [id, op] of Object.entries(ORG_OPS)) expect(found[id], id).toEqual(op);
  });
  it('응답 칸 — 화면 고정물(Project · AdminRequest)이 조각의 필수 칸을 모두 갖고 그 밖 칸이 없다', () => {
    expect(Object.keys(project({ id: 'PJ-01' })).sort()).toEqual([...S.Project!.required!].sort());
    expect(Object.keys(adminReq({ id: 'ar-1' })).sort()).toEqual([...S.AdminRequest!.required!].sort());
    expect(keysOf('OrgInfo')).toEqual(['dictName', 'name', 'rev', 'updatedAt', 'updatedBy']);
    expect(keysOf('ProjectClosePlan')).toEqual(['areas', 'batches', 'docs', 'heirs', 'inner', 'project', 'stop']);
    expect(keysOf('ProjectCloseResult')).toEqual(['areas', 'batches', 'docs', 'heir', 'project', 'stopped', 'unlinked']);
    expect(keysOf('ProjectUpdateResult')).toEqual(['project', 'usersUpdated']);
    expect(keysOf('PendingAdminRequest')).toEqual(['id', 'kind', 'no', 'until']);
    expect(keysOf('AdminRequestPage')).toEqual(['items', 'nextCursor', 'waitMine']);
  });
  it('본문 칸 — 화면이 보내는 칸이 조각 본문 스키마와 같다', () => {
    expect(keysOf('OrgInfoBody')).toEqual(['dictName', 'name']);
    expect(keysOf('ProjectCreate')).toEqual(['from', 'kind', 'name', 'systems', 'to', 'vendor']);
    expect([...S.ProjectCreate!.required!].sort()).toEqual(['from', 'kind', 'name', 'systems', 'to']);
    expect(keysOf('ProjectUpdate')).toEqual(['to']);
    expect(keysOf('ProjectClose')).toEqual(['heir', 'pick', 'why']);
  });
  it('결재 정책 저장 응답에 adminRequest(PendingAdminRequest)가 더해진다(x-adds-to)', () => {
    const adds = (S.PendingAdminRequest as { 'x-adds-to'?: string[] })['x-adds-to'] ?? [];
    expect(adds).toContain('approvals.openapi.json#/components/schemas/ApprovalPolicy');
    expect(Object.keys(appr.components.schemas.ApprovalPolicyUpdate!.properties ?? {}).sort()).toEqual(['finalDict', 'selfAppr', 'why']);
  });
});
