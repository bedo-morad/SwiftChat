import {HttpInterceptorFn} from '@angular/common/http';
import {inject} from '@angular/core';
import {from, switchMap} from 'rxjs';
import {ApiConfiguration} from '../../services/api-configuration';
import {KeycloakService} from '../keycloak/keycloak-service';

export const keycloakHttpInterceptor: HttpInterceptorFn = (req, next) => {
  const keycloakService = inject(KeycloakService);
  if (!isApiRequest(req.url, inject(ApiConfiguration).rootUrl)) {
    return next(req);
  }
  return from(keycloakService.getValidToken()).pipe(
    switchMap(token => next(req.clone({setHeaders: {Authorization: `Bearer ${token}`}})))
  );
};

/** Compares origins, because a prefix check would also match http://localhost:8080@example.com. */
function isApiRequest(url: string, rootUrl: string): boolean {
  return new URL(url, document.baseURI).origin === new URL(rootUrl, document.baseURI).origin;
}
