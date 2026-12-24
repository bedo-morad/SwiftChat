import {ApplicationConfig, provideBrowserGlobalErrorListeners, provideAppInitializer, inject} from '@angular/core';
import {provideRouter} from '@angular/router';
import {routes} from './app.routes';
import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {KeycloakService} from './utils/keycloak/keycloak-service';
import {keycloakHttpInterceptor} from './utils/http/keycloak-http-interceptor';
import {provideApiConfiguration} from './services/api-configuration';
import {config} from './config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(
      withInterceptors([keycloakHttpInterceptor])
    ),
    provideApiConfiguration(config.apiUrl),
    provideAppInitializer(() => {
      const initFunction = ((key: KeycloakService) => {
        return () => key.init();
      })(inject(KeycloakService));
      return initFunction()
    })
  ]
};
