import type { ExtendKcContext } from 'keycloakify/login';
import type { KcEnvName, ThemeName } from '../kc.gen';

type KcContextExtension = {
  themeName: ThemeName;
  properties: Record<KcEnvName, string> & {};
};

/** The data Keycloak passes to a login page. */
export type KcContext = ExtendKcContext<KcContextExtension, {}>;
