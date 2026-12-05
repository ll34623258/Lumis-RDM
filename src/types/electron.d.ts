import type { LumisApi } from '../../shared/api';

declare global {
  interface Window {
    lumis?: {
      api: LumisApi;
    };
  }
}

export {};
