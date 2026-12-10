import { DBMS_NAME_MAX, NAMING_FIELDS, NAMING_TOKENS, type NamingTemplate, type NamingToken } from '@neodb/domain';
import { dbmsKey } from './type-map.js';

/**
 * 명명 템플릿(PH-R03 · T-P2-401) — 목업 settings.html 104 ~ 106줄(테이블 · PK · FK 패턴 · 미리보기) · system.html 34줄.
 * 이름 길이 상한을 넘으면 경고만 돌려준다(막음은 게이트 B — T-P2-701).
 */
export interface NamingCtx {
  entityStdName?: string;
  classSuffix?: string;
  areaAbbr?: string;
  tableName?: string;
  childTable?: string;
  parentTable?: string;
  seq?: number;
}
/** 자리표시 값 — Seq2는 순번을 두 자리로 채운다(1 → 01, 100 이상은 그대로 · 순번 없으면 빈 문자열) */
const seqOf = (c: NamingCtx, width: number): string => (c.seq === undefined ? '' : String(c.seq).padStart(width, '0'));
const TOKEN_VAL: Record<NamingToken, (c: NamingCtx) => string> = {
  EntityStdName: (c) => c.entityStdName ?? '', ClassSuffix: (c) => c.classSuffix ?? '', AreaAbbr: (c) => c.areaAbbr ?? '', TableName: (c) => c.tableName ?? '',
  ChildTable: (c) => c.childTable ?? '', ParentTable: (c) => c.parentTable ?? '', Seq: (c) => seqOf(c, 1), Seq2: (c) => seqOf(c, 2),
};
/** 자리표시 문법 — 예전 문법([A-Za-z]+)은 그대로 두고 Seq2만 더 알아본다(TPG6F38-01: %(Table1) 같은 예전 템플릿은 글자 그대로) */
const TOKEN_RE = /%\((Seq2|[A-Za-z]+)\)/g;
const isToken = (s: string): s is NamingToken => (NAMING_TOKENS as readonly string[]).includes(s);

export interface PhysNameResult {
  name: string;
  /** 모르는 자리표시 · 길이 넘음 경고(없으면 null) */
  warn: string | null;
  unknown: string[];
}

const unknownTokens = (template: string): string[] => [...template.matchAll(TOKEN_RE)].map((m) => m[1]!).filter((x) => !isToken(x));

/** 템플릿 치환 — 값이 없는 자리표시는 빈 문자열, 모르는 자리표시는 그대로 남긴다. dbms를 주면 이름 길이 상한도 본다 */
export function physName(template: string, ctx: NamingCtx, dbms?: string): PhysNameResult {
  const unknown = unknownTokens(template);
  const name = template.replace(TOKEN_RE, (all, tok: string) => (isToken(tok) ? TOKEN_VAL[tok](ctx) : all));
  const warns: string[] = [];
  if (unknown.length) warns.push(`모르는 자리표시: ${unknown.map((u) => `%(${u})`).join(', ')}`);
  if (dbms !== undefined) {
    const d = dbmsKey(dbms);
    const max = DBMS_NAME_MAX[d];
    if (name.length > max) warns.push(`이름 ${name.length}자 — ${d} 상한 ${max}자를 넘습니다`);
  }
  return { name, warn: warns.length ? warns.join(' · ') : null, unknown };
}

/** 저장 전 검사 — 칸별 [빈 패턴 · 모르는 자리표시] (API 400 VALIDATION_FORMAT의 field) */
export function namingTemplateErrors(tpl: NamingTemplate): Array<{ field: keyof NamingTemplate; reason: string }> {
  const out: Array<{ field: keyof NamingTemplate; reason: string }> = [];
  for (const field of NAMING_FIELDS) {
    const v = tpl[field];
    if (!v.trim()) out.push({ field, reason: '패턴을 입력하세요' });
    else {
      const u = unknownTokens(v);
      if (u.length) out.push({ field, reason: `모르는 자리표시: ${u.map((x) => `%(${x})`).join(', ')}` });
    }
  }
  return out;
}

/** 미리보기 표본 엔터티 — 표준 물리명 · 분류어 접미 · 주제영역 약어 · 부모 테이블(FK 순번 1부터) · 인덱스 수 */
export interface NamingSample {
  entityStdName: string;
  classSuffix?: string;
  areaAbbr?: string;
  parents?: readonly string[];
  indexCount?: number;
}
export type NamingKind = keyof NamingTemplate;
export interface GeneratedName {
  kind: NamingKind;
  name: string;
  warn: string | null;
}

/** 표본 하나의 이름들 — 테이블 · PK · FK(부모마다) · 인덱스(수만큼) */
export function namesFor(tpl: NamingTemplate, s: NamingSample, dbms?: string): GeneratedName[] {
  const base: NamingCtx = { entityStdName: s.entityStdName, classSuffix: s.classSuffix ?? '', areaAbbr: s.areaAbbr ?? '' };
  const one = (kind: NamingKind, ctx: NamingCtx): GeneratedName => {
    const r = physName(tpl[kind], ctx, dbms);
    return { kind, name: r.name, warn: r.warn };
  };
  const table = one('table', base);
  const withTable: NamingCtx = { ...base, tableName: table.name };
  const out = [table, one('pk', withTable)];
  (s.parents ?? []).forEach((p, i) => out.push(one('fk', { ...withTable, childTable: table.name, parentTable: p, seq: i + 1 })));
  for (let i = 0; i < (s.indexCount ?? 0); i++) out.push(one('index', { ...withTable, seq: i + 1 }));
  return out;
}

export interface NamingPreviewRow {
  sample: number;
  kind: NamingKind;
  before: string;
  after: string;
  changed: boolean;
  /** 바꾼 뒤 이름의 경고 */
  warn: string | null;
}

/** 템플릿을 바꾸기 전 · 뒤 이름 목록(저장 없음 — catalogPreviewNaming) */
export function namingPreview(before: NamingTemplate, after: NamingTemplate, samples: readonly NamingSample[], dbms?: string): NamingPreviewRow[] {
  return samples.flatMap((s, i) => {
    const b = namesFor(before, s, dbms);
    return namesFor(after, s, dbms).map((a, k) => ({ sample: i, kind: a.kind, before: b[k]!.name, after: a.name, changed: b[k]!.name !== a.name, warn: a.warn }));
  });
}
