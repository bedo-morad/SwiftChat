# Voice messages are recorded as WebM/Opus with a Safari 18.4 floor

Voice messages (#11) must always play inline for the recipient — never a download fallback — while keeping the server free of media processing. From Safari 18.4 (macOS 15.4+), WebM container + Opus codec is the first format every browser engine both records and plays natively, so we standardize recording on it and declare Safari/iOS 18.4+ the supported floor; below-floor browsers get an unsupported toast instead of a degraded format.

## Considered Options

- **Server transcode every upload to MP3/AAC**: the only option guaranteeing playback regardless of sender/recipient vintage, and it fixes seek metadata — rejected because it puts an FFmpeg worker parsing untrusted uploads on the server, plus async processing for the overwhelmingly common seconds-long note.
- **Client-side JS/WASM encoding to Ogg/Opus (WhatsApp Web style)**: possible and proven (Telegram Web used it), but it solves the sender side only — pre-18.4 Safari still cannot play the resulting Ogg file — while adding a PCM capture pipeline, an encoder dependency in the app origin, and battery/CPU cost on every sender.
- **Native probe including MP4/AAC fallback**: produces a different format per sender browser, reintroducing unplayable combinations (e.g. AAC playback is OS-dependent in Firefox) and breaking the single-format guarantee.

## Consequences

- WhatsApp compatibility is explicitly not a goal: their Ogg/Opus voice-note format exists for native-app/server interop we don't have. Container is WebM even though the codec is the same Opus.
- Playback fetches the whole file from an authenticated endpoint on play (no `Range`, no bytes in the WebSocket notification or chat payload). MediaRecorder WebM has no seek index, so the custom player extracts duration after download and scrubs by native scan — instant for short notes, slow only at the 30-minute cap.
- Below-floor recipients who cannot play a voice message see an inline error, never a download link.
