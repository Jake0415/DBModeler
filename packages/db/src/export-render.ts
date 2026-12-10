/**
 * 공식 ERD 렌더 일회 토큰 소비(T-P3-501 TP3501-01 · D-095 ③) — 렌더 입력 API(GET /api/v1/exports/{id}/render-input?rt=)가
 * 서명 · 경로 id · 만료 검사(@neodb/domain parseErdRenderToken · checkErdRenderClaims)를 통과한 뒤 부른다.
 * UPDATE 한 줄이 nonce를 비우므로 같은 토큰을 동시에 두 번 써도 하나만 1행이다(행 잠금 — 두 번째는 다시 읽은 행에서 nonce가 이미 null).
 * 0행이면 API는 행을 다시 읽어 없음 = 404, running 아님 = 409 notRunning, 그 밖 = 409 consumed(ERD_RENDER_TOKEN_REJECTS).
 */
export const ERD_RENDER_CONSUME_SQL =
  "update outputs.exports set render_nonce = null where id = $1 and render_nonce = $2 and status = 'running' and kind = 'erd' returning id";

interface RowCountQueryable {
  query(text: string, values: unknown[]): Promise<{ rowCount: number | null }>;
}

/** nonce를 소비했으면 true(첫 사용), 아니면 false */
export async function consumeErdRenderNonce(db: RowCountQueryable, exportId: string, nonce: string): Promise<boolean> {
  const r = await db.query(ERD_RENDER_CONSUME_SQL, [exportId, nonce]);
  return r.rowCount === 1;
}
