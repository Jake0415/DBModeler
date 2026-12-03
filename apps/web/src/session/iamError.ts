export type IamAction = 'create' | 'save' | 'reset' | 'unlock' | 'resume' | 'stop' | 'load';
export type IamFailure = { kind: 'session' } | { kind: 'stale' | 'text'; text: string } | { kind: 'field'; field: string; text: string };
export const iamFailure = (_r: unknown, _a: IamAction): IamFailure & { text?: string } => ({ kind: 'text', text: '' });
