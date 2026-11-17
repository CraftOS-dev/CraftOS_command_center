// @ts-nocheck
/**
 * AppController — kept as a no-op shell so the agent-aware capture pipeline
 * continues to work. All data flow for CraftOS Command Center goes through
 * api.ts directly from the domain components.
 */

import type { AppState } from './types'

export class AppController {
  private state: AppState = { initialized: true, loading: false, error: null }

  async initialize(): Promise<void> {
    /* no-op */
  }

  cleanup(): void {
    /* no-op */
  }

  getState(): AppState {
    return { ...this.state }
  }
}
