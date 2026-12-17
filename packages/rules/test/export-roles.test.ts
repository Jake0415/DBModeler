import { describe, expect, it } from 'vitest';
import * as domain from '@neodb/domain';
import { EXPORT_KINDS } from '@neodb/domain';
import { EXPORT_KIND_ROLES, PII_EXPORT_ROLES, PERMS, canExportKind, permOf } from '../src/index.js';

/**
 * F-1013(T-P6-102) — 개인정보 산출물 역할 제한(PII_EXPORT_ROLES · canExportKind)을 domain 상수에서 rules(권한 한 곳 — perms.ts 옆)로 옮긴다.
 * 동작은 그대로: out.export 권한(canUser) 뒤에 덧붙는 종류별 역할 제한 — pii_cols만 DA · 기관 담당자 · 감리(29-rbac-r2 R-14 · 목업 secBlocked).
 */
describe('[F-1013] 산출물 종류별 역할 제한 — rules 한 곳', () => {
  it('개인정보 컬럼 목록(pii_cols)만 역할 제한 — DA · 기관 담당자 · 감리(순서 = 403 문구 순서)', () => {
    expect(PII_EXPORT_ROLES).toEqual(['da', 'owner', 'auditor']);
    expect(EXPORT_KIND_ROLES).toEqual({ pii_cols: ['da', 'owner', 'auditor'] });
    // 제한 역할은 모두 out.export를 가진 역할 안(권한 위에 덧붙는 제한일 뿐 — 권한을 넓히지 않는다)
    for (const r of PII_EXPORT_ROLES) expect(permOf('out.export').roles).toContain(r);
    expect(PERMS.find((p) => p.id === 'out.export')!.note).toContain('개인정보');
  });

  it('canExportKind — 동작 그대로(제한 없는 종류는 누구나 · pii_cols는 제한 역할 하나라도 있으면)', () => {
    expect(canExportKind(['modeler'], 'pii_cols')).toBe(false);
    expect(canExportKind([], 'pii_cols')).toBe(false);
    expect(canExportKind(['modeler', 'auditor'], 'pii_cols')).toBe(true);
    expect(canExportKind(['owner'], 'pii_cols')).toBe(true);
    expect(canExportKind(['da'], 'pii_cols')).toBe(true);
    for (const k of EXPORT_KINDS.filter((x) => x !== 'pii_cols')) expect(canExportKind(['modeler'], k), k).toBe(true);
  });

  it('domain에는 더 이상 없다(한 곳) — 종류 명세에도 역할 칸이 없다', () => {
    expect('PII_EXPORT_ROLES' in domain).toBe(false);
    expect('canExportKind' in domain).toBe(false);
    for (const s of domain.EXPORT_KIND_SPECS) expect(Object.keys(s), s.kind).not.toContain('roles');
  });
});
