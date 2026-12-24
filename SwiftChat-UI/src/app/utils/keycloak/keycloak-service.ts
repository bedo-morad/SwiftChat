import {Service} from '@angular/core';
import Keycloak from 'keycloak-js';

/** Refresh this long before expiry, so a token does not expire while a request is on its way. */
const MIN_TOKEN_VALIDITY_SECONDS = 30;

@Service()
export class KeycloakService {
  private _keycloak: Keycloak | undefined;

  constructor() {
  }

  get keycloak() {
    if (!this._keycloak) {
      this._keycloak = new Keycloak({
        url: 'http://localhost:9090',
        realm: 'SwiftChat',
        clientId: 'SwiftChat'
      })
    }
    return this._keycloak;
  }

  async init() {
    const authenticated = await this.keycloak.init({
      onLoad: 'login-required'
    });
  }

  async login() {
    await this.keycloak.login();
  }

  /**
   * The access token, refreshed first when it is about to expire. keycloak-js shares
   * one refresh between parallel calls. When Keycloak says the session is gone, it
   * also opens the login page, because init() uses `login-required`. Any other
   * failure, such as a lost connection, keeps the session, so a later call can retry.
   */
  async getValidToken(): Promise<string> {
    try {
      await this.keycloak.updateToken(MIN_TOKEN_VALIDITY_SECONDS);
    } catch (error) {
      if (!this.keycloak.token || this.keycloak.isTokenExpired()) {
        throw error;
      }
    }
    return this.keycloak.token as string;
  }

  get userId(): string {
    return this.keycloak?.tokenParsed?.sub as string;
  }

  get isTokenValid() {
    return !this.keycloak.isTokenExpired();
  }

  get fullName(): string {
    return this.keycloak?.tokenParsed?.['name'] as string;
  }

  logout() {
    return this.keycloak.logout({redirectUri: 'http://localhost:4200'});
  }

  accountManagement() {
    return this.keycloak.accountManagement();
  }
}
