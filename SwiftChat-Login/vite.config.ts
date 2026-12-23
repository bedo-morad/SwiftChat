import angular from '@analogjs/vite-plugin-angular';
import { keycloakify } from 'keycloakify/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    mainFields: ['module'],
  },
  plugins: [
    angular({ tsconfig: 'tsconfig.json', disableTypeChecking: false }),
    keycloakify({
      themeName: 'swiftchat',
      accountThemeImplementation: 'none',
      // Build one JAR, for the Keycloak version in the Dockerfile.
      keycloakVersionTargets: {
        '22-to-25': false,
        'all-other-versions': 'swiftchat-login.jar',
      },
    }),
  ],
});
