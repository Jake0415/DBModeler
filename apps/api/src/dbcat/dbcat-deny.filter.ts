/**
 * C3 거부 코드(12-c3-contract §1 · §5 · D-164) — 역할이 아예 없는 세션은 공용 가드(@Can)가 403 FORBIDDEN으로 먼저 막는다.
 * 계약은 그 경우도 가져오기 = 403 DBCAT_IMPORT_FORBIDDEN, 보관 = 403 DBCAT_ARCHIVE_FORBIDDEN(원천 조회보다 먼저 — 있는 원천인지 알리지 않음)이라,
 * 이 경로들에만 붙는 필터가 FORBIDDEN을 그 코드로 바꿔 전역 필터(DomainErrorFilter)에 넘긴다. 상태(403) · 판정은 그대로다.
 */
import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { DBCAT_IMPORT_WHY } from '@neodb/domain';
import { DomainErrorFilter } from '../common/error.filter.js';
import { AppError, fail } from '../common/errors.js';

const isForbidden = (e: AppError) => (e.getResponse() as { code?: string }).code === 'FORBIDDEN';

@Catch(AppError)
export class ImportDenyFilter implements ExceptionFilter {
  private readonly next = new DomainErrorFilter();
  catch(e: AppError, host: ArgumentsHost): void {
    this.next.catch(isForbidden(e) ? fail('DBCAT_IMPORT_FORBIDDEN', undefined, { detail: { why: DBCAT_IMPORT_WHY.role } }) : e, host);
  }
}

@Catch(AppError)
export class ArchiveDenyFilter implements ExceptionFilter {
  private readonly next = new DomainErrorFilter();
  catch(e: AppError, host: ArgumentsHost): void {
    this.next.catch(isForbidden(e) ? fail('DBCAT_ARCHIVE_FORBIDDEN') : e, host);
  }
}
