# SwiftChat Design System

## Direction

Night Signal is a quiet, dark operational workspace with the softer geometry of Encrypted Relay. Graphite planes carry the interface; neon green communicates live state and action rather than decorating the screen.

## Color

- Canvas: `#0A0A0A`
- Surface: `#121412`
- Raised surface: `#181D1A`
- Border: `#242A26`
- Strong border: `#344039`
- Primary: `#2EE88A`
- Primary bright: `#52F2A4`
- Primary pressed: `#1BBE70`
- Text: `#F5F7F6`
- Muted text: `#A8B0AC`
- Danger: `#FF6B72`
- Control over photos: `rgba(18, 20, 18, 0.88)`
- Image viewer backdrop: `rgba(4, 7, 5, 0.70)`

Green is reserved for selected conversations, online status, unread state, keyboard focus, and the send action. Glow is limited to the brand mark and brief active/focus emphasis.

## Typography

Use `Segoe UI Variable`, `Segoe UI`, and the platform sans-serif fallback. Interface copy uses sentence case. Names and primary labels use 600 weight; timestamps and metadata use compact regular text without decorative letter spacing.

## Geometry

Controls and message bubbles use 6-8px radii. Avatars, presence dots, and unread counters remain circular. Panels are not floating cards; borders separate the three workspace zones.

## Components

- Icon-only actions are semantic buttons with `aria-label` and `title`.
- Incoming messages use raised graphite; outgoing messages use dark green.
- Selected rows use a green leading edge and quiet green-tinted surface.
- Focus uses a visible two-pixel green ring. Over photos, a two-pixel canvas line on each side keeps the ring visible.
- Image messages are buttons: hover or keyboard focus shows an expand badge in the top right corner.
- The image viewer is a modal dialog over a dimmed app: a 64px surface bar, the image fitted with square corners and never enlarged past its natural size, and 44px previous/next buttons beside it.
- The open conversation has a wallpaper of our own doodles behind the messages: Border color on Canvas, as a repeating 840px tile that stays still while the messages scroll. Text on top of it always sits in a bubble. Forced-colors mode and printing leave it out.
- Inactive future controls remain styled but use native `hidden` attributes.

## Login Pages

The Keycloak pages in `SwiftChat-Login/` use the same colors, radii, focus ring and motion rules, with these differences:

- Type is Figtree, bundled with the theme. Page titles are 36px at 600 weight, or 30px on narrow screens.
- A 384px column on the left holds the logo, title and form. The big S from the logo, filled with the same doodles as the chat wallpaper, runs off the right side and is decoration only.
- Fields and buttons are 48px high. Field borders are `#6A7A71` so they stand out from the canvas. Links and checkboxes have a 44px touch area.
- Each page has one filled green button. Other buttons are outlined.
- Below 900px the S becomes a 184px strip above the title.

## Responsive Behavior

Desktop and tablet retain utility rail, conversation list, and active chat side by side. Narrow screens may shrink the rail and list, but controls, message content, and media must not overlap or escape the viewport. No mobile drill-in flow is part of this system yet. At 620px and below, the image viewer uses the full width and moves previous/next into a solid 64px bottom bar.

## Motion

Use short color, border, and transform transitions only. Under `prefers-reduced-motion: reduce`, remove optional transitions and glow animation.
