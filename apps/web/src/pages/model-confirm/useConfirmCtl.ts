import type { ModelCheckPort } from './modelCheckPort';
import type { ConfirmPanelName, ModelConfirmHost } from './types';
export interface ConfirmCtl { host: ModelConfirmHost; panel: ConfirmPanelName; open(name: ConfirmPanelName): void }
export function useConfirmCtl(host: ModelConfirmHost, _o: { check?: ModelCheckPort } = {}): ConfirmCtl { return { host, panel: null, open: () => {} }; }
