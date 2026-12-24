import { i18nBuilder } from '@keycloakify/angular/login';
import type { ThemeName } from '../kc.gen';

const { getI18n, ofTypeI18n } = i18nBuilder
  .withThemeName<ThemeName>()
  .withCustomTranslations({
    en: {
      // Keycloak's own text. Keycloakify's says the account is disabled, which reveals that it exists.
      accountTemporarilyDisabledMessage: 'Invalid username or password.',
      backToLogin: 'Back to Login',
      backToApplication: 'Back to Application',
    },
  })
  .build();

type I18n = typeof ofTypeI18n;

export { getI18n, type I18n };
