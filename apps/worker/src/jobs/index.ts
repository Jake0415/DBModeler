// 제품 작업 등록표 — 작업은 여기에만 더한다(T-P2-201 outbox 전달 · T-P2-502 투영 …). 이름 · 재시도 · 시간 제한 규칙은 ./registry.ts.
// 큐를 더하거나 재시도 · 시간 제한을 바꾸면 `npm run worker:install`(소유 계정)을 다시 실행해야 런타임이 시작된다.
import { createRegistry, type JobDefinition } from './registry.js';

export const productionJobs: readonly JobDefinition<never>[] = [];

export const productionRegistry = () => createRegistry(productionJobs);
