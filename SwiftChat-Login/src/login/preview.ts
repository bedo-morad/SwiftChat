import { createGetKcContextMock } from 'keycloakify/login/KcContext';
import { kcEnvDefaults, themeNames } from '../kc.gen';
import type { KcContext } from './KcContext';

const { getKcContextMock } = createGetKcContextMock({
  kcContextExtension: { themeName: themeNames[0], properties: kcEnvDefaults },
  kcContextExtensionPerPage: {},
});

/** Sample data for the page named in the URL, standing in for what Keycloak sends. */
export function getPreviewContext(): KcContext {
  const page = new URLSearchParams(location.search).get('page') ?? 'login.ftl';
  return getKcContextMock({ pageId: page as KcContext['pageId'] });
}
