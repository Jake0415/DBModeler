import { HttpStatus, Injectable } from '@nestjs/common';
import type { Actor, DictKind } from '@neodb/domain';
import { AppError } from '../common/errors.js';
import type { DictSearchInput } from './dict.query.js';

const notYet = () => new AppError(HttpStatus.INTERNAL_SERVER_ERROR, 'SERVER_INTERNAL', '요청을 처리하지 못했습니다. 아직 구현하지 않았습니다. 잠시 후 다시 시도하세요');

/** 표준 사전 조회 — 껍데기(T-P2-102 첫 커밋: 계약 · 생성물만). 다음 커밋에서 검색 · 상세 · 판 목록을 채운다 */
@Injectable()
export class DictService {
  search(_actor: Actor, _q: DictSearchInput): Promise<unknown> { return Promise.reject(notYet()); }
  getItem(_actor: Actor, _kind: DictKind, _id: string): Promise<unknown> { return Promise.reject(notYet()); }
  listCommonEditions(_actor: Actor): Promise<unknown> { return Promise.reject(notYet()); }
}
