/**
 * 도메인 폼의 논리 타입 — 데이터 타입 · 축약명(SC-19)에 등록된 타입 가운데 지금 시스템(목업 curSys)에 쓰는 것(목업 typesFor · 786줄).
 * 목록을 아직 못 읽었으면 기본 타입(DOMAIN_TYPES)으로 — 신청 때 서버 검사가 다시 막는다.
 */
import { useMemo } from 'react';
import { TYPE_SCOPE_COMMON, type LogicalType } from '@neodb/domain';
import { physType, typeFits } from '@neodb/rules';
import { logicalOf, useCurSystem, useTypes } from '../../datatypes/port';
import { useTypeMap } from '../../system/useCatalog';
import { DOMAIN_TYPES } from './forms';

export interface DomainTypes {
  types: readonly LogicalType[];
  sysName: (code: string) => string | null;
  /** ‘{시스템}({DBMS})’ — 볼 수 있는 시스템이 없으면 null */
  sysLabel: string | null;
  /** 지금 시스템의 물리 타입(경고는 괄호로) */
  phys: (ab: string, len: string, scale: string) => string;
  /** PostgreSQL 기본 규칙의 물리 타입 */
  pg: (ab: string, len: string, scale: string) => string;
}

export function useDomainTypes(on: boolean): DomainTypes {
  const list = useTypes(on).data;
  const { systems, cur } = useCurSystem(on);
  const map = useTypeMap(on ? (cur?.code ?? null) : null).data;
  return useMemo(() => {
    const all = list?.items.map(logicalOf);
    const types = !all ? DOMAIN_TYPES : all.filter((t) => (cur ? typeFits(t, cur.code, cur.dbms) : t.status === '사용' && t.scope === TYPE_SCOPE_COMMON));
    const of = (ab: string) => types.find((t) => t.ab === ab);
    return {
      types,
      sysName: (c) => systems.find((s) => s.code === c)?.name ?? list?.items.find((t) => t.scope === c)?.scopeName ?? null,
      sysLabel: cur ? `${cur.name}(${cur.dbms})` : null,
      phys: (ab, len, scale) => {
        const t = of(ab);
        if (!t || !cur) return '';
        const p = physType(t, len, scale, cur.dbms, { code: cur.code, rules: map?.rules ?? {} });
        return p.type === null ? '(매핑 없음)' : p.type + (p.warn ? ` (${p.warn})` : '');
      },
      pg: (ab, len, scale) => {
        const t = of(ab);
        return (t && physType(t, len, scale, 'PostgreSQL').type) || '—';
      },
    };
  }, [list, systems, cur, map]);
}
