import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { bootstrapKcApplication } from './kc.gen';

// Preview without Keycloak: `npm start`, then open /?page=register.ftl (or any other page id).
if (import.meta.env.DEV && !window.kcContext) {
  const { getPreviewContext } = await import('./login/preview');
  window.kcContext = getPreviewContext();
}

if (window.kcContext) {
  await bootstrapKcApplication({
    kcContext: window.kcContext,
    bootstrapApplication: ({ KcRootComponent, kcProvider }) =>
      bootstrapApplication(KcRootComponent, {
        providers: [provideZonelessChangeDetection(), kcProvider],
      }),
  });
}
