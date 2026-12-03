// 같은 문서 쓰기 지연만 잰다 — 문서별 직렬화(쓰기 구간)의 비용을 앞 회차 서버와 견줄 때 쓴다.
// 실행: npm run bench:latency [-- 결과 파일 이름]  → 표준 출력(+ 이름을 주면 그 파일)에 JSON. 스키마 spike_collab을 만들고 끝나면 지운다.
// 앞 회차(직렬화 전) 값을 다시 만들려면 그 커밋의 서버 코드로 이 스크립트를 돌린다:
//   git show f9e4ae8:spikes/collab-pin/src/collab.ts > src/collab.ts && npm run bench:latency -- baseline-f9e4ae8.json && git checkout -- src/collab.ts
// 선(wire)에서 볼 수 있는 값만 재므로 서버 코드가 어느 회차 것이든 같은 방법으로 돈다(직렬화 전 서버에서는 serial이 null).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSchema, dropSchema, makePool, schemaExists } from './db.ts';
import { SCHEMA, SPIKE_DIR } from './env.ts';
import { Api, startServer } from './harness.ts';
import { WRITE_LATENCY, measureWriteLatency } from './scenario.ts';

const pool = makePool(4);
await createSchema(pool);
try {
  const server = await startServer();
  const latency = await measureWriteLatency(server, new Api(pool), WRITE_LATENCY);
  await server.kill();
  const out = {
    measuredAt: new Date().toISOString(),
    environment: { node: process.version, os: `${os.type()} ${os.release()}`, cpu: `${os.cpus()[0].model.trim()} × ${os.cpus().length}` },
    options: WRITE_LATENCY,
    ...latency,
  };
  const text = JSON.stringify(out, null, 1) + '\n';
  process.stdout.write(text);
  const file = process.argv[2];
  if (file) fs.writeFileSync(path.join(SPIKE_DIR, path.basename(file)), text);
} finally {
  await dropSchema(pool);
  console.error(`스키마 ${SCHEMA} 지움: ${!(await schemaExists(pool))}`);
  await pool.end();
}
process.exit(0);
