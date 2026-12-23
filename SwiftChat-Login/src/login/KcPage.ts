import '@fontsource-variable/figtree';
import { getDefaultPageComponent, type KcPage } from '@keycloakify/angular/login';
import { UserProfileFormFieldsComponent } from '@keycloakify/angular/login/components/user-profile-form-fields';
import type { KcContext } from './KcContext';
import './main.css';
import { TemplateComponent } from './template/template.component';

export async function getKcPage(pageId: KcContext['pageId']): Promise<KcPage> {
  return {
    PageComponent: await getPageComponent(pageId),
    TemplateComponent,
    UserProfileFormFieldsComponent,
    doMakeUserConfirmPassword: true,
    // main.css replaces Keycloak's own styles completely.
    doUseDefaultCss: false,
    classes: {},
  };
}

/** Pages come from Keycloakify, except the ones listed here. */
async function getPageComponent(pageId: KcContext['pageId']) {
  switch (pageId) {
    case 'login-oauth-grant.ftl':
      return (await import('./pages/login-oauth-grant/login-oauth-grant.component'))
        .LoginOauthGrantComponent;
    default:
      return getDefaultPageComponent(pageId);
  }
}
