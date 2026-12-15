# DM Video

Displays an approved Dynamic Media OpenAPI video with configurable playback,
layout, appearance, control-bar transitions, and WebVTT captions.

With CCA open, choose a video or select an existing DM Video in EW Layout.
**Select** inserts at the cursor; **Update video** uses guarded replacement.
**Choose another asset** opens the picker. **Back to video settings** reloads
saved settings and discards unsaved edits.

| DM Video | |
| --- | --- |
| Video | A link to `https://delivery-p123-e456.adobeaemcloud.com/adobe/assets/urn:aaid:aem:<asset-id>/play` |
| Viewer Config | `{"preset":null,"overrides":{"autoplay":true,"muted":true,"styles":{"--dm-accent-color":"#ff6600"}}}` |

A one-cell video row is also supported. JSON is ordinary text so EW/DA can save
it without custom attributes. Missing Viewer Config uses block defaults.
Invalid JSON or unsupported settings fail explicitly. Never include credentials.
Only HTTPS Adobe `delivery-*.adobeaemcloud.com` URLs ending in
`/adobe/assets/urn:aaid:aem:<asset-id>/play` are supported. Custom image delivery
hosts do not enable custom video hosts.

## One configuration format

Viewer Config always contains `preset` (a name or `null`) and `overrides`:

```json
{"preset":null,"overrides":{}}
```

```json
{"preset":"Video-theme","overrides":{"autoplay":true,"styles":{"--dm-accent-color":"#ff6600"}}}
```

The rule is **baseline + explicit overrides**. Base uses block defaults.
A named preset uses current native viewer/preset settings. CCA imports playback,
transition, and supported appearance values from that preset but saves only
edits, not a frozen baseline or a preset snapshot. Bare `{}` and the earlier
flat settings/snapshot formats are not supported.

An untouched named preset saves `{"preset":"Video-theme","overrides":{}}`.
The block passes `config: "Video-theme"` to the native viewer, plus only explicit
parameter overrides and required asset sources/solution metadata. The viewer
loads its current theme, playback rates, bitrates, and other preset-only options.
Unmodified values keep following backend updates. Base instead resolves its
overrides against block defaults before preparing the same embed call.

CCA writes `/play?viewerPreset=<name>` alongside a named configuration; the URL
and JSON reference must agree. Base removes the query. No preview-backend URL,
credentials, stylesheet content, or preset settings snapshot is saved.

Reopening fetches current preset settings and CSS from the video's delivery
origin, then overlays saved edits. The CSS asset must be under
`/adobe/assets/urn:aaid:aem:.../original/as/...css` on that same origin, without
credentials, query, or fragment. CCA parses an unattached stylesheet and reads
only supported variables from the matching `.<themescopeid> .video-js` rule.
It does not inject preset CSS into the authoring panel.

Loading is anonymous, rejects redirects, and has a 15-second deadline and
256 KiB limit per response. Confirmation stays disabled while loading or after
a failure. Retry reloads the baseline. Switching blocks, presets, or to Base
discards stale requests; repeated callbacks for the same selection preserve edits.

Changing a value back to the loaded baseline removes its override. Existing
explicit overrides remain explicit when a backend update happens to match them.
**Reset to preset** removes all overrides; Base offers **Reset to block defaults**.
Clearing a color or resetting a slider releases only that appearance override.

## Playback and layout

Base defaults: autoplay off, controls on, loop off, muted off, responsive on,
fill on, fluid off, Smart Crop on, transition `fade,2,0.5`, and no captions or
appearance overrides. A named preset without a crop mode uses native Smart Crop
off; it does not inherit Base's default-on mode.

`overrides` supports boolean `autoplay`, `controls`, `loop`, `muted`, `responsive`,
`fill`, and `fluid`; `mode` is `"smartcrop"` or `""` (off). Browsers may block
autoplay, especially when unmuted.

In Smart Crop mode, the frame follows block width: square below 600px, 4:3 from
600px, and 16:9 from 900px. The viewer chooses the crop for that frame. Parent-only
resizes refresh cropping; fluid viewer styles still fill the frame. Otherwise,
the inline frame is 16:9. The mode comes from the current preset plus overrides,
not a saved copy of the preset.

In both modes, the non-fullscreen player fills the positioned, block-owned frame
absolutely, including when the viewer uses fluid styles. This avoids WebKit's
in-flow percentage-height sizing expanding the frame beyond its preferred aspect
ratio. Fullscreen remains viewer-controlled.

Smart Crop never receives a `posterimage` parameter. Base or an explicit mode-off
override supplies the asset thumbnail; when the mode is inherited from a named
preset, poster handling stays with the native viewer.

The hosted viewer currently fails during initialization with controls off.
The block reads the current effective visibility, temporarily initializes controls
on only when needed, then calls the player's `controls(false)` API. This runtime
workaround is not saved as an override and does not freeze preset visibility.

`transition` uses `effect,delay,duration`, in seconds. Effects are `fade`, `slide`,
`cut`, and `none`; delay `-1` keeps controls visible.

Each `captions` track contains `src` (public HTTPS WebVTT URL), `label`, `language`
(for example `en-US`), `kind` (`captions` or `subtitles`), and `default` (boolean).
At most one track can be default. `captionsLang` maps to the viewer's `language`
parameter. Caption URLs must permit cross-origin browser access. Captions are
passed as arrays through the JavaScript API, not URL-encoded JSON.

## Appearance

Only explicit variable overrides are saved in `overrides.styles`:

| Variable | Controls |
| --- | --- |
| `--dm-control-bar-bg` | Control-bar background color |
| `--dm-accent-color` | Progress and volume accent color |
| `--dm-icon-color` | Icon color |
| `--dm-big-play-bg` | Play-button background color |
| `--dm-progress-rail-bg` | Progress-rail background color |
| `--dm-border-color` | Play-button border color |
| `--a11y-slider-track-color` | Accessible progress/volume track color |
| `--dm-control-bar-scale` | Control-bar size |
| `--dm-big-play-scale` | Play-button size |
| `--dm-big-play-border-radius` | Play-button corner radius |
| `--dm-big-play-aspect-ratio` | Play-button width/height ratio |

Colors accept hex, named colors, `rgb()`/`rgba()`, or `hsl()`/`hsla()`. Sizes accept
positive `px`, `em`, `rem`, or `%`; radius also accepts zero. Ratios contain positive
numbers, for example `16/9`. Arbitrary CSS, URLs, and variable names are rejected.

Overrides use a block-owned stylesheet under a unique container class so players
do not affect one another. Named-preset overrides use `!important` to take
precedence over preset declarations. The stylesheet stays outside the container
because the viewer clears it during setup, and is removed with the block.

## Runtime

The block uses the direct embed API, not an iframe or the HTML returned by `/play`.
It loads `DMVideoViewer.js` from the asset's delivery origin and calls
`new dmviewers.VideoViewer({ containerId, params }).init()`. Loaders are shared
per delivery host. Players initialize on document attachment, including EW's
off-DOM replacements. Removal disposes the player and its resize observer.

The asset path supplies `/manifest.mpd`, `/manifest.m3u8`, and, when explicitly
needed, `/as/thumbnail.jpeg?preferwebp=true`. Named presets are read from
`/adobe/assets/viewerPresets/<name>` to resolve layout/controls, while the native
viewer manages preset playback and CSS. No delivery hosts or preset names are
hardcoded. No selector SDK or CCA UI loads on published pages.

Delivery assets, preset APIs/styles, viewer bundles, and captions must be
accessible to visitors. Initialization failures show a message; normal playback
errors are handled by the viewer. Wait for EW autosave, then preview and publish.
