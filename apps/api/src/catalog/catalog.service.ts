import { HttpStatus, Injectable } from '@nestjs/common';
import type { Actor } from '@neodb/domain';
import { AppError } from '../common/errors.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(세션이 없으면 null) */
export interface WriteOrigin { ip: string | null; rev: number | null }

const notYet = () => new AppError(HttpStatus.INTERNAL_SERVER_ERROR, 'SERVER_INTERNAL', '요청을 처리하지 못했습니다. 아직 구현하지 않았습니다. 잠시 후 다시 시도하세요');

/** catalog — 껍데기(T-P2-404 첫 커밋: 계약 · 생성물만). 다음 커밋에서 채운다 */
@Injectable()
export class CatalogService {
  listSystems(_a: Actor, _q: Record<string, unknown>): Promise<unknown> { return Promise.reject(notYet()); }
  createSystem(_a: Actor, _b: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  getSystem(_a: Actor, _c: string): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  updateSystem(_a: Actor, _c: string, _m: string | undefined, _b: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  previewNaming(_a: Actor, _c: string, _b: unknown): Promise<unknown> { return Promise.reject(notYet()); }
  listAreas(_a: Actor, _c: string, _q: Record<string, unknown>): Promise<unknown> { return Promise.reject(notYet()); }
  createArea(_a: Actor, _c: string, _b: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  getArea(_a: Actor, _id: string): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  updateArea(_a: Actor, _id: string, _m: string | undefined, _b: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  getTypeMap(_a: Actor, _c: string): Promise<{ rev: number }> { return Promise.reject(notYet()); }
  updateTypeMap(_a: Actor, _c: string, _m: string | undefined, _b: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(notYet()); }
}
