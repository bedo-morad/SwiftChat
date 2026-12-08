import {ApplicationConfig, provideBrowserGlobalErrorListeners, provideAppInitializer, inject} from '@angular/core';
import {provideRouter} from '@angular/router';
import {routes} from './app.routes';
import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {KeycloakService} from './utils/keycloak/keycloak-service';
import {keycloakHttpInterceptor} from './utils/http/keycloak-http-interceptor';
import {provideHotToastConfig} from '@ngxpert/hot-toast';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHotToastConfig({
      theme: 'snackbar',
      position: 'top-right',
      duration: 4000,
      style: {
        background: '#181d1a',
        color: '#f5f7f6',
        border: '1px solid #344039',
      },
    }),
    provideRouter(routes),
    provideHttpClient(
      withInterceptors([keycloakHttpInterceptor])
    ),
    provideAppInitializer(() => {
      const initFunction = ((key: KeycloakService) => {
        return () => key.init();
      })(inject(KeycloakService));
      return initFunction()
    })
  ]
};
