// 모델 화면 확장 등록 — 확장마다 import 한 줄(406c · 406g · 603w가 자기 파일을 더한다)
import { registerBuiltin } from './builtin';
import { registerRelExt } from '../relations/register';

let done = false;
export function registerModelExtensions(): void {
  if (done) return;
  done = true;
  registerBuiltin();
  registerRelExt();
}
