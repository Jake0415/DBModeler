// 표준 맞추기(API) 준비 도우미 — dictionary-p3cov(-b) · rbac/p4-bypass가 같이 쓴다(T-P6-R01, D-180).
// 가져온 속성은 이름 기준 표준 상태 s(ok · comb · unreg)를 갖는다(목업 import.html 253줄 attrOf s: stdOf · app.js 1912 `s==='ok'` → 표준).
// 그래서 용어 이름과 같은 논리명으로 가져온 속성은 이미 표준(ok)이고 ‘사전에 있음’(okapply) 행이 생기지 않는다 —
// 확정 신청이 목적인 준비는 그대로 진행하고, okapply 행이 있으면(조합 이름 · 그려 넣은 속성) 그 용어를 적용한다.
// T-P6-602(F-1761 · F-1762): 투영 머리가 최신(stale false)일 때만 판단하고 모든 쪽(nextCursor)을 읽는다 ·
// 적용 응답의 applied · review로 실제 적용 건수를 확인한다(요청 행 수를 그대로 돌려주지 않는다).
import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { ok } from './p3cov-data';

type Row = { itemId: string; kind: string; st: string; termId: string | null; proposal?: { termId?: string } | null };
type Head = { state: string; stale: boolean };
type ListPage = { head: Head; items: Row[]; nextCursor: string | null };
type ApplyResult = { applied: number; review: Array<{ itemId: string; kind: string; why: string }> };

/** 표준 맞추기 목록 전체(모든 쪽)와 그때의 투영 머리. 쪽을 읽는 사이 머리가 다시 낡으면 stale true로 돌려준다. */
export async function readAllStdAlign(req: APIRequestContext, path: string): Promise<{ head: Head; items: Row[] }> {
  const items: Row[] = [];
  let cursor: string | null = null;
  let stale = false;
  let head: Head | null = null;
  for (let page = 0; page < 100; page++) {
    const q: string = cursor ? `?limit=500&cursor=${encodeURIComponent(cursor)}` : '?limit=500';
    const res: ListPage = await ok<ListPage>(await req.get(`${path}${q}`), '표준 맞추기 목록');
    head = head ?? res.head;
    if (res.head.stale) stale = true;
    items.push(...res.items);
    cursor = res.nextCursor;
    if (!cursor) return { head: { ...(head as Head), stale: stale || (head as Head).stale }, items };
  }
  throw new Error(`표준 맞추기 목록: 100쪽을 넘음(${path})`);
}

/**
 * 작업 버전의 속성을 표준 상태로 맞춘다(조회 → 미리보기 → 적용).
 * - 목록은 worker 판정 투영이 그 영역을 돈 뒤에 채워진다 — 투영 머리가 최신(stale false)이고 속성 행이 잡힐 때까지 기다린다(60초 상한).
 *   판단은 모든 쪽의 속성 행으로 한다(첫 쪽만 보지 않는다, F-1761).
 * - ‘사전에 있음’(okapply) 속성이 있으면 그 용어를 적용하고, 적용 응답의 applied가 요청 수와 같고 review가 비었는지 확인한다(F-1762).
 * - 없으면 속성 행이 모두 표준(ok)일 때만 그대로 끝(이미 표준 — 적용할 것 없음). 그 밖(미준수 · 규칙 위반 등)은 준비 실패로 던진다.
 * 반환 = 실제 적용한 속성 수(0이면 이미 표준이었음)
 */
export async function alignAreaApi(req: APIRequestContext, area: string): Promise<number> {
  const vs = (await ok<{ items: Array<{ ver: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
  const v = vs.find((x) => x.state === 'edit');
  if (!v) throw new Error(`작업 버전 없음: ${area}`);
  const path = `/api/v1/areas/${area}/versions/${v.ver}/std-align`;
  let last: { head: Head; items: Row[] } = { head: { state: 'building', stale: true }, items: [] };
  let attrs: Row[] = [];
  let rows: Row[] = [];
  let settled = false;
  for (let i = 0; i < 60; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1_000));
    last = await readAllStdAlign(req, path);
    if (last.head.stale) continue;
    attrs = last.items.filter((r) => r.kind === 'attr');
    rows = attrs.filter((r) => r.st === 'okapply');
    if (rows.length || (attrs.length && attrs.every((r) => r.st === 'ok'))) {
      settled = true;
      break;
    }
  }
  if (!settled) {
    throw new Error(
      `표준 맞추기: 60초 뒤에도 최신 판정에 ‘사전에 있음’ 속성도, 모두 표준인 속성 목록도 없음(${area}) — head ${JSON.stringify(last.head)} ` +
        `${JSON.stringify(last.items.filter((r) => r.kind === 'attr').map((r) => r.st))} ${JSON.stringify(last.items).slice(0, 600)}`,
    );
  }
  if (!rows.length) return 0;
  const picks = rows.map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'apply_term', termId: r.termId ?? r.proposal?.termId }));
  const pv = await ok<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await req.post(`${path}/preview`, { data: { picks } }), '표준 맞추기 미리보기');
  const was = new Map(pv.changes.map((c) => [c.itemId, c.was]));
  const res = await ok<ApplyResult>(
    await req.post(`${path}/apply`, { headers: { 'idempotency-key': randomUUID() }, data: { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: was.get(p.itemId) })) } }),
    '표준 맞추기 적용',
  );
  if (res.applied !== picks.length || res.review.length) {
    throw new Error(`표준 맞추기 적용 누락(${area}): 요청 ${picks.length}건 · 적용 ${res.applied}건 · 재검토 ${JSON.stringify(res.review)}`);
  }
  return res.applied;
}
