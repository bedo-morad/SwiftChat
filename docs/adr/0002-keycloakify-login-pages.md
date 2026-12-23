# Keycloak's login pages are rebuilt with Keycloakify

Keycloak's login pages (#45) look nothing like SwiftChat, and there are 38 of them. We keep Keycloak and rebuild its pages with Keycloakify for Angular, so one stylesheet and one shared layout cover every page. The theme lives in `SwiftChat-Login/`, and the Keycloak image builds it.

## Considered Options

- **CSS-only Keycloak theme**: no build step and no new dependency. Rejected because the layout cannot be shared, so each page needs its own work.
- **Hosted login (Clerk, Auth0, WorkOS)**: polished pages for little work. Rejected because the project must run offline, and everyone who runs it would need an account and keys.
- **Our own login with Spring Security**: full control over the pages. Rejected because it is the most code, and it makes us responsible for storing passwords, sessions and lockout.

## Consequences

- Building the image needs internet access and takes minutes the first time. Running it does not: fonts, logo and icons are bundled.
- Page HTML comes from Keycloakify, and so do its bugs. We take over a page only when CSS cannot fix it. So far that is `login-oauth-grant`, where "No" granted access.
- Keycloakify also ships its own message texts, which can differ from Keycloak's. We restore the lockout message, because Keycloakify's reveals that an account exists.
- Keycloakify's pages show server messages through a pipe that turns Angular's sanitizer off (info, error and the errors at fields). Our alert does not use it. Keycloak must keep escaping user input in those messages.
- Our template decides when to show the alert on some pages, following Keycloak 26.7.0's `.ftl` files. Check this and the points above when upgrading Keycloak or Keycloakify.
- The realm file is imported only when the realm does not exist, so later edits do not reach existing installations.
