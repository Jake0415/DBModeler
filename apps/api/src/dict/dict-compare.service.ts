import { Inject, Injectable } from '@nestjs/common';
import { insertAudit } from '@neodb/db';
import {
  DICT_COMPARE_AUDIT, DICT_COMPARE_LIMIT, DICT_COMPARE_TEXT, ERRORS, dictCompareFileName, dictCompareSummary,
  type Actor, type DictComparePoint,
} from '@neodb/domain';
import { canUser, dictCompare } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { attachment } from '../dict-batch/xlsx-write.js';
import { badPoint, compareCsv, comparePoints, defaultPointA, isoMicros, resolvePoint, toCompareChange, type CompareVerb } from './dict-compare.js';
import { loadCompareRows, loadPublications } from './dict-compare.sql.js';
import { maskHistorySystems } from './history-mask.js';

const DL_KEYS = ['a', 'b'];

/**
 * 사전 시점 비교(T-P5-301 · SC-16 W2 · 계약 조각 model-w2 dictionaryCompareChanges · dictionaryDownloadCompare).
 * 권한: dict.view — 가드(@Can) + 서비스 실행 직전 재검사(canUser). 내려받기는 감사 ‘내려받기 — 사전 시점 비교’를 남긴 뒤에만 파일을 준다.
 */
@Injectable()
export class DictCompareService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** GET /dictionary/changes/compare?a&b — a · b가 없으면 a = 현재 제정 차수 공표(없으면 start), b = now */
  async compare(actor: Actor, query: Record<string, unknown>) {
    this.recheck(actor, '사전 변경 내역을 조회');
    // 생략(undefined)일 때만 기본값 — ?a= · ?b=(빈 값)는 패턴 밖이라 DB를 읽기 전에 400 VALIDATION_FORMAT(TP5301-04)
    for (const f of ['a', 'b'] as const) if (query[f] === '') throw badPoint(f, '비교');
    const r = await this.run(actor, query.a, query.b, '비교');
    return {
      a: r.a, b: r.b, points: r.points, why: r.why, rows: r.rows.slice(0, DICT_COMPARE_LIMIT.rows), sum: r.sum,
      summary: dictCompareSummary(r.sum, r.rows.length), total: r.rows.length, truncated: r.rows.length > DICT_COMPARE_LIMIT.rows,
    };
  }

  /** POST /dictionary/changes/compare/download { a, b } — a ≥ b · 0건은 409 CONFLICT_STATE(reason order | empty), 감사 실패 500 */
  async download(actor: Actor, body: unknown, ip: string | null): Promise<{ body: string; disposition: string }> {
    this.recheck(actor, '사전 변경 내역을 내려받기');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('VALIDATION_MALFORMED');
    const o = body as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!DL_KEYS.includes(k)) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
    for (const f of ['a', 'b'] as const) {
      if (o[f] === undefined || o[f] === null || o[f] === '') {
        throw new AppError(ERRORS.VALIDATION_REQUIRED_INPUT.status, 'VALIDATION_REQUIRED_INPUT', '내려받지 않았습니다. 비교할 두 시점을 고르세요', f);
      }
    }
    const r = await this.run(actor, o.a, o.b, '내려받기');
    if (r.why) throw conflict('order', DICT_COMPARE_TEXT.order);
    if (!r.rows.length) throw conflict('empty', DICT_COMPARE_TEXT.noDownload);
    try {
      await this.db.transaction((tx) => insertAudit(tx, {
        actor: { id: actor.id, name: actor.name }, ip, kind: 'work', act: DICT_COMPARE_AUDIT, target: `표준사전 시점 비교 ${r.rows.length}건`, why: '', sysCode: null,
        before: null, after: { a: r.a.v, aAt: r.a.at, b: r.b.v, bAt: r.b.at, rows: r.rows.length },
      }));
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '내려받기' });
    }
    return { body: compareCsv(r.a, r.b, r.rows), disposition: attachment(dictCompareFileName(r.rows.length)) };
  }

  /** 시점 풀기 → (a, b] 반영 행 읽기 → 범위 밖 시스템 코드 가리기 → rules dictCompare */
  private async run(actor: Actor, rawA: unknown, rawB: unknown, verb: CompareVerb) {
    const publications = await loadPublications(this.db);
    // 조회 중 새 공표가 기본 A가 될 수 있어 ‘지금’은 조회 직후 한 번 구한다. 응답 · 판정 · SQL 상한 모두 그 밀리초 끝(…999µs)까지(TP5301-05 · 06)
    const nowUs = BigInt(Date.now()) * 1000n + 999n;
    const points = comparePoints(publications, nowUs);
    const a: DictComparePoint = resolvePoint(rawA === undefined ? defaultPointA(points) : rawA, 'a', points, verb);
    const b: DictComparePoint = resolvePoint(rawB === undefined ? 'now' : rawB, 'b', points, verb);
    // 시각 판정 · (A, B] 거르기 · 순서는 마이크로초(TP5301-05). a ≥ b면 rules dictCompare가 why(빈 결과)를 준다
    const aUs = isoMicros(a.at), bUs = isoMicros(b.at);
    if (aUs >= bUs) return { a, b, points, ...dictCompare([], a.at, a.at) };
    const rows = await maskHistorySystems(this.db, actor, await loadCompareRows(this.db, a.at, b.at));
    // DB가 마이크로초로 거르고 줄 세운 행(seq = 그 차례)이므로 rules의 밀리초 경계는 그 바깥으로 넓혀 넘긴다 — 결과 분류 · 칸 합치기는 rules 그대로
    const r = dictCompare(rows.map(toCompareChange), msIso(aUs / 1000n - 1n), msIso(bUs / 1000n + 1n));
    return { a, b, points, ...r };
  }

  private recheck(actor: Actor, action: string): void {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw fail('FORBIDDEN', { roles: '로그인한 사용자', action });
  }
}

const msIso = (ms: bigint) => new Date(Number(ms)).toISOString();
const conflict = (reason: 'order' | 'empty', message: string) => new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', message, undefined, { reason });
