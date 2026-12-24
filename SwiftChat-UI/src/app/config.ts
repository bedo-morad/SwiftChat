/** Where the app and the services it calls run. Edit this to run them elsewhere. */
export const config = {
  appUrl: 'http://localhost:4200',
  apiUrl: 'http://localhost:8080',
  keycloak: {
    url: 'http://localhost:9090',
    realm: 'SwiftChat',
    clientId: 'SwiftChat',
  },
} as const;
