import { Injectable } from '@nestjs/common';
import type { Actor } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }
/** 파일 응답 — 컨트롤러가 머리를 붙여 보낸다 */
export interface FileReply { body: Buffer | NodeJS.ReadableStream; contentType: string; disposition: string; exportId: string; bytes: number | null }

@Injectable()
export class OutputsService {
  constructor(@InjectDb() private readonly db: Db) {}
  getDdl(_me: Actor, _areaId: string, _q: Record<string, unknown>): Promise<unknown> { throw new Error('미구현'); }
  getDdlGate(_me: Actor, _areaId: string, _q: Record<string, unknown>): Promise<unknown> { throw new Error('미구현'); }
  downloadDdl(_me: Actor, _areaId: string, _body: unknown, _o: WriteOrigin): Promise<FileReply> { throw new Error('미구현'); }
  getCompliance(_me: Actor, _areaId: string, _q: Record<string, unknown>): Promise<unknown> { throw new Error('미구현'); }
}
