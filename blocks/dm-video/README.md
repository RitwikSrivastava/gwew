# DM Video

Displays an approved Dynamic Media OpenAPI video with per-video viewer settings.
Use the Content Advisor panel to select a video and configure playback, layout,
control-bar transitions, and WebVTT captions before clicking **Select**.

The panel inserts this block at the cursor, or updates a selected DM Video block
using EW's guarded replacement. Reselecting the same asset in an existing block
restores its saved settings. Selecting a different asset starts with defaults.

| DM Video | |
| --- | --- |
| Video | A link to `https://delivery-p123-e456.adobeaemcloud.com/adobe/assets/urn:aaid:aem:<asset-id>/play` |
| Viewer Config | `{"autoplay":false,"controls":true,"loop":false,"muted":false,"isLetterBoxed":true,"responsive":true,"fill":true,"fluid":false,"transition":"fade,2,0.5","captions":[],"captionsLang":""}` |

A one-cell video row is also supported. The JSON is ordinary text so EW/DA
can save it without custom attributes. Missing settings use defaults; invalid
JSON or unsupported settings fail explicitly. Never put credentials in the
URL or configuration. Only Adobe `delivery-*.adobeaemcloud.com` URLs under
`/adobe/assets/urn:aaid:aem:.../play`, without query parameters, are supported.
Image custom-origin/base-path overrides do not enable custom video hosts.

Playback settings are booleans. `isLetterBoxed` keeps the whole video visible;
`responsive` adapts controls, `fill` fills the player container, and `fluid`
lets the viewer adapt its height. The inline player container is 16:9.
Browsers may block autoplay, especially when unmuted.

`transition` uses `effect,delay,duration`, with times in seconds. Effects are
`fade`, `slide`, `cut`, and `none`. A delay of `-1` keeps controls visible.

Each caption track contains `src` (public HTTPS WebVTT URL), `label`,
`language` (for example `en-US`), `kind` (`captions` or `subtitles`), and
`default` (boolean). At most one track can be the default. `captionsLang`
optionally chooses the initial language. The caption host must permit the
browser's cross-origin requests. No credentials accompany authored tracks.

The block uses the viewer's direct embed API, not an iframe. It loads
`DMVideoViewer.js` from the saved `/play` URL's delivery origin and calls
`new dmviewers.VideoViewer({ containerId, params }).init()` in a uniquely named
container inside the block. The loader is shared by videos on the same delivery
host. Removing a block disposes its initialized player.

The `/play` asset path supplies `/manifest.mpd`, `/manifest.m3u8`, and
`/as/thumbnail.jpeg?preferwebp=true`. The saved JSON supplies viewer parameters.
No asset IDs, delivery hosts, or presets are hardcoded. The block does not fetch
or execute the HTML returned by `/play`. The saved link remains `/play`;
configuration stays in its own JSON row. Captions are
passed as an array, not URL-encoded JSON: the supplied viewer implementation
only accepts caption arrays through its JavaScript configuration, despite the
URL-parameter documentation. `captionsLang` maps to the implementation's
`language` parameter.

No CA selector SDK or CCA authoring UI loads on published pages. The Adobe viewer loader,
its bundles, the asset, and caption URLs must be accessible to visitors.
Loading/initialization failures show a message; normal playback failures are
handled by the Adobe viewer. Wait for EW autosave, then preview and publish.
