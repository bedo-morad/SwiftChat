interface Entry {
  key: string;
  state: unknown;
}

/**
 * Stands in for `history` and `navigation`. Like the browser, it goes back and forward
 * later, not at once. It starts on the entry of another page, followed by the app's own.
 */
export class FakeHistory {
  private entries: Entry[] = [{ key: 'other-page', state: null }, { key: 'app', state: null }];
  private current = 1;
  private nextKey = 1;

  /** What the Navigation API lists: only entries of this app. */
  readonly navigation = {
    entries: () => this.entries.map(({ key }, index) => ({ key, index })).slice(1),
    currentEntry: undefined as { key: string; index: number } | undefined,
  };

  constructor() {
    Object.defineProperty(this.navigation, 'currentEntry', {
      get: () => ({ key: this.entries[this.current].key, index: this.current }),
    });
  }

  get state(): unknown {
    return this.entries[this.current].state;
  }

  get length(): number {
    return this.entries.length;
  }

  /** Whether the app was left for the page before it. */
  get leftApp(): boolean {
    return this.current === 0;
  }

  pushState(state: unknown): void {
    this.entries.splice(this.current + 1, Infinity, { key: `entry-${this.nextKey++}`, state: structuredClone(state) });
    this.current++;
  }

  replaceState(state: unknown): void {
    this.entries[this.current].state = structuredClone(state);
  }

  go(steps: number): void {
    setTimeout(() => {
      if (this.entries[this.current + steps]) {
        this.current += steps;
        window.dispatchEvent(new PopStateEvent('popstate', { state: this.state }));
      }
    });
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }
}
