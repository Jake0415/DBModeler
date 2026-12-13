import { DBMS_LIST, DBMS_NAME_MAX, NAMING_FIELDS, SYSTEM_CODE_RE, type Dbms, type NamingTemplate, type TypeMap, type TypeRule } from '@neodb/domain';
import { identProblem, namingTemplateErrors, type NamingSample } from '@neodb/rules';
import { fail } from '../common/errors.js';

/**
 * catalog 요청 해석(T-P2-404) — 계약 조각 스키마(SystemCreate · SystemUpdate · AreaCreate · AreaUpdate · TypeMapUpdate · NamingPreviewRequest)대로.
 * 목업 검사(settings.html 328 ~ 360줄 · system.html 141줄)를 서버에서 다시: 이름 · 스키마 필수, 코드 형식, 앞뒤 공백 정리.
 * 오류: 필수 칸 400 VALIDATION_REQUIRED_INPUT/SELECT · 형식 400 VALIDATION_FORMAT · 모양이 틀린 본문 400 VALIDATION_MALFORMED(모두 field).
 */
const LABEL: Record<string, string> = {
  'code': '시스템 코드', name: '이름', description: '설명', dbms: 'DBMS', dbmsVersion: 'DBMS 판', schema: '기본 스키마', finalModel: '모델 확정 최종 승인',
  naming: '명명 템플릿', 'naming.table': '테이블 이름 패턴', 'naming.pk': 'PK 이름 패턴', 'naming.fk': 'FK 이름 패턴', 'naming.index': '인덱스 이름 패턴',
  owner: '담당', rules: '타입 매핑 규칙', reason: '사유', template: '명명 템플릿', samples: '표본', If_Match: 'If-Match',
};
const label = (f: string) => LABEL[f] ?? f;
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: label(field) }, { field });
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: label(field) }, { field, ...(reason ? { detail: { reason } } : {}) });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
function body(v: unknown, allowed: readonly string[]): Obj {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (!allowed.includes(k)) throw k === 'dbms' ? badFormat('dbms', 'DBMS는 등록 뒤 바꿀 수 없습니다') : malformed(k);
  return v;
}
/** 글자 칸 — 없으면 undefined, 글자가 아니면 400 형식, 앞뒤 공백 정리 · NUL 거부 · 상한 */
function str(o: Obj, k: string, max: number, field = k): string | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.includes('\u0000')) throw badFormat(field);
  const t = v.trim();
  if (t.length > max) throw badFormat(field, `${max}자까지`);
  return t;
}
const need = (o: Obj, k: string, max: number): string => {
  const v = str(o, k, max);
  if (!v) throw required(k);
  return v;
};
function bool(o: Obj, k: string): boolean | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'boolean') throw badFormat(k);
  return v;
}

export interface SystemCreateInput { code: string; name: string; description: string; dbms: Dbms; dbmsVersion: string; schema: string; finalModel: boolean }
export function parseSystemCreate(v: unknown): SystemCreateInput {
  const o = body(v, ['code', 'name', 'description', 'dbms', 'dbmsVersion', 'schema', 'finalModel']);
  const name = need(o, 'name', 100);
  const code = str(o, 'code', 10) ?? '';
  if (!code) throw required('code');
  if (!SYSTEM_CODE_RE.test(code)) throw badFormat('code', '코드는 영문 대문자로 시작하는 2~10자입니다');
  if (o.dbms === undefined || o.dbms === '') throw fail('VALIDATION_REQUIRED_SELECT', { label: label('dbms') }, { field: 'dbms' });
  if (typeof o.dbms !== 'string' || !(DBMS_LIST as readonly string[]).includes(o.dbms)) throw badFormat('dbms');
  const schema = need(o, 'schema', 63);
  const bad = schemaFormatFail(schema, o.dbms as Dbms);
  if (bad) throw bad;
  return {
    code, name, description: str(o, 'description', 1000) ?? '', dbms: o.dbms as Dbms, dbmsVersion: str(o, 'dbmsVersion', 50) ?? '',
    schema, finalModel: bool(o, 'finalModel') ?? true,
  };
}

const SCHEMA_REASON = {
  ident: '따옴표 없는 식별자(글자로 시작 · 글자 · 숫자 · _ 등, 빈칸 없음)여야 합니다',
  length: '', // DBMS마다 — 아래에서 만든다
  reserved: 'DBMS 예약어는 쓸 수 없습니다',
} as const;
/**
 * 기본 스키마 판정(F-415) — DDL 판정과 같은 규칙(@neodb/rules identProblem: 따옴표 없는 식별자 · 길이 — Oracle · Tibero 30 · PostgreSQL 63 UTF-8 바이트, MySQL 64자 · 예약어).
 * 통과면 null, 아니면 400 VALIDATION_FORMAT field schema + 이유. 등록은 본문 DBMS로, 수정은 서비스가 시스템의 지금 DBMS로 부른다.
 */
