// 확정 신청 준비 — 물리에 반영하지 않은 논리 변경이 있으면 신청이 막힌다(BH-model-502 · T-P3-014b).
// 편집자가 작업본을 한 번 열면 그때 내용이 물리 기준이 되므로(목업 model.html 2764), 그 뒤 편집한 시험은 신청 전에 [물리에 반영]과 같은 일을 한다.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';

/**
 * 처음 물리 기준이 서버에 잡힐 때까지(목업 model.html 2764 · 2924) — 기준 없는 작업본을 편집자가 처음 열면 화면이 지금 저장본을 기준으로 보내고,
 * 그 응답이 올 때까지 편집을 보류한다(TP6R06-03 · ‘물리 기준을 잡는 중입니다’ 토스트). 시험 본문이 그 보류에 걸리지 않게 준비 단계에서
 * 편집자 화면으로 작업본을 연 뒤 이것으로 기준 · 본문이 저장됐음을 확인한다(선례 model-g6b03 basisReady · TP6G6R1-01). 화면을 여는 것은 호출자.
 */
export async function physBasisReady(req: APIRequestContext, area: string): Promise<void> {
  const vr = await req.get(`/api/v1/areas/${area}/versions`);
  expect(vr.status(), `버전 목록 — ${await vr.text()}`).toBe(200);
  const v = ((await vr.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  await expect
    .poll(async () => {
      const r = await req.get(`/api/v1/areas/${area}/versions/${v!.ver}/phys-basis`);
      const b = r.ok() ? ((await r.json()) as { basis?: { hash?: string } | null; model?: unknown }) : null;
      return b?.basis?.hash && b.model ? b.basis.hash : null;
    }, { message: '처음 물리 기준(기준 · 본문)', timeout: 30_000 })
    .not.toBeNull();
}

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
