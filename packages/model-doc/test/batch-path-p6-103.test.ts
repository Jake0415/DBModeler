import { describe, expect, it } from 'vitest';
import { COLLAB_RPC_BATCHES_PATH, COLLAB_RPC_PREFIX, collabBatchesPath } from '@neodb/domain';
import { batchPath, parseBatchPath } from '../src/index.js';

// T-P6-103 F-499 — 묶음 적용 경로 상수(domain)와 model-doc batchPath · parseBatchPath가 같은 경로를 만든다
describe('[F-499] collab 묶음 경로 — domain 상수 = model-doc batchPath', () => {
  it('[F-499] 같은 영역 · 버전이면 같은 경로 · 되읽기', () => {
    const id = '0F8FAD5B-D9CB-469F-A165-70867728950E';
    expect(collabBatchesPath(id, 7)).toBe(batchPath(COLLAB_RPC_PREFIX, id, 7));
    expect(parseBatchPath(COLLAB_RPC_PREFIX, collabBatchesPath(id, 7))).toEqual({ areaId: id.toLowerCase(), ver: 7 });
    expect(COLLAB_RPC_BATCHES_PATH.replace(':areaId', 'a').replace(':ver', '1')).toBe(batchPath(COLLAB_RPC_PREFIX, 'a', 1));
  });
});
