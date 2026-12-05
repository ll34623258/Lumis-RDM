import type { LumisApi } from '../../shared/api';
import { mockApi } from './mockApi';

const runtimeApi = typeof window !== 'undefined' ? window.lumis?.api : undefined;

export const lumisApi: LumisApi = runtimeApi ?? mockApi;
