// 모델 화면 확장 등록 — 확장마다 import 한 줄(406c · 406g · 603w가 자기 파일을 더한다)
import { registerBuiltin } from './builtin';
import { registerRelExt } from '../relations/register';
import { registerViews } from '../views/register';

let done = false;
export function registerModelExtensions(): void {
  if (done) return;
  done = true;
  registerBuiltin();
  // 도구 막대 order 50이 겹친다 — 목업 순서대로 보기(#vw)를 논리·물리(#lp)보다 먼저 등록
  registerViews();
  registerRelExt();
}
