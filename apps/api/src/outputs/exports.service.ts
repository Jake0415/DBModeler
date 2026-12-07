import { Injectable } from '@nestjs/common';
import type { Actor } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import type { FileReply, WriteOrigin } from './outputs.service.js';

@Injectable()
export class ExportsService {
  constructor(@InjectDb() private readonly db: Db) {}
  assertCreateScope(_me: Actor, _areaId: string): Promise<void> { throw new Error('미구현'); }
  create(_me: Actor, _areaId: string, _body: unknown, _o: WriteOrigin): Promise<unknown> { throw new Error('미구현'); }
  list(_me: Actor, _areaId: string, _q: Record<string, unknown>): Promise<unknown> { throw new Error('미구현'); }
  get(_me: Actor, _id: string): Promise<unknown> { throw new Error('미구현'); }
  downloadFile(_me: Actor, _id: string, _o: WriteOrigin): Promise<FileReply> { throw new Error('미구현'); }
}
