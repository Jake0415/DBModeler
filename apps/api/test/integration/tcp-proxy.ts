import net from 'node:net';
import { SESS_REV_APP_NAME } from '../../src/common/sess-rev.listener.js';

/**
 * 시험용 TCP 중계 — 앱 인스턴스와 Postgres 사이에 끼어 **회수 알림 수신 연결만** 끊고 다시 붙지 못하게 막는다.
 * 수신 연결은 시작 패킷의 application_name(neodb-api:sess-rev)으로 알아본다. 요청 풀 연결은 그대로 지나간다.
 * 실제 장애(네트워크가 수신 연결만 끊김)를 시점에 기대지 않고 재현하려는 것.
 */
export class PgProxy {
  private readonly pairs = new Set<{ client: net.Socket; upstream: net.Socket; listener: boolean }>();
  private blocked = false;
  private constructor(private readonly server: net.Server, readonly port: number) {}

  static async start(targetHost: string, targetPort: number): Promise<PgProxy> {
    const marker = Buffer.from(SESS_REV_APP_NAME);
    let self!: PgProxy;
    const server = net.createServer((client) => {
      client.on('error', () => {});
      client.once('data', (first) => {
        const listener = first.includes(marker);
        if (listener && self.blocked) { client.destroy(); return; }
        const upstream = net.connect(targetPort, targetHost);
        const pair = { client, upstream, listener };
        self.pairs.add(pair);
        const drop = () => { client.destroy(); upstream.destroy(); self.pairs.delete(pair); };
        upstream.on('error', drop); upstream.on('close', drop); client.on('close', drop);
        upstream.write(first);
        client.pipe(upstream); upstream.pipe(client);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    self = new PgProxy(server, (server.address() as net.AddressInfo).port);
    return self;
  }

  /** 접속 문자열의 호스트 · 포트를 이 중계로 바꾼다 */
  urlFor(directUrl: string): string {
    const u = new URL(directUrl);
    u.hostname = '127.0.0.1';
    u.port = String(this.port);
    return u.toString();
  }
  /** 수신 연결을 끊고, 다시 붙는 것도 막는다 */
  cutListeners() {
    this.blocked = true;
    for (const p of [...this.pairs]) if (p.listener) { p.client.destroy(); p.upstream.destroy(); }
  }
  allowListeners() { this.blocked = false; }
  get listenerCount() { return [...this.pairs].filter((p) => p.listener).length; }
  async close() {
    for (const p of [...this.pairs]) { p.client.destroy(); p.upstream.destroy(); }
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}
