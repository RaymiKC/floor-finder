import { useOutletContext } from 'react-router-dom';

import type { ToastTone } from '../components/Toast';

export interface AppOutletContext {
  demoEpoch: number;
  notify: (message: string, tone?: ToastTone) => void;
}

export function useAppOutletContext(): AppOutletContext {
  return useOutletContext<AppOutletContext>();
}
