import { HttpStatus, Injectable } from '@nestjs/common';
import { and, desc, gte, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { ROLE_NAME, apiError, type Actor } from '@neodb/domain';
import { permOf } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError } from '../common/errors.js';
import { AUDITOR_ACT_RULES, actsOfKind, kindOfAct, type AuditListKind } from './kinds.js';
import { auditFilterFingerprint, encodeAuditCursor, escapeLike, periodStart, type AuditListQuery } from './query.js';
import { searchNorm } from './search-norm.js';
import { auditViewScope, type AuditViewScope } from './scope.js';

const t = schema.auditEvents;

/** at을 DB 정밀도(마이크로초) 그대로 UTC 글자로 — 커서가 밀리초로 잘려 같은 밀리초의 행을 빠뜨리거나 겹치지 않게 */
const AT_TEXT = sql<string>`to_char(${t.at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** 순번은 글자로 읽는다 — bigint를 number로 읽으면 2^53을 넘는 값이 바뀐다(TP106-04) */
const ID_TEXT = sql<string>`${t.id}::text`;

/** 검색 칸 — 사용자(이름 · 아이디) · 내용(act) · 대상 · 사유. 목업 r.txt = [who, kind, tgt, what, why].
 * 검색어와 같은 정규화(NFC · 전각 → 반각 · 소문자) + 공백 지우기를 칸에도 건다(TP106-03 · search-norm.ts) */
const SEARCH_COLUMNS = [t.actorName, t.actorId, t.act, t.target, t.why].map((f) => searchNorm.column(f));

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

/** 보는 사람 범위 — 전체는 조건 없음, 감리는 내려받기 · 공표 · 사전 반영만 */
function scopeCond(scope: Exclude<AuditViewScope, 'none'>): SQL | undefined {
  if (scope === 'all') return undefined;
  const rules = AUDITOR_ACT_RULES.map((r) => like(t.act, r.prefix !== undefined ? `${escapeLike(r.prefix)}%` : `%${escapeLike(r.contains!)}%`));
  return or(...rules);
}

/** 한 단어가 한 칸 안에서 맞는다 — 칸은 공백을 지운 정규화 값이라 띄어쓰기 차이를 흡수한다(목업 listMatch) */
function wordCond(word: string): SQL {
  const pat = `%${escapeLike(word)}%`;
  return or(...SEARCH_COLUMNS.map((c) => sql`${c} like ${pat} escape '\\'`))!;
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

/** 키 순서와 무관한 JSON 글(객체 키는 정렬, 배열 순서는 그대로) — 바뀐 칸 비교용 */
const stableJson = (v: unknown): string => {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
};

/**
 * 바뀐 칸 이름(F-1386 · BH-settings-005) — before · after 키 가운데 값이 실제로 다른 칸만(한쪽에만 있는 칸은 바뀐 칸).
 * 서비스가 같은 값까지 함께 넘겨도(예: 기관 정보 name · dictName) 바꾸지 않은 칸은 빠진다.
 */
export const changedKeys = (before: object | null, after: object | null): string[] => {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => !Object.hasOwn(b, k) || !Object.hasOwn(a, k) || stableJson(b[k]) !== stableJson(a[k]))
    .sort();
};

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
    const from = periodStart(q.period, now);
    // 기간은 at 하한 조건으로만 — 월 파티션 가지치기(하한보다 오래된 파티션을 읽지 않는다).
    // 상한 없음 — 서버 시각 뒤 기록도 숨기지 않는다(그래서 미리 만든 다음 달 같은 서버 시각 뒤 파티션은 읽는다 — 빈 파티션은 비용이 거의 없다)
    const inScope = scopeCond(scope);
    // 조건이 하나도 없을 수 있다(전체 범위 · 전체 기간)
    const inPeriod = and(inScope, from ? gte(t.at, from) : undefined);
    const matched = and(inPeriod, kindCond(q.kind), searchCond(q.words));
    const page = q.cursor ? and(matched, sql`(${t.at}, ${t.id}) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::bigint)`)! : matched;

    // 목록과 수를 한 시점에서 — 읽기 전용 · 반복 읽기 트랜잭션
    return this.db.transaction(
      async (tx) => {
        const rows = await tx
          .select({
            id: ID_TEXT, at: AT_TEXT, actorId: t.actorId, actorName: t.actorName, forId: t.forId, act: t.act, target: t.target, why: t.why,
            sysCode: t.sysCode, kind: t.kind, result: t.result, ip: t.ip, before: t.before, after: t.after,
          })
          .from(t)
          .where(page)
          .orderBy(desc(t.at), desc(t.id))
          .limit(q.limit + 1);
        const count = async (w: SQL | undefined) => (await tx.select({ n: sql<number>`count(*)::int` }).from(t).where(w))[0]!.n;
        const counts = {
          inPeriod: await count(inPeriod),
          matched: await count(matched),
          older: from ? await count(and(inScope, lt(t.at, from))) : 0,
        };
        const more = rows.length > q.limit;
        const items = rows.slice(0, q.limit).map<AuditListItem>((r) => ({
          id: r.id, at: r.at, actor: { id: r.actorId, name: r.actorName }, act: r.act, target: r.target, why: r.why,
          kind: kindOfAct(r.act), category: r.kind, result: r.result, for: r.forId, sysCode: r.sysCode, ip: r.ip, changed: changedKeys(r.before, r.after),
        }));
        const last = items[items.length - 1];
        return { items, nextCursor: more && last ? encodeAuditCursor({ at: last.at, id: last.id, f: auditFilterFingerprint(q) }) : null, counts };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}