export function schemaFormatFail(schema: string, dbms: Dbms) {
  const p = identProblem(schema, dbms);
  if (!p) return null;
  const reason = p === 'length' ? `${dbms} 스키마 이름은 ${DBMS_NAME_MAX[dbms]}${dbms === 'MySQL' ? '자' : '바이트'}까지입니다` : SCHEMA_REASON[p];
  return badFormat('schema', reason);
}

export function parseNamingTemplate(v: unknown, field: string): NamingTemplate {
  if (!isObj(v)) throw malformed(field);
  for (const k of Object.keys(v)) if (!(NAMING_FIELDS as readonly string[]).includes(k)) throw malformed(`${field}.${k}`);
  const out = {} as NamingTemplate;
  for (const k of NAMING_FIELDS) {
    const x = v[k];
    if (x === undefined) throw required(`${field}.${k}`);
    if (typeof x !== 'string' || x.length > 200 || x.includes('\u0000')) throw badFormat(`${field}.${k}`);
    out[k] = x.trim();
  }
  const errs = namingTemplateErrors(out);
  if (errs.length) {
    const e = errs[0]!;
    throw e.reason === '패턴을 입력하세요' ? required(`${field}.${e.field}`) : badFormat(`${field}.${e.field}`, e.reason);
  }
  return out;
}

export interface SystemUpdateInput { name?: string; description?: string; dbmsVersion?: string; schema?: string; finalModel?: boolean; naming?: NamingTemplate; why?: string }
/** why(T-P4-102 · F-322) = 관리 변경 확인 요청 사유(모델 확정 최종 승인 끌 때 필수 — 서비스가 본다) · 그 밖에는 감사 사유. 1 ~ 1000자 */
export function parseSystemUpdate(v: unknown): SystemUpdateInput {
  const o = body(v, ['name', 'description', 'dbmsVersion', 'schema', 'finalModel', 'naming', 'why']);
  if (!Object.keys(o).length) throw malformed();
  const why = str(o, 'why', 1000);
  const out: SystemUpdateInput = {};
  if (o.name !== undefined) out.name = need(o, 'name', 100);
  if (o.schema !== undefined) out.schema = need(o, 'schema', 63);
  const d = str(o, 'description', 1000), ver = str(o, 'dbmsVersion', 50), fm = bool(o, 'finalModel');
  if (d !== undefined) out.description = d;
  if (ver !== undefined) out.dbmsVersion = ver;
  if (fm !== undefined) out.finalModel = fm;
  if (o.naming !== undefined) out.naming = parseNamingTemplate(o.naming, 'naming');
  if (why) out.why = why;
  return out;
}

function owner(o: Obj): string | null | undefined {
  const v = o.owner;
  if (v === undefined || v === null) return v;
  if (typeof v !== 'string') throw badFormat('owner');
  const id = v.trim();
  if (!id) throw badFormat('owner', '담당을 비우려면 null을 보냅니다'); // F-331 — 빈 문자열이 담당 해제가 되지 않게
  return id;
}
export interface AreaCreateInput { name: string; description: string; owner: string | null }
export function parseAreaCreate(v: unknown): AreaCreateInput {
  const o = body(v, ['name', 'description', 'owner']);
  return { name: need(o, 'name', 100), description: str(o, 'description', 1000) ?? '', owner: owner(o) ?? null };
}
export interface AreaUpdateInput { name?: string; description?: string; owner?: string | null }
export function parseAreaUpdate(v: unknown): AreaUpdateInput {
  const o = body(v, ['name', 'description', 'owner']);
  if (!Object.keys(o).length) throw malformed();
  const out: AreaUpdateInput = {};
  if (o.name !== undefined) out.name = need(o, 'name', 100);
  const d = str(o, 'description', 1000);
  if (d !== undefined) out.description = d;
  const w = owner(o);
  if (w !== undefined) out.owner = w;
  return out;
}

/** 규칙 모양만(TypeRule — lo · hi 0 이상 정수 또는 null, t 1 ~ 60자). 내용 검사(겹침 · 형식)는 서비스가 rules.typeRulesError로 */
export interface TypeMapUpdateInput { rules: TypeMap; reason: string }
export function parseTypeMapUpdate(v: unknown): TypeMapUpdateInput {
  const o = body(v, ['rules', 'reason']);
  if (o.rules === undefined) throw required('rules');
  if (!isObj(o.rules)) throw malformed('rules');
  const rules: TypeMap = {};
  for (const [ab, list] of Object.entries(o.rules)) {
    if (!Array.isArray(list)) throw malformed(ab);
    rules[ab] = list.map((r): TypeRule => {
      if (!isObj(r) || Object.keys(r).some((k) => !['lo', 'hi', 't'].includes(k))) throw malformed(ab);
      const n = (x: unknown) => x === null || (Number.isInteger(x) && (x as number) >= 0);
      if (!n(r.lo) || !n(r.hi) || typeof r.t !== 'string' || r.t.length > 60) throw badFormat(ab);
      return { lo: r.lo as number | null, hi: r.hi as number | null, t: r.t };
    });
  }
  const reason = str(o, 'reason', 500);
  if (!reason) throw required('reason');
  return { rules, reason };
}

