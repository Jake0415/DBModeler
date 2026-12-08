import { createHash, randomUUID } from 'node:crypto';

// 통합 시험 도우미 — 0009 뒤 model 결재 문서는 스냅샷(snapshot_id · snapshot_hash)이 필수라 문서를 넣는 시험이 함께 쓴다.
interface Q { query<R = unknown>(text: string, values?: unknown[]): Promise<{ rows: R[] }> }

export const hashOf = (s: string): string => createHash('sha256').update(s).digest('hex');

/** 명명 템플릿 · 시스템 · 영역을 만들고 영역 id(ver 1 · edit — 0004 트리거)를 돌려준다. 같은 시스템 코드는 한 번만 만든다 */
export async function ensureArea(db: Q, o: { system?: string; area?: string } = {}): Promise<string> {
  const sys = o.system ?? 'SNAP';
  await db.query(`insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by)
    values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing`);
  await db.query(`insert into catalog.systems (code, name, dbms, schema_name) values ($1, $1 || ' 시스템', 'Oracle', $1) on conflict do nothing`, [sys]);
  const r = await db.query<{ id: string }>('insert into catalog.areas (system_code, name) values ($1, $2) returning id', [sys, o.area ?? `영역-${randomUUID().slice(0, 8)}`]);
  return r.rows[0]!.id;
}

/** 스냅샷 한 행(앱 계정으로 넣는다 — 권한도 함께 확인) */
export async function insertSnapshot(db: Q, o: { areaId: string; ver?: number; hash?: string; seq?: number; by?: string; checkVer?: number }): Promise<{ id: string; hash: string }> {
  const hash = o.hash ?? hashOf(randomUUID());
  const r = await db.query<{ id: string }>(
    // check_ver = 신청 때 검수 기준 판(0011 — submit이면 필수)
    `insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [o.areaId, o.ver ?? 1, hash, JSON.stringify({ schemaVer: 1, entities: [], relations: [], views: [], memos: [] }), o.seq ?? 1, o.by ?? 'tmod', o.checkVer ?? 3],
  );
  return { id: r.rows[0]!.id, hash };
}
