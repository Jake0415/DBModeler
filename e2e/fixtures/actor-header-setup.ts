// 행위자 헤더 장치 자체 점검(T-P3-027 · TP3027-01) — playwright.config.ts globalSetup. 어느 작업자도 시작하기 전에
// request 문맥 · page.request에 X-NeoDB-Actor가 실제로 붙는지 확인하고, 안 붙으면 호환성 오류(Playwright 판 · 원인)로 실행을 중단한다.
// 설정 파일(installActorHeader)은 이 주 프로세스와 작업자에서 같은 playwright-core 파일에 장치를 달아, 여기서 통과하면 작업자도 같다.
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
import { verifyActorHeader } from './actor-header';

export default async function actorHeaderSetup(): Promise<void> {
  await verifyActorHeader();
}
