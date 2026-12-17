// 표준 맞추기(API) 준비 도우미 — dictionary-p3cov(-b) · rbac/p4-bypass가 같이 쓴다(T-P6-R01, D-180).
// 가져온 속성은 이름 기준 표준 상태 s(ok · comb · unreg)를 갖는다(목업 import.html 253줄 attrOf s: stdOf · app.js 1912 `s==='ok'` → 표준).
// 그래서 용어 이름과 같은 논리명으로 가져온 속성은 이미 표준(ok)이고 ‘사전에 있음’(okapply) 행이 생기지 않는다 —
// 확정 신청이 목적인 준비는 그대로 진행하고, okapply 행이 있으면(조합 이름 · 그려 넣은 속성) 그 용어를 적용한다.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { ok } from './p3cov-data';

type Row = { itemId: string; kind: string; st: string; termId: string | null; proposal?: { termId?: string } | null };

/**
 * 작업 버전의 속성을 표준 상태로 맞춘다(조회 → 미리보기 → 적용).
 * - 목록은 worker 판정 투영이 그 영역을 돈 뒤에 채워진다 — 속성 행이 잡힐 때까지 기다린다(60초 상한).
 * - ‘사전에 있음’(okapply) 속성이 있으면 그 용어를 적용하고 끝.
 * - 없으면 속성 행이 모두 표준(ok)일 때만 그대로 끝(이미 표준 — 적용할 것 없음). 그 밖(미준수 · 규칙 위반 등)은 준비 실패로 던진다.
 * 반환 = 적용한 속성 수(0이면 이미 표준이었음)
 */
export async function alignAreaApi(req: APIRequestContext, area: string): Promise<number> {
  const vs = (await ok<{ items: Array<{ ver: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
  const v = vs.find((x) => x.state === 'edit');
  if (!v) throw new Error(`작업 버전 없음: ${area}`);
  const path = `/api/v1/areas/${area}/versions/${v.ver}/std-align`;
  let all: Row[] = [];
  let attrs: Row[] = [];
  let rows: Row[] = [];
  for (let i = 0; i < 60; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1_000));
    all = (await ok<{ items: Row[] }>(await req.get(`${path}?limit=200`), '표준 맞추기 목록')).items;
    attrs = all.filter((r) => r.kind === 'attr');
    rows = attrs.filter((r) => r.st === 'okapply');
    if (rows.length || (attrs.length && attrs.every((r) => r.st === 'ok'))) break;
  }
  if (!rows.length) {
    if (attrs.length && attrs.every((r) => r.st === 'ok')) return 0;
    throw new Error(`표준 맞추기: 60초 뒤에도 ‘사전에 있음’ 속성도, 모두 표준인 속성 목록도 없음(${area}) — ${JSON.stringify(attrs.map((r) => r.st))} ${JSON.stringify(all).slice(0, 600)}`);
  }
  const picks = rows.map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'apply_term', termId: r.termId ?? r.proposal?.termId }));
  const pv = await ok<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await req.post(`${path}/preview`, { data: { picks } }), '표준 맞추기 미리보기');
  const was = new Map(pv.changes.map((c) => [c.itemId, c.was]));
  await ok(
    await req.post(`${path}/apply`, { headers: { 'idempotency-key': randomUUID() }, data: { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: was.get(p.itemId) })) } }),
    '표준 맞추기 적용',
  );
  return rows.length;
}
