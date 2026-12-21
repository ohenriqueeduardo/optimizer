import type { MwApi } from './ipc';

declare global {
  interface Window {
    mwApi: MwApi;
  }
}
