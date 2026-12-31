import {computed, DestroyRef, effect, inject, Injectable, Injector, signal, Signal, untracked} from '@angular/core';

/** Same width as the phone styles, which are in `main-phone.scss` and in the styles of components. */
export const PHONE_QUERY = '(max-width: 620px)';
const STATE_KEY = 'swiftChatScreens';
const LIST_ENTRY_KEY = 'swiftChatListEntry';

/**
 * Keeps one browser history entry for each screen opened on top of the chat list on
 * phones, so that Back closes the top one instead of leaving the app. Wider windows
 * add no entries. The URL never changes.
 */
@Injectable()
export class PhoneNavigation {
  // Missing in jsdom, where tests that don't stub it get the wide layout.
  private readonly query: MediaQueryList | undefined = window.matchMedia?.(PHONE_QUERY);
  private readonly phone = signal(this.query?.matches ?? false);
  readonly isPhone = this.phone.asReadonly();

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** A history.go() of ours has not arrived yet. Its popstate is not the user's. */
  private returning = false;

  /**
   * @param openScreens the screens open on top of the chat list, lowest first
   * @param closeOthers called when the user goes back, with the screens to keep open.
   *   An entry with screens that are closed is left again, so history never opens one.
   */
  connect(openScreens: Signal<readonly string[]>, closeOthers: (screens: readonly string[]) => void): void {
    const wanted = computed(() => this.isPhone() ? openScreens() : []);
    const onResize = () => this.phone.set(this.query?.matches ?? false);
    const onPopState = () => {
      if (this.returning) {
        this.returning = false;
      } else if (this.isPhone()) {
        closeOthers(this.entryScreens());
      }
      this.sync(wanted());
    };

    // After a reload nothing is open. A reload that signs in again also drops the state.
    if (this.entryScreens().length) {
      history.replaceState({...history.state, [STATE_KEY]: []}, '');
    }
    this.query?.addEventListener('change', onResize);
    window.addEventListener('popstate', onPopState);
    this.destroyRef.onDestroy(() => {
      this.query?.removeEventListener('change', onResize);
      window.removeEventListener('popstate', onPopState);
    });
    this.leaveOldEntries();
    effect(() => {
      const screens = wanted();
      untracked(() => this.sync(screens));
    }, {injector: this.injector});
  }

  private entryScreens(): readonly string[] {
    return history.state?.[STATE_KEY] ?? [];
  }

  /**
   * Goes back to the chat list's entry when a reload left it under the current one, so
   * that Back doesn't stop at entries of screens that are gone. The browser only lists
   * neighbouring entries of this origin, so this can't leave the app. The stored key is
   * used up first, so a page load that this causes doesn't go back again.
   */
  private leaveOldEntries(): void {
    // Without the Navigation API the old entries stay, and Back passes over them.
    if (!window.navigation) {
      return;
    }
    const key = sessionStorage.getItem(LIST_ENTRY_KEY);
    sessionStorage.removeItem(LIST_ENTRY_KEY);
    const list = key ? navigation.entries().find(entry => entry.key === key) : undefined;
    const steps = list ? list.index - (navigation.currentEntry?.index ?? 0) : 0;
    if (steps < 0) {
      this.returning = true;
      history.go(steps);
    }
  }

  /** Makes the current history entry match the open screens. */
  private sync(screens: readonly string[]): void {
    if (this.returning) {
      return;
    }
    const entry = this.entryScreens();
    const depth = entry.length;
    if (screens.length < depth) {
      this.returning = true;
      history.go(screens.length - depth);
      return;
    }
    // The router keeps its own data in the state, so copy it.
    if (entry.some((screen, index) => screen !== screens[index])) {
      history.replaceState({...history.state, [STATE_KEY]: screens.slice(0, depth)}, '');
    }
    if (window.navigation) {
      if (screens.length === 0) {
        sessionStorage.removeItem(LIST_ENTRY_KEY);
      } else if (depth === 0) {
        sessionStorage.setItem(LIST_ENTRY_KEY, navigation.currentEntry?.key ?? '');
      }
    }
    for (let next = depth + 1; next <= screens.length; next++) {
      history.pushState({...history.state, [STATE_KEY]: screens.slice(0, next)}, '');
    }
  }
}
