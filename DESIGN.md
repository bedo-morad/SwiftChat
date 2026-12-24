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

Use Figtree everywhere, served by the app itself (`--swift-font` in `styles.scss`). It is the variable font, Latin and Latin Extended only, so other scripts such as Arabic use the system font. While it loads, Arial or Liberation Sans stands in, resized to Figtree's metrics so text barely moves. Numbers that change live use `tabular-nums`. Interface copy uses sentence case. Names and primary labels use 600 weight; timestamps and metadata use compact regular text without decorative letter spacing.

## Geometry

Controls and message bubbles use 6-8px radii. Avatars, presence dots, and unread counters remain circular. The app fills the browser window with no outer gap, border or shadow. Panels are not floating cards; borders separate the three workspace zones.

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

- The theme bundles its own copy of Figtree. Page titles are 36px at 600 weight, or 30px on narrow screens.
- A 384px column on the left holds the logo, title and form. The big S from the logo, filled with the same doodles as the chat wallpaper, runs off the right side and is decoration only.
- Fields and buttons are 48px high. Field borders are `#6A7A71` so they stand out from the canvas. Links and checkboxes have a 44px touch area.
- Each page has one filled green button. Other buttons are outlined.
- Below 900px the S becomes a 184px strip above the title.

## Responsive Behavior

Above 620px, the utility rail, conversation list, and active chat stay side by side. Narrower windows may shrink the rail and list, but controls, message content, and media must not overlap or escape the viewport.

At 620px and below, the app shows one screen at a time:

- **Chat list:** full width. The rail becomes a 57px top bar with the brand mark on the left and account and log out on the right. The title is 1.6rem, and rows are 76px high with a divider that starts at the text. The "No conversation selected" panel is not shown.
- **Conversation:** the whole screen, without the bar. The chat header starts with a back button. Bubbles take up to 84% of the width.
- The header's back button and the browser's Back both return to the list and deselect the chat, so new messages count as unread. Back closes an open image viewer, delete dialog or contact list first.
- Opening a chat moves focus to its name, not to the message box, which would open the keyboard. Going back moves focus to the chat's row.
- Touch targets are at least 44px. Filters and message menus look smaller and extend their touch area.
- Bars extend into the safe areas around a notch or home indicator, and their controls stay clear of them.
- The image viewer uses the full width and moves previous/next into a solid 64px bottom bar.

Crossing 620px keeps the open chat.

## Motion

Use short color, border, and transform transitions only. On phones, the screen being opened fades in over 180ms while moving 20px. Under `prefers-reduced-motion: reduce`, remove optional transitions and glow animation.
