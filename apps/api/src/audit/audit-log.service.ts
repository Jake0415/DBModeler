import { HttpStatus, Injectable } from '@nestjs/common';
import { and, desc, gte, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { insertAudit, schema } from '@neodb/db';
import { ROLE_NAME, apiError, type Actor } from '@neodb/domain';
import { permOf } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { csvCell } from '../dict/dict-history.service.js';
import { attachment } from '../dict-batch/xlsx-write.js';
import { actsOfKind, kindOfAct, type AuditListKind } from './kinds.js';
import { auditFilterFingerprint, encodeAuditCursor, escapeLike, periodStart, type AuditListQuery, type AuditPeriod } from './query.js';
import { searchNorm } from './search-norm.js';
import { auditScopeDto, auditScopeSql } from './scope.js';
import { auditScopeOf, type AuditScopeR } from '@neodb/rules';

const t = schema.auditEvents;

/** 내보내기 감사 act(kinds.ts 종류 set — 사전 변경 내역 내려받기와 같은 자리) · 한 번에 내보내는 최대 행 수 */
export const AUDIT_EXPORT_ACT = '내려받기 — 감사 로그';
export const AUDIT_EXPORT_MAX = 10_000;
/** 파일 첫 줄 필터 · 칸 이름(목업 audit.html PN · KN) */
const AUDIT_PERIOD_NAME: Record<AuditPeriod, string> = { '30': '최근 30일', '365': '최근 1년', all: '전체 기간' };
const AUDIT_KIND_NAME: Record<string, string> = { self: '자기 승인', purge: '영구 삭제', appr: '결재', role: '역할·권한', set: '설정', dict: '사전 반영', model: '모델 확정' };
const AUDIT_RESULT_NAME: Record<string, string> = { ok: '성공', denied: '거부', failed: '실패' };
const AUDIT_EXPORT_HEAD = ['시각(UTC)', '사용자', '아이디', '종류', '내용', '대상', '사유', '구분', '결과', '대리(원 담당자)', '시스템', 'IP'];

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
  /** 보는 사람의 조회 범위(iam-me 조각 AuditViewScope — x-adds-to AuditEventPage) */
  scope: { kind: 'all' | 'auditor'; systems: string[] | null };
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

  /** 서비스 재검사 — 가드(@Can('audit.view'))를 지나도 실행 직전에 다시(설계 §3 · §7). 목록 · 내보내기가 같은 판정(rules auditScopeOf) */
  private scopeOf(actor: Actor, action: string): AuditScopeR {
    const scope = auditScopeOf(baseCtx(), actor);
    if (scope.kind === 'none') {
      const who = permOf('audit.view').roles.map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      const e = apiError('FORBIDDEN', { roles: who, action });
      throw new AppError(HttpStatus.FORBIDDEN, e.code, e.message);
    }
    return scope;
  }

  /** 목록 · 내보내기 공통 조건 — 범위 · 기간 · 종류 · 검색(같은 함수라 내보내기 행 = 목록 행) */
  private conds(scope: AuditScopeR, q: Pick<AuditListQuery, 'period' | 'kind' | 'words'>, now: Date) {
    const from = periodStart(q.period, now);
    // 기간은 at 하한 조건으로만 — 월 파티션 가지치기(하한보다 오래된 파티션을 읽지 않는다).
    // 상한 없음 — 서버 시각 뒤 기록도 숨기지 않는다(그래서 미리 만든 다음 달 같은 서버 시각 뒤 파티션은 읽는다 — 빈 파티션은 비용이 거의 없다)
    // 보는 사람 범위(T-P4-202 · F-003) — 전체는 조건 없음, 감리는 rules auditScopeFilter(관리 기록 · 담당 밖 · 승인 완료 아닌 문서 기록 제외)
    const inScope = auditScopeSql(scope);
    // 조건이 하나도 없을 수 있다(전체 범위 · 전체 기간)
    const inPeriod = and(inScope, from ? gte(t.at, from) : undefined);
    const matched = and(inPeriod, kindCond(q.kind), searchCond(q.words));
    return { from, inScope, inPeriod, matched };
  }

  /**
   * 감사 로그 내보내기(F-195 · T-P4-202 · D-150) — 목록과 같은 쿼리(기간 · 종류 · 검색) · 같은 범위 판정 · 같은 순서(최근 순), 커서 없이 맞은 행 전부(AUDIT_EXPORT_MAX까지).
   * 파일 첫 줄에 필터(목업 audit.html L-12 ‘파일 첫 줄에 기록’). 내보내기 자체를 감사에 남긴 뒤에만 파일을 준다(누가 · 어떤 필터 · 행 수).
   */
  async exportCsv(actor: Actor, q: AuditListQuery, qText: string, ip: string | null, now: Date = new Date()): Promise<{ body: string; disposition: string; rows: number }> {
    const scope = this.scopeOf(actor, '감사 로그 내보내기');
    const { matched } = this.conds(scope, q, now);
    const rows = await this.db.transaction(
      (tx) => tx
        .select({ at: AT_TEXT, actorId: t.actorId, actorName: t.actorName, forId: t.forId, act: t.act, target: t.target, why: t.why, sysCode: t.sysCode, kind: t.kind, result: t.result, ip: t.ip })
        .from(t).where(matched).orderBy(desc(t.at), desc(t.id)).limit(AUDIT_EXPORT_MAX),
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const sd = auditScopeDto(scope);
    const flt = [
      AUDIT_PERIOD_NAME[q.period], q.kind && `종류 ${AUDIT_KIND_NAME[q.kind]}`, qText && `검색 ‘${qText}’`,
      sd.kind === 'auditor' && `감리 범위(${sd.systems ? sd.systems.join(' · ') : '기관 전체'} · 승인 완료 문서)`,
    ].filter(Boolean).join(' · ');
    try {
      await this.db.transaction((tx) => insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, ip, ...exportRecordScope(scope), act: AUDIT_EXPORT_ACT, target: `감사 로그 ${rows.length}건`, why: flt, before: null,
        after: { filter: flt, rows: rows.length, scope: sd.kind },
      }));
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내보내기' });
    }
    const lines = rows.map((r) => [
      r.at, r.actorName ?? '', r.actorId ?? '', AUDIT_KIND_NAME[kindOfAct(r.act) ?? ''] ?? '', r.act, r.target, r.why, r.kind === 'admin' ? '관리' : '업무',
      AUDIT_RESULT_NAME[r.result] ?? r.result, r.forId ?? '', r.sysCode ?? '', r.ip ?? '',
    ]);
    const body = `\ufeff${[csvCell(`필터: ${flt}`), ...[AUDIT_EXPORT_HEAD, ...lines].map((l) => l.map(csvCell).join(','))].join('\r\n')}\r\n`;
    return { body, disposition: attachment(`감사로그_${AUDIT_PERIOD_NAME[q.period].replace(/ /g, '')}_${rows.length}건.csv`), rows: rows.length };
  }

  async list(actor: Actor, q: AuditListQuery, now: Date = new Date()): Promise<AuditListPage> {
    const scope = this.scopeOf(actor, '감사 로그 조회');
    const { from, inScope, inPeriod, matched } = this.conds(scope, q, now);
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
        return { items, nextCursor: more && last ? encodeAuditCursor({ at: last.at, id: last.id, f: auditFilterFingerprint(q) }) : null, counts, scope: auditScopeDto(scope) };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}

/**
 * 내보내기 감사 기록의 열람 범위 = 내보낸 사람의 조회 범위(TP4202-R01 · R-12 · F-003) — 검색어 · 건수가 더 좁은 감리에게 새지 않게.
 * 전체 범위(기관 관리)의 내보내기 = 기관 관리 기록(admin, 감리 조회 제외 — F-003과 같은 규칙).
 * 감리 한 시스템 범위 = 그 시스템 코드(auditScopeSql이 그 시스템을 담당하는 감리에게만 보인다).
 * 감리 여러 시스템 · 기관 전체 범위 = sys_code 한 칸으로 ‘담당 ⊇ 범위’를 나타낼 수 없으므로 기관 관리 기록(감리에게 숨김 — 새지 않는 쪽).
 */
function exportRecordScope(scope: AuditScopeR): { kind: 'admin' | 'work'; sysCode: string | null } {
  if (scope.kind === 'auditor' && scope.systems !== 'all' && scope.systems.length === 1) return { kind: 'work', sysCode: scope.systems[0]! };
  return { kind: 'admin', sysCode: null };
}
