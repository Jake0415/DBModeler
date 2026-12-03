import { HttpStatus, Injectable } from '@nestjs/common';
import { and, desc, gte, inArray, like, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { ROLE_NAME, apiError, type Actor } from '@neodb/domain';
import { permOf } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError } from '../common/errors.js';
import { AUDITOR_ACT_RULES, PURGE_ACT, actsOfKind, kindOfAct, type AuditListKind } from './kinds.js';
import { encodeAuditCursor, escapeLike, periodRange, type AuditListQuery } from './query.js';
import { auditViewScope, type AuditViewScope } from './scope.js';

const t = schema.auditEvents;

/** at을 DB 정밀도(마이크로초) 그대로 UTC 글자로 — 커서가 밀리초로 잘려 같은 밀리초의 행을 빠뜨리거나 겹치지 않게 */
const AT_TEXT = sql<string>`to_char(${t.at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** 검색 칸 — 사용자(이름 · 아이디) · 내용(act) · 대상 · 사유. 목업 r.txt = [who, kind, tgt, what, why] */
const SEARCH_FIELDS = [t.actorName, t.actorId, t.act, t.target, t.why];

export interface AuditListItem {
  id: string;
  at: string;
  actor: { id: string | null; name: string | null };
  act: string;
  target: string;
  why: string;
  /** 종류(목업 칩) — 대응 없는 act는 null(전체에서만) */
  kind: AuditListKind | null;
  /** 관리 / 업무 구분(감사 행 kind) */
  category: 'admin' | 'work';
  result: 'ok' | 'denied' | 'failed';
  /** 대리였다면 원 담당자 ID */
  for: string | null;
  sysCode: string | null;
  ip: string | null;
  /** 바뀐 칸 이름(전후 값은 목록에 넣지 않는다) */
  changed: string[];
}

export interface AuditListPage {
  items: AuditListItem[];
  nextCursor: string | null;
  counts: {
    /** 기간 안 전체(보는 사람 범위 안) */
    inPeriod: number;
    /** 기간 안에서 종류 · 검색까지 맞은 수 */
    matched: number;
    /** 기간보다 오래된 기록 수(목업 ‘더 오래된 기록 n건’) — 전체 기간이면 0 */
    older: number;
  };
}

/** 보는 사람 범위 — 영구 삭제는 늘 빼고, 감리는 내려받기 · 공표 · 사전 반영만 */
function scopeCond(scope: Exclude<AuditViewScope, 'none'>): SQL {
  const base = ne(t.act, PURGE_ACT);
  if (scope === 'all') return base;
  const rules = AUDITOR_ACT_RULES.map((r) => like(t.act, r.prefix !== undefined ? `${escapeLike(r.prefix)}%` : `%${escapeLike(r.contains!)}%`));
  return and(base, or(...rules))!;
}

/** 한 단어가 한 칸 안에서 맞는다(띄어쓰기 차이는 흡수 — 목업 listMatch) */
function wordCond(word: string): SQL {
  const pat = `%${escapeLike(word)}%`;
  return or(
    ...SEARCH_FIELDS.map((f) => sql`(lower(coalesce(${f}, '')) like ${pat} escape '\\' or replace(lower(coalesce(${f}, '')), ' ', '') like ${pat} escape '\\')`),
  )!;
}

/** 검색 — 단어 모두(AND), 여러 단어면 붙여 쓴 말도(‘고객 번호’로 ‘고객번호’) */
function searchCond(words: string[]): SQL | undefined {
  if (!words.length) return undefined;
  const all = and(...words.map(wordCond))!;
  return words.length > 1 ? or(wordCond(words.join('')), all) : all;
}

function kindCond(kind: AuditListKind | null): SQL | undefined {
  if (!kind) return undefined;
  const acts = actsOfKind(kind);
  return acts.length ? inArray(t.act, acts) : sql`false`;
}

const changedKeys = (before: object | null, after: object | null) => [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();

/** 감사 로그 목록(읽기만 — 앱 계정은 audit에 SELECT · INSERT만). 감사 로그를 보는 행위는 기록하지 않는다 */
@Injectable()
export class AuditLogService {
  constructor(@InjectDb() private readonly db: Db) {}

  async list(actor: Actor, q: AuditListQuery, now: Date = new Date()): Promise<AuditListPage> {
    // 서비스 재검사 — 가드(@Can('audit.view'))를 지나도 실행 직전에 다시(설계 §3 · §7)
    const scope = auditViewScope(baseCtx(), actor);
    if (scope === 'none') {
      const who = permOf('audit.view').roles.map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      const e = apiError('FORBIDDEN', { roles: who, action: '감사 로그 조회' });
      throw new AppError(HttpStatus.FORBIDDEN, e.code, e.message);
    }
    const { from, to } = periodRange(q.period, now);
    // 기간은 at 범위 조건으로만 — 월 파티션 가지치기(기간 밖 파티션을 읽지 않는다)
    const inScope = scopeCond(scope);
    const inPeriod = and(inScope, from ? gte(t.at, from) : undefined, lt(t.at, to))!;
    const matched = and(inPeriod, kindCond(q.kind), searchCond(q.words))!;
    const page = q.cursor ? and(matched, sql`(${t.at}, ${t.id}) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::bigint)`)! : matched;

    // 목록과 수를 한 시점에서 — 읽기 전용 · 반복 읽기 트랜잭션
    return this.db.transaction(
      async (tx) => {
        const rows = await tx
          .select({
            id: t.id, at: AT_TEXT, actorId: t.actorId, actorName: t.actorName, forId: t.forId, act: t.act, target: t.target, why: t.why,
            sysCode: t.sysCode, kind: t.kind, result: t.result, ip: t.ip, before: t.before, after: t.after,
          })
          .from(t)
          .where(page)
          .orderBy(desc(t.at), desc(t.id))
          .limit(q.limit + 1);
        const count = async (w: SQL) => (await tx.select({ n: sql<number>`count(*)::int` }).from(t).where(w))[0]!.n;
        const counts = {
          inPeriod: await count(inPeriod),
          matched: await count(matched),
          older: from ? await count(and(inScope, lt(t.at, from))!) : 0,
        };
        const more = rows.length > q.limit;
        const items = rows.slice(0, q.limit).map<AuditListItem>((r) => ({
          id: String(r.id), at: r.at, actor: { id: r.actorId, name: r.actorName }, act: r.act, target: r.target, why: r.why,
          kind: kindOfAct(r.act), category: r.kind, result: r.result, for: r.forId, sysCode: r.sysCode, ip: r.ip, changed: changedKeys(r.before, r.after),
        }));
        const last = items[items.length - 1];
        return { items, nextCursor: more && last ? encodeAuditCursor({ at: last.at, id: last.id }) : null, counts };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}
