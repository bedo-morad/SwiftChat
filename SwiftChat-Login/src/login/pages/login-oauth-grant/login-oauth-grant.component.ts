import { Component, inject, type TemplateRef, viewChild } from '@angular/core';
import type { TemplateSlots } from '@keycloakify/angular/login/classes/template-slots';
import { LOGIN_I18N } from '@keycloakify/angular/login/tokens/i18n';
import { KC_LOGIN_CONTEXT } from '@keycloakify/angular/login/tokens/kc-context';
import type { I18n } from '../../i18n';
import type { KcContext } from '../../KcContext';

/**
 * Asks whether another app may use the account.
 *
 * Our own copy because Keycloakify 22.1.4 leaves the names off the Yes and No buttons.
 * Keycloak tells them apart by name, so there "No" grants access too.
 */
@Component({
  selector: 'kc-login-oauth-grant',
  templateUrl: './login-oauth-grant.component.html',
})
export class LoginOauthGrantComponent implements TemplateSlots {
  readonly kcContext =
    inject<Extract<KcContext, { pageId: 'login-oauth-grant.ftl' }>>(KC_LOGIN_CONTEXT);
  readonly i18n = inject<I18n>(LOGIN_I18N);
  readonly displayMessage = false;
  readonly headerNode = viewChild<TemplateRef<HTMLElement>>('headerNode');

  readonly clientName = this.kcContext.client.name
    ? this.i18n.advancedMsgStr(this.kcContext.client.name)
    : this.kcContext.client.clientId;
}
