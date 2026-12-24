import { appConfig } from './app.config';
import { ApiConfiguration } from './services/api-configuration';

describe('appConfig', () => {
  // Without this provider the API client silently uses its own built-in default.
  it('gives the API client the backend URL', () => {
    expect(appConfig.providers).toContainEqual({
      provide: ApiConfiguration,
      useValue: { rootUrl: 'http://localhost:8080' },
    });
  });
});
