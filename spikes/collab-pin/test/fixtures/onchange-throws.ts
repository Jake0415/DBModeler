// onChange 훅이 던지는 맨 Hocuspocus 서버 — test/hooks.test.ts가 자식 프로세스로 띄운다(훅이 던지면 프로세스가 죽는지 보려면 따로 떠 있어야 한다).
// 준비되면 표준 출력에 `PORT <포트>` 한 줄을 쓰고, 끝날 때(죽을 때 포함) 훅 호출 기록과 종료 코드를 argv[2] 파일에 남긴다.
import fs from 'node:fs';
import { Server } from '@hocuspocus/server';

const out = process.argv[2];
const calls: string[] = [];
process.on('exit', (code) => fs.writeFileSync(out, JSON.stringify({ code, calls })));

const server = new Server({
  port: 0,
  address: '127.0.0.1',
  quiet: true,
  stopOnSignals: false,
  async onChange() {
    calls.push('onChange');
    throw new Error('onChange 훅이 던짐');
  },
  async beforeSync({ type }) {
    calls.push(`beforeSync:${type}`);
  },
  async afterHandleMessage() {
    calls.push('afterHandleMessage');
  },
});
await server.listen();
process.stdout.write(`PORT ${server.address.port}\n`);