export interface NamingPreviewInput { template: NamingTemplate; samples: NamingSample[] | null }
export function parseNamingPreview(v: unknown): NamingPreviewInput {
  const o = body(v, ['template', 'samples']);
  if (o.template === undefined) throw required('template');
  const template = parseNamingTemplate(o.template, 'template');
  if (o.samples === undefined) return { template, samples: null };
  if (!Array.isArray(o.samples) || o.samples.length > 50) throw malformed('samples');
  const samples = o.samples.map((s, i): NamingSample => {
    const f = `samples.${i}`;
    if (!isObj(s) || Object.keys(s).some((k) => !['entityStdName', 'classSuffix', 'areaAbbr', 'parents', 'indexCount'].includes(k))) throw malformed(f);
    if (typeof s.entityStdName !== 'string' || !s.entityStdName.trim()) throw required(`${f}.entityStdName`);
    const opt = (k: string) => { if (s[k] !== undefined && typeof s[k] !== 'string') throw badFormat(`${f}.${k}`); return s[k] as string | undefined; };
    if (s.parents !== undefined && (!Array.isArray(s.parents) || s.parents.length > 20 || s.parents.some((p) => typeof p !== 'string'))) throw badFormat(`${f}.parents`);
    if (s.indexCount !== undefined && (!Number.isInteger(s.indexCount) || (s.indexCount as number) < 0 || (s.indexCount as number) > 10)) throw badFormat(`${f}.indexCount`);
    return {
      entityStdName: s.entityStdName.trim(), ...(opt('classSuffix') !== undefined ? { classSuffix: opt('classSuffix') } : {}),
      ...(opt('areaAbbr') !== undefined ? { areaAbbr: opt('areaAbbr') } : {}),
      ...(s.parents !== undefined ? { parents: s.parents as string[] } : {}), ...(s.indexCount !== undefined ? { indexCount: s.indexCount as number } : {}),
    };
  });
  return { template, samples };
}

/** If-Match(필수) — 읽을 때 받은 rev. ETag 따옴표 · W/ 앞붙임은 벗긴다. 없으면 400 필수, 정수가 아니면 400 형식 */
export function parseIfMatch(v: string | undefined): number {
  if (v === undefined || !v.trim()) throw required('If-Match');
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^[1-9]\d{0,15}$/.test(t)) throw badFormat('If-Match');
  return Number(t);
}

export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 200;
export interface ListQuery { limit: number; cursor: string | null }
/** 목록 질의 — limit 1 ~ 200(기본 50), cursor = 앞 응답 nextCursor(base64url 키). 깨지면 400 VALIDATION_MALFORMED */
export function parseListQuery(q: Record<string, unknown>): ListQuery {
  for (const k of Object.keys(q)) if (k !== 'limit' && k !== 'cursor') throw malformed(k);
  let limit = LIST_LIMIT_DEFAULT;
  if (q.limit !== undefined) {
    if (typeof q.limit !== 'string' || !/^\d{1,4}$/.test(q.limit)) throw malformed('limit');
    limit = Number(q.limit);
    if (limit < 1 || limit > LIST_LIMIT_MAX) throw malformed('limit');
  }
  let cursor: string | null = null;
  if (q.cursor !== undefined && q.cursor !== '') {
    if (typeof q.cursor !== 'string') throw malformed('cursor');
    cursor = decodeCursor(q.cursor);
  }
  return { limit, cursor };
}
/** 업무 영역 목록 질의 — bad = 미준수 수도 함께 */
export function parseAreaListQuery({ bad, ...q }: Record<string, unknown>): ListQuery & { bad: boolean } {
  if (bad !== undefined && bad !== 'true' && bad !== 'false') throw malformed('bad');
  return { ...parseListQuery(q), bad: bad === 'true' };
}
export const encodeCursor = (key: string) => Buffer.from(JSON.stringify({ k: key }), 'utf8').toString('base64url');
function decodeCursor(c: string): string {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')) as unknown;
    if (isObj(v) && typeof v.k === 'string' && v.k.length <= 400) return v.k;
  } catch { /* 아래에서 400 */ }
  throw malformed('cursor');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 경로의 영역 id — uuid가 아니면 null(없는 영역과 같게 판정 — 조각 x-errors에 400 형식이 없다, DB까지 가지 않는다) */
export const areaIdOrNull = (id: string): string | null => (UUID_RE.test(id) ? id.toLowerCase() : null);
/** 경로의 시스템 코드 — 형식이 틀리면 null(없는 시스템과 같게: 범위 밖 403 · 범위 안 404) */
export const systemCodeOrNull = (code: string): string | null => (SYSTEM_CODE_RE.test(code) ? code : null);
