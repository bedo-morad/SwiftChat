<p align="center">
  <img src="Media/banner.png" alt="SwiftChat - real-time full-stack messaging application" width="100%">
</p>

# SwiftChat

SwiftChat is an authenticated messaging application that pairs an Angular client with a Spring Boot API, PostgreSQL persistence, Keycloak identity, and per-user STOMP notifications.

![Angular](https://img.shields.io/badge/Angular-22-DD0031?style=flat-square&logo=angular&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4-6DB33F?style=flat-square&logo=springboot&logoColor=white)
![Java](https://img.shields.io/badge/Java-17-ED8B00?style=flat-square&logo=openjdk&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Keycloak](https://img.shields.io/badge/Keycloak-4D4D4D?style=flat-square&logo=keycloak&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSockets-STOMP-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

> SwiftChat currently runs as a local development environment.

## Product Preview

<p align="center">
  <img src="docs/screenshots/workspace.png" alt="SwiftChat Night Signal workspace with conversation list and active chat" width="100%">
</p>
<p align="center"><em>Workspace with conversation previews.</em></p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/realtime-chat.png" alt="Real-time SwiftChat conversation showing presence, timestamps, unread state, and message status"></td>
    <td width="50%"><img src="docs/screenshots/media-and-emoji.png" alt="SwiftChat conversation with an image attachment and emoji picker"></td>
  </tr>
  <tr>
    <td align="center"><em>Real-time conversation,Image attachment and delivery state.</em></td>
    <td align="center"><em>Emoji interaction.</em></td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
    Browser[Angular 22 client]
    Keycloak[Keycloak]
    API[Spring Boot 4 API]
    WS[SockJS / STOMP]
    DB[(PostgreSQL)]
    Files[(Local media storage)]
    Spec[springdoc OpenAPI]
    Client[Angular services/models]

    Browser -->|Authenticate| Keycloak
    Keycloak -->|User Synchronization| API
    Keycloak -->|JWT| Browser
    Browser -->|Bearer-authenticated REST| API
    Browser <-->|Per-user notifications| WS
    WS --- API
    API -->|JPA| DB
    API -->|Multipart media| Files
    API -->|Expose locally| Spec
    Spec --> Client
    Client --> Browser
```

## Engineering Highlights

- Spring Security validates Keycloak JWTs for stateless API authentication and maps scope plus `resource_access.account.roles` to Spring authorities when that claim is present.
- A request filter synchronizes authenticated user profiles from JWT claims into PostgreSQL.
- One-to-one chat creation reuses an existing conversation for either ordering of the same participant pair.
- Real-time messaging uses the Angular SockJS/STOMP client subscription and Spring user-destination notifications for real time updates.
- The Angular client refreshes its access token shortly before it expires, and reopens a dropped STOMP connection with a current one. When the Keycloak session is gone, the user is sent to log in again.
- Chat responses derive unread counts from messages addressed to the current user with `SENT` state; messages transition to `SEEN` through the API.
- Favorites are stored per user in a `chat_favorite` join row with a unique `(user_id, chat_id)` constraint, and `ChatResponse.favoritedAt` is derived for the calling user.
- Multipart image uploads must be JPG, PNG, GIF or WebP, checked by file signature, and are stored under per-user directories on the local filesystem.
- `springdoc-openapi` exposes local Swagger/OpenAPI; the Angular services and models under `SwiftChat-UI/src/app/services/` are maintained manually (#22; see "API client" below).

## Features

- Keycloak sign-in and registration on pages that match the app, and authenticated API access
- One-to-one conversation creation and history
- Real-time text and image notifications through the SockJS/STOMP subscription
- Presence, unread counts, timestamps, and sent/seen indicators
- Per-user chat favorites with an All/Unread/Favorites conversation filter
- Pin one message per chat with a banner under the chat header; any participant can pin or unpin, and tapping the banner jumps to the pinned message
- Image attachments (JPG, PNG, GIF, WebP) and emoji interaction
- Full-screen image viewer with previous/next navigation through the chat's images, actual-size zoom, and download
- Responsive messaging workspace that shows one screen at a time on phones: the chat list, then the conversation

## Technology Stack

| Area | Technology |
| --- | --- |
| Frontend | Angular 22, TypeScript 6, SockJS/STOMP, Keycloak JS |
| Backend | Java 17, Spring Boot 4.1, Spring MVC, Spring Security OAuth2 resource server, Spring Data JPA, Spring WebSocket, springdoc-openapi |
| Data and infrastructure | PostgreSQL, Keycloak 26 with a Keycloakify login theme, Docker Compose, local filesystem media storage |

## Run Locally

### Prerequisites

- Java 17
- Node.js with npm 11-compatible tooling
- Docker with Docker Compose, or Podman with Docker Compose

1. Start PostgreSQL and Keycloak from the repository root:

   ```bash
   docker compose up -d
   ```

   The first run builds the login pages and can take several minutes. Keycloak then creates the `SwiftChat` realm and client by itself. If you already have SwiftChat containers from an older version, read [Existing containers](#existing-containers) first.

2. Start the backend from `SwiftChat/`:

   ```bash
   ./mvnw spring-boot:run
   ```

   On Windows:

   ```powershell
   .\mvnw.cmd spring-boot:run
   ```

3. Start the frontend from `SwiftChat-UI/`:

   ```bash
   npm install
   npm start
   ```

4. Open [http://localhost:4200](http://localhost:4200) and choose **Register** to create an account.

Notes:

PostgreSQL uses `username` / `password` and Keycloak's [admin console](http://localhost:9090) uses `admin` / `admin`. These are for local development only.

Chats and accounts are stored in the `postgres` and `keycloak` volumes, so they survive `docker compose down` and rebuilding the containers. `docker compose down -v` **deletes them**.

The backend runs on `http://localhost:8080`; Keycloak runs on `http://localhost:9090`. The frontend reads these URLs, its own, and the Keycloak realm and client from [`SwiftChat-UI/src/app/config.ts`](SwiftChat-UI/src/app/config.ts). If you change one, change the backend, realm and Docker Compose settings that match it too.

Database schema changes are Flyway migrations in `SwiftChat/src/main/resources/db/migration/` (`V1__initial_schema.sql` is the baseline generated from the original Hibernate mappings). Never edit a merged migration — Flyway checksums are validated on startup; add a new `V{n}__<description>.sql` file instead. Hibernate runs with `ddl-auto: validate`, so entity/schema drift fails startup rather than being silently applied. Existing local development databases created by the old `ddl-auto: update` setup baseline automatically on first start (`baseline-on-migrate: true`); if in doubt, drop and recreate the local database.

## Login pages

The sign-in, registration and other Keycloak pages are a [Keycloakify](https://www.keycloakify.dev/) theme in `SwiftChat-Login/`. The Docker image builds it, so you only need Node.js 24 or newer to work on the theme itself.

To preview changes without Keycloak:

```bash
cd SwiftChat-Login
npm install
npm start
```

Open [http://localhost:5173/?page=login.ftl](http://localhost:5173/?page=login.ftl) and change `page` to see another page, for example `register.ftl`, `login-update-password.ftl` or `error.ftl`. The data is made up by Keycloakify. All page names are in [Keycloak's base theme](https://github.com/keycloak/keycloak/tree/26.7.0/themes/src/main/resources/theme/base/login).

| To change | Edit |
| --- | --- |
| Colors, spacing, any page's look | `src/login/main.css` |
| Logo, title, alert and the big S around every page | `src/login/template/` |
| The doodles inside the S | `src/login/assets/doodles.svg`. The chat wallpaper is a copy of it, `SwiftChat-UI/src/app/pages/main/doodles.svg`, so change both |
| Wording | `src/login/i18n.ts` |
| The HTML of one page | Add a component in `src/login/pages/` and list it in `src/login/KcPage.ts` |

To see the changes in Keycloak, rebuild it. Accounts are kept:

```bash
docker compose up -d --build keycloak
```

### Realm settings

`SwiftChat-Login/keycloak/SwiftChat-realm.json` sets up the realm and client. Keycloak reads it only when the realm does not exist yet. After editing the file, either make the same change in the admin console or start fresh. After 5 wrong passwords in a row an account is locked for a minute, and longer if it continues, up to 15 minutes. Two wrong passwords within a second also lock it for a minute. The login page does not say so, because that would reveal that the account exists.

### Existing containers

Older versions stored the chats, and before the login pages also the accounts, outside the `postgres` and `keycloak` volumes. The first `docker compose up -d` with this version replaces those containers, so you start with **an empty database**, and with no accounts if yours were made before the login pages. Nothing is carried over.

To clear everything, **including all chats and accounts**, and start fresh:

```bash
docker compose down -v
docker compose up -d
```

## API client

The typed Angular client under `SwiftChat-UI/src/app/services/` is manually maintained. There is no command or workflow to produce or update it (#22). Backend API changes are not reflected in the client automatically: developers must manually edit the client files to match. The current OpenAPI spec can be obtained from a running backend's springdoc (`/v3/api-docs`) whenever needed; no spec snapshot is committed.

## API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/users` | List users except the authenticated user |
| `GET` | `/api/v1/chats` | List the authenticated user's chats |
| `POST` | `/api/v1/chats?recipientId={recipientId}` | Create or retrieve a one-to-one chat; the sender is the authenticated user and `recipientId` is a query parameter |
| `PUT` | `/api/v1/chats/{chatId}/favorite` | Set or clear the authenticated user's favorite for a chat; JSON body `{ "favorite": true|false }` |
| `GET` | `/api/v1/messages/chat/{chatId}` | Retrieve a chat's message history |
| `POST` | `/api/v1/messages` | Persist a message |
| `POST` | `/api/v1/messages/upload-media?chatId={chatId}` | Upload and persist an image message (JPG, PNG, GIF or WebP up to 50 MB; other types get `400`); `chatId` is a query parameter and `file` is a multipart form field |
| `PATCH` | `/api/v1/messages` | Mark received chat messages as seen |
| `PATCH` | `/api/v1/messages/{messageId}` | Edit a text message sent by the authenticated user; JSON body `{ "content": "..." }`, returns the updated message with `editedAt`, or a uniform `404` for a missing message or a non-sender |
| `DELETE` | `/api/v1/messages/{messageId}` | Delete a message sent by the authenticated user for everyone; returns `204`, or a uniform `404` for a missing message or a non-sender |
| `POST` | `/api/v1/messages/{messageId}/pin` | Pin a message for the chat (participants only; replaces any current pin); returns `{chatId, pinnedMessageId}`, or a uniform `404` for a missing message or a non-participant |
| `DELETE` | `/api/v1/messages/{messageId}/pin` | Unpin that message if it is the chat's current pin; returns the current `{chatId, pinnedMessageId}`, or a uniform `404` for a missing message or a non-participant |
| SockJS/STOMP | `/ws` | Establish the real-time notification channel |

## Repository Structure

```text
SwiftChat/
|-- SwiftChat/        Spring Boot backend
|-- SwiftChat-UI/     Angular frontend
|-- SwiftChat-Login/  Keycloak login pages, realm and image
|-- docs/screenshots/ Product screenshots
|-- Media/            Brand assets
|-- AGENTS.md         Rules for coding agents, mostly for the frontend
`-- docker-compose.yml
```

## Current Scope

- One-to-one conversations
- Local development deployment
- Local filesystem media storage
- Unpaginated collections and message history
