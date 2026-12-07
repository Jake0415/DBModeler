import { DBMS_LIST, DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, DEFAULT_NAMING_TEMPLATE_ID, DEFAULT_NAMING_TEMPLATE_VER, DEFAULT_TYPE_RULES } from '@neodb/domain';
import type { Db } from './index.js';
import { defaultTypeMaps, logicalTypes, namingTemplates } from './schema.js';

/** 넣은 행 수(이미 있으면 0) */
export interface CatalogSeedResult {
  logicalTypes: number;
  defaultTypeMaps: number;
  namingTemplates: number;
}

/**
 * 운영 시드(T-P2-401) — 기본 논리 타입(목업 TYPES0) · DBMS 4종 기본 매핑(목업 RULES0) · 기본 명명 템플릿 판 1.
 * 다시 실행해도 안전: 있는 행은 건드리지 않는다(DA · Admin이 고친 값을 덮지 않음). 시스템 등록(FK)보다 먼저 돈다.
 */
export async function seedCatalogDefaults(db: Db): Promise<CatalogSeedResult> {
  return db.transaction(async (tx) => {
    const lt = await tx
      .insert(logicalTypes)
      .values(DEFAULT_LOGICAL_TYPES.map((t) => ({ ab: t.ab, name: t.name, arg: t.arg, kind: t.kind, dbms: t.dbms ?? null, scope: t.scope, status: t.status, phys: t.phys ?? null, description: t.description ?? '', createdBy: '시스템' })))
      .onConflictDoNothing()
      .returning({ ab: logicalTypes.ab });
    const maps = await tx
      .insert(defaultTypeMaps)
      .values(DBMS_LIST.map((dbms) => ({ dbms, rules: DEFAULT_TYPE_RULES[dbms] })))
      .onConflictDoNothing()
      .returning({ dbms: defaultTypeMaps.dbms });
    const nt = await tx
      .insert(namingTemplates)
      .values({ id: DEFAULT_NAMING_TEMPLATE_ID, ver: DEFAULT_NAMING_TEMPLATE_VER, tablePattern: DEFAULT_NAMING_TEMPLATE.table, pkPattern: DEFAULT_NAMING_TEMPLATE.pk, fkPattern: DEFAULT_NAMING_TEMPLATE.fk, indexPattern: DEFAULT_NAMING_TEMPLATE.index, createdBy: '시스템' })
      .onConflictDoNothing()
      .returning({ id: namingTemplates.id });
    return { logicalTypes: lt.length, defaultTypeMaps: maps.length, namingTemplates: nt.length };
  });
}
