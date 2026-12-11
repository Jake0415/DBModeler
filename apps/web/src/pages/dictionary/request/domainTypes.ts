/**
 * 도메인 폼의 논리 타입 — 데이터 타입 · 축약명(SC-19)에 등록된 타입 가운데 지금 시스템(목업 curSys)에 쓰는 것(목업 typesFor · 786줄).
 * 목록을 아직 못 읽었으면 기본 타입(DEFAULT_LOGICAL_TYPES) 가운데 지금 시스템에 쓰는 것으로 — 신청 때 서버 검사가 다시 막는다.
 */
import { useMemo } from 'react';
import { DEFAULT_LOGICAL_TYPES, TYPE_SCOPE_COMMON, type LogicalType } from '@neodb/domain';
import { physType, typeFits } from '@neodb/rules';
import { logicalOf, useCurSystem, useTypes } from '../../datatypes/port';
import { useTypeMap } from '../../system/useCatalog';
import type { CheckCtx } from './check';

export interface DomainTypes {
  types: readonly LogicalType[];
  /** 고를 수 없는 것(사용 중지 · 다른 시스템 전용)까지 — 이미 적힌 타입의 이름 · 규격 풀이용 */
  all: readonly LogicalType[];
  sysName: (code: string) => string | null;
  /** ‘{시스템}({DBMS})’ — 볼 수 있는 시스템이 없으면 null */
  sysLabel: string | null;
  /** 지금 시스템의 물리 타입(경고는 괄호로) */
  phys: (ab: string, len: string, scale: string) => string;
  /** PostgreSQL 기본 규칙의 물리 타입 */
  pg: (ab: string, len: string, scale: string) => string;
}

/** 선택지 순서 — 기본 타입은 목업 차례(app.js TYPES0 = DEFAULT_LOGICAL_TYPES), 나머지는 받은 차례로 뒤에. 서버 목록은 축약명 순이다 */
export function typeOrder<T extends { ab: string }>(list: readonly T[]): T[] {
  const at = (t: T) => {
    const i = DEFAULT_LOGICAL_TYPES.findIndex((x) => x.ab === t.ab);
    return i < 0 ? DEFAULT_LOGICAL_TYPES.length : i;
  };
  return [...list].sort((a, b) => at(a) - at(b));
}

/** known = 신청 검사 문맥의 타입 — 목록을 못 읽었을 때도 사용 중지된 타입을 알아본다 */
export function useDomainTypes(on: boolean, known?: CheckCtx['types']): DomainTypes {
  const list = useTypes(on).data;
  const { systems, cur } = useCurSystem(on);
  const map = useTypeMap(on ? (cur?.code ?? null) : null).data;
  return useMemo(() => {
    const read = list?.items.map(logicalOf);
    const base = typeOrder(read ?? DEFAULT_LOGICAL_TYPES);
    const more = (known ?? [])
      .filter((k) => !base.some((t) => t.ab === k.ab))
      .map((k): LogicalType => ({ ab: k.ab, name: k.n, arg: k.arg as LogicalType['arg'], kind: 'add', scope: k.scope ?? TYPE_SCOPE_COMMON, status: k.active === false ? '중지' : '사용' }));
    const off = new Set((known ?? []).filter((k) => k.active === false).map((k) => k.ab));
    const all = [...base.map((t): LogicalType => (off.has(t.ab) ? { ...t, status: '중지' } : t)), ...more];
    // 문맥에만 있는 타입은 종류(DBMS 전용인지)를 몰라 고를 수 있는 목록에 넣지 않는다
    const types = all.slice(0, base.length).filter((t) => (cur ? typeFits(t, cur.code, cur.dbms) : t.status === '사용' && t.scope === TYPE_SCOPE_COMMON));
    const of = (ab: string) => all.find((t) => t.ab === ab);
    return {
      types,
      all,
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
  }, [list, systems, cur, map, known]);
}
