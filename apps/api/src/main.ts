import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { Public } from './auth/guards.js';
import { HealthController } from './health.controller.js';
import { configureApp } from './openapi/routes.js';
import { adapterOptions } from './trust-proxy.js';

// 상태 확인은 로그인 없이
Public()(HealthController);

async function bootstrap() {
  // 출처 IP(req.ip)는 nginx(NEODB_TRUST_PROXY)가 넣은 X-Forwarded-For만 믿는다 — 비우면 아무도 믿지 않는다(T-P1-19, 인프라 03 §17.4)
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(adapterOptions(process.env)), { logger: ['error', 'warn', 'log'] });
  await configureApp(app);
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 4310);
  await app.listen(port, '0.0.0.0');
  console.log(`NeoDB API — http://localhost:${port}/api/v1 (healthz · readyz)`);
}
bootstrap();
