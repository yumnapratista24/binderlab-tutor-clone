export type SeedState = 'idle' | 'pending' | 'ready' | 'failed'

let state: SeedState = 'idle'

export const seedState = {
  get: (): SeedState => state,
  set: (next: SeedState): void => {
    state = next
  }
}
