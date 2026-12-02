// 자리 — RED 확인용(지금 동작: 기본 접힘 없음)
export interface TreeDefaultInput {
  mockup: string;
  canEditModel: boolean;
  treeParam: boolean;
  width: number;
}
export function defaultTreeMin(_i: TreeDefaultInput): boolean {
  return false;
}
export function viewportWidth(): number {
  return 0;
}
