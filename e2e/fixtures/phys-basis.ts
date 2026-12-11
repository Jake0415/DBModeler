// 확정 신청 준비 — 물리에 반영하지 않은 논리 변경이 있으면 신청이 막힌다(BH-model-502 · T-P3-014b).
// 편집자가 작업본을 한 번 열면 그때 내용이 물리 기준이 되므로(목업 model.html 2764), 그 뒤 편집한 시험은 신청 전에 [물리에 반영]과 같은 일을 한다.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';

/** [물리에 반영](POST phys-basis) — 기준이 아직 없으면(아무도 열지 않은 작업본) 대기도 없으므로 아무것도 하지 않는다 */
export async function reflectPhysFor(req: APIRequestContext, area: string, ver: number): Promise<void> {
  const url = `/api/v1/areas/${area}/versions/${ver}/phys-basis`;
  const g = await req.get(url);
  expect(g.status(), `물리 기준 읽기 — ${await g.text()}`).toBe(200);
  const hash = ((await g.json()) as { basis: { hash: string } | null }).basis?.hash ?? null;
  if (!hash) return;
  const r = await req.post(url, { headers: { 'idempotency-key': randomUUID() }, data: { expectHash: hash } });
  expect(r.status(), `물리에 반영 — ${await r.text()}`).toBe(200);
}
