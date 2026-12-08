// @neodb/collab — 공동 편집 서버(Hocuspocus 4.9.0 · yjs 13.6). 서버 실행은 main.ts, 조립은 server.ts.
export const COLLAB_SERVICE = 'collab' as const;
export { startCollab, type CollabServer, type CollabOptions } from './server.js';
export type { BatchKindHandler } from './batch/types.js';
export { loadConfig, type CollabConfig } from './config.js';
export { DocCtl, type VersionGate, type Ctx } from './doc-ctl.js';
