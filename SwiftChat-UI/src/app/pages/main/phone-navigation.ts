import {computed, DestroyRef, effect, inject, Injectable, Injector, signal, Signal, untracked} from '@angular/core';

/** Same width as the phone styles in `main-phone.scss` and `chat-list.scss`. */
export const PHONE_QUERY = '(max-width: 620px)';
const STATE_KEY = 'swiftChatScreens';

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
   * @param show called when the user goes back or forward, with the screens to show.
   *   Screens it can't reopen may stay closed: their entry is then left again.
   */
  connect(openScreens: Signal<readonly string[]>, show: (screens: readonly string[]) => void): void {
    const wanted = computed(() => this.isPhone() ? openScreens() : []);
    const onResize = () => this.phone.set(this.query?.matches ?? false);
    const onPopState = () => {
      if (this.returning) {
        this.returning = false;
      } else if (this.isPhone()) {
        show(this.entryScreens());
      }
      this.sync(wanted());
    };

    // Entries of a page load that is gone, for example after a reload, mean nothing now.
    if (this.entryScreens().length) {
      history.replaceState({...history.state, [STATE_KEY]: []}, '');
    }
    this.query?.addEventListener('change', onResize);
    window.addEventListener('popstate', onPopState);
    this.destroyRef.onDestroy(() => {
      this.query?.removeEventListener('change', onResize);
      window.removeEventListener('popstate', onPopState);
    });
    effect(() => {
      const screens = wanted();
      untracked(() => this.sync(screens));
    }, {injector: this.injector});
  }

  private entryScreens(): readonly string[] {
    return history.state?.[STATE_KEY] ?? [];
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
    for (let next = depth + 1; next <= screens.length; next++) {
      history.pushState({...history.state, [STATE_KEY]: screens.slice(0, next)}, '');
    }
  }
}
