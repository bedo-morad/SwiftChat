import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  type Type,
  untracked,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import type { TemplateSlots } from '@keycloakify/angular/login/classes/template-slots';
import { LoginResourceInjectorService } from '@keycloakify/angular/login/services/login-resource-injector';
import { LOGIN_I18N } from '@keycloakify/angular/login/tokens/i18n';
import { KC_LOGIN_CONTEXT } from '@keycloakify/angular/login/tokens/kc-context';
import doodlesUrl from '../assets/doodles.svg';
import logoUrl from '../assets/logo.webp';
import type { I18n } from '../i18n';
import type { KcContext } from '../KcContext';

/**
 * The layout around every login page: logo, title, alert and the big S.
 * Based on Keycloakify's own template (see LICENSE-keycloakify), without the language menu
 * because the app is in English only.
 */
@Component({
  selector: 'kc-root',
  templateUrl: './template.component.html',
  imports: [AsyncPipe, NgTemplateOutlet],
})
export class TemplateComponent {
  readonly kcContext = inject<KcContext>(KC_LOGIN_CONTEXT);
  readonly i18n = inject<I18n>(LOGIN_I18N);

  /** Both are set by Keycloakify when it starts the app. */
  readonly page = input<Type<unknown>>();
  readonly userProfileFormFields = input<Type<unknown>>();

  /** Loads Keycloak's scripts, such as the one that notices a sign-in in another tab. */
  readonly isReady$ = inject(LoginResourceInjectorService).injectResource(false);

  readonly pageOutlet = viewChild('pageOutlet', { read: ViewContainerRef });
  /** What the current page wants shown around its form: title, alert, info line. */
  readonly slots = signal<TemplateSlots>({});
  readonly message = computed(() => {
    const { message, isAppInitiatedAction } = this.kcContext;
    const isShown = this.getMessageOverride() ?? this.slots().displayMessage ?? true;
    return isShown && !(message?.type === 'warning' && isAppInitiatedAction) ? message : undefined;
  });

  readonly titleOverride = this.getTitleOverride();
  readonly logoUrl = logoUrl;
  readonly doodlesUrl = doodlesUrl;
  readonly sPath =
    'M272.4 0L247.9 59.2H160C130 59.2 111.7 67 111.7 82.8C111.7 90 118 94.3 131.4 98.5L188.3 116.7C228 129 245.2 147 245.2 176C245.2 236 196 273.9 118 273.9H0L24.6 213.7H122C154 213.7 172.4 204 172.4 190C172.4 183 166 178.5 153.1 173.7L93.1 152.6C62 141 45 126 45 98C45 40 97 0 181 0Z';

  constructor() {
    inject(Title).setTitle(this.i18n.msgStr('loginTitle', this.kcContext.realm.displayName));

    effect(() => {
      const page = this.page();
      const outlet = this.pageOutlet();
      if (page && outlet) {
        untracked(() => this.showPage(page, outlet));
      }
    });
  }

  /**
   * Keycloakify checks the registration and profile fields when you leave them, so the submit
   * button would still be disabled when you press Enter in the last one. This checks them on
   * every keystroke. Errors still wait until you leave the field.
   *
   * Fields that take several values (those with add and remove buttons) are left alone: Keycloakify
   * recreates their inputs on every check, which would lose the focus and what you type.
   */
  checkWhileTyping(event: Event) {
    const field = event.target as HTMLElement;
    const isTextField = field.matches(
      'kc-user-profile-form-fields :is(input, textarea):not([type=checkbox], [type=radio])',
    );
    const isMultiValued = field.matches(':has(~ kc-add-remove-buttons-multi-valued-attribute)');
    if (isTextField && !isMultiValued) {
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  private showPage(page: Type<unknown>, outlet: ViewContainerRef) {
    outlet.clear();
    const pageRef = outlet.createComponent(page);
    const instance = pageRef.instance as TemplateSlots;
    if ('userProfileFormFields' in instance) {
      pageRef.setInput('userProfileFormFields', this.userProfileFormFields());
    }
    this.slots.set(instance);
  }

  /**
   * Whether to show the alert on pages where Keycloakify decides this differently from Keycloak.
   * The conditions come from the .ftl files of Keycloak 26.7.0: an error that is already shown
   * at its field must not appear twice, and any other message must not get lost.
   */
  private getMessageOverride(): boolean | undefined {
    const { pageId, messagesPerField } = this.kcContext;
    switch (pageId) {
      case 'register.ftl':
      case 'idp-review-user-profile.ftl':
        return messagesPerField.exists('global');
      case 'login-password.ftl':
        return !messagesPerField.existsError('password');
      case 'login-otp.ftl':
      case 'login-reset-otp.ftl':
        return !messagesPerField.existsError('totp');
      case 'login-reset-password.ftl':
        return !messagesPerField.existsError('username');
      case 'login-recovery-authn-code-input.ftl':
        return !messagesPerField.existsError('recoveryCodeInput');
      case 'login-oauth2-device-verify-user-code.ftl':
      case 'delete-account-confirm.ftl':
      case 'login-x509-info.ftl':
        return true;
      default:
        return undefined;
    }
  }

  /** The title for pages where Keycloakify's own is wrong or missing. */
  private getTitleOverride(): string | undefined {
    switch (this.kcContext.pageId) {
      case 'login-config-totp.ftl':
        return this.i18n.msgStr('loginTotpTitle');
      case 'select-organization.ftl':
        return this.i18n.msgStr('doLogIn');
      default:
        return undefined;
    }
  }
}
