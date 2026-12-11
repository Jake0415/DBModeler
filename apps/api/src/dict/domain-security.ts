import { sql, type SQL } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { DomainSecurityRow } from '@neodb/domain';
import { domainSecurityLookup, type DomainSecurityLookup } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';

/**
 * 모델 한 영역의 속성이 물려받을 도메인 보안 값(T-P3-804 · D-111) — 모델 검증(opts.privacy) · 산출물 개인정보 컬럼 · 검사 문맥(화면 모델 검증)이 같이 쓴다.
 * 기관 공통 + **그 영역 시스템 전용**만 읽는다: 남의 시스템 전용 도메인의 보안 값은 이름이 같거나 id를 적었어도 새지 않는다(R-28).
 * 부르는 사람이 아니라 영역으로 거르므로 신청 · 조회 · 승인 재검사의 결과가 사람마다 달라지지 않는다.
 * 순서 = id(바이트 순) — 같은 이름 · 같은 순위 도메인이 여럿이면 domainSecurityLookup이 앞의 것을 고르므로 worker(outputs/table-def)와 같은 순서여야 한다.
 */
async function load(db: Db | DbTx, system: SQL): Promise<DomainSecurityLookup> {
  const { rows } = await db.execute(sql`select d.id, d.name, d.personal, d.protect_level as "protectLevel", d.encrypted, d.encrypt_method as "encryptMethod",
      d.privacy_kind as "privacyKind", d.privacy_basis as "privacyBasis"
    from dict.domains d
    where (d.personal or d.encrypted) and (d.scope = 'common' or d.target_system = ${system})
    order by d.id collate "C"`);
  return domainSecurityLookup(rows as unknown as Array<DomainSecurityRow & { id: string; name: string }>);
}

export const loadDomainSecurity = (db: Db | DbTx, areaId: string): Promise<DomainSecurityLookup> =>
  load(db, sql`(select a.system_code from catalog.areas a where a.id = ${areaId}::uuid)`);

/** 시스템 코드로 — 없으면 기관 공통만 */
export const loadDomainSecurityOfSystem = (db: Db | DbTx, system: string | undefined): Promise<DomainSecurityLookup> => load(db, sql`${system ?? null}::text`);
