# DM Video

Displays an approved Dynamic Media OpenAPI video with per-video viewer settings.
Use the Content Advisor panel to select a video and configure playback, layout,
appearance, control-bar transitions, and WebVTT captions before clicking **Select**.

The panel inserts this block at the cursor, or updates a selected DM Video block
using EW's guarded replacement. With CCA open, selecting an existing DM Video
in EW Layout opens its saved settings directly. Click **Update video** to save
without choosing the asset again, or **Choose another asset** to replace it.
**Back to video settings** reloads saved settings, discarding unsaved edits.
Selecting a different asset starts with defaults unless a viewer preset is selected.

| DM Video | |
| --- | --- |
| Video | A link to `https://delivery-p123-e456.adobeaemcloud.com/adobe/assets/urn:aaid:aem:<asset-id>/play` |
| Viewer Config | `{"autoplay":false,"controls":true,"loop":false,"muted":false,"responsive":true,"fill":true,"fluid":false,"mode":"smartcrop","transition":"fade,2,0.5","captions":[],"captionsLang":"","styles":{"--dm-accent-color":"#ff6600","--dm-control-bar-scale":"1.2em"}}` |

A one-cell video row is also supported. The JSON is ordinary text so EW/DA
can save it without custom attributes. Missing settings use defaults; invalid
JSON or unsupported settings fail explicitly. Never put credentials in the
URL or configuration. Only Adobe `delivery-*.adobeaemcloud.com` URLs under
`/adobe/assets/urn:aaid:aem:.../play` are supported. The only allowed query
parameter is `viewerPreset=<name>`. It identifies the original selection, but
does not override the saved Viewer Config or trigger a live preset lookup.
Image custom-origin/base-path overrides do not enable custom video hosts.

### Viewer presets

Select a preset in the video's Dynamic Media tab in CCA. It initializes the
editable playback, layout, and transition settings. **Select** saves both
`/play?viewerPreset=<name>` and Viewer Config atomically. For example:

```json
{
  "autoplay": false,
  "controls": true,
  "loop": false,
  "muted": false,
  "responsive": true,
  "fill": true,
  "fluid": false,
  "mode": "smartcrop",
  "transition": "fade,1,2",
  "captions": [],
  "captionsLang": "",
  "styles": { "--dm-accent-color": "#ff6600" }
}
```

Viewer Config has the same keys as Base rendition. It does not contain
`viewerPreset`, its name, settings, or modifiers. Preset-only options that have
no CCA control, including theme CSS, theme scope, playback rates, bitrates,
playback format, and letterboxing, are not retained or applied to new saves.
Appearance uses the viewer defaults and any explicit CCA `styles` overrides.
Preset booleans are converted from `0`/`1` or `true`/`false`; `mode` values are
normalized to lowercase. Unsupported or malformed preset options still fail
explicitly during selection.

The block passes the saved editable settings directly to the embed API; it
never fetches a new version of the named preset. Behavior controls and Viewer
Config therefore represent a single set of current values, not separate
top-level values and original modifiers. Selecting a different preset replaces
the draft; reopening a block restores saved edits without reapplying preset
defaults. Base rendition uses the same editable settings and defaults.

Older blocks containing a `viewerPreset` snapshot continue to render with their
saved preset-only options until explicitly saved again in CCA. Reopening them
uses their current top-level edits; **Update video** removes the entire snapshot
and saves only editable settings. Their named Video link is preserved.

For these legacy blocks, preset `style` must be a CSS asset under
`/adobe/assets/urn:aaid:aem:.../original/as/...css` on the same delivery origin
as the video, without credentials, query parameters, or a fragment.
The block owns the stylesheet link and waits for it before initializing the
viewer. A failed stylesheet shows a load error instead of rendering unthemed.
The theme scope is passed to the viewer and CCA's `styles` override it per
instance. Saving the block again discards that preset CSS reference. No localhost
dependency is saved for published playback.

### Playback and appearance

**Smart crop** in **Behavior → Playback and layout** is on by default and saves
`"mode":"smartcrop"` in Viewer Config. Turning it off saves `"mode":""`, which
disables smart crop and remains off when the block is reopened. Missing `mode`
uses the default-on behavior. The saved mode is passed directly to the video
viewer, independently of other blocks and without changing the saved `/play` URL.

In Smart Crop mode, the frame follows the block's available width: square below
600px, 4:3 from 600px, and 16:9 from 900px. Its height follows that aspect ratio,
and the viewer chooses the available video crop for the frame. Changes to a
parent's layout also refresh the crop without requiring a browser-window resize.
The frame controls the inner player's dimensions in this mode, including when
`fluid` is enabled. No additional click-through is needed.
Smart Crop mode omits the `posterimage` parameter; disabling it restores the
asset thumbnail poster.

Playback settings are booleans. `responsive` adapts controls, `fill` fills the player container, and `fluid`
lets the viewer adapt its height. With Smart Crop off, the inline player container remains 16:9.
Browsers may block autoplay, especially when unmuted.

**Viewer appearance** saves optional CSS-variable overrides in `styles`:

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

Colors accept hex, named colors, `rgb()`/`rgba()`, or `hsl()`/`hsla()`.
Sizes accept positive `px`, `em`, `rem`, or `%` values; the corner radius also
accepts zero. Ratios use positive numbers, for example `16/9`.
Blank fields omit the override and retain the viewer's own defaults.
Overrides use a block-owned stylesheet targeting `.video-js` beneath a unique
class on that video's container, not other blocks. Appearance applies as soon as
the viewer creates its elements, without waiting for initialization or modifying
the viewer's inline styles. The stylesheet stays outside the container because
the viewer clears the container during setup, and is removed with the block.
Arbitrary CSS, URLs, and custom property names are not accepted.
The retired top-level `isLetterBoxed` setting is ignored when reading older blocks
and removed on the next CCA save. A legacy preset's `isletterboxed` modifier
continues to apply only until its snapshot is removed on save.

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
host. Players initialize when attached to the document, including blocks decorated
off-DOM by EW Layout before replacement. Removing a block disposes its initialized player.
The hosted viewer currently fails during initialization with `controls: false`.
The block initializes controls first, then applies the saved disabled state through
the initialized player's `controls(false)` API. The saved JSON is unchanged.

The `/play` asset path supplies `/manifest.mpd`, `/manifest.m3u8`, and
`/as/thumbnail.jpeg?preferwebp=true` (poster only when Smart Crop is off).
The saved JSON supplies viewer parameters.
No asset IDs, delivery hosts, or presets are hardcoded. The block does not fetch
or execute the HTML returned by `/play`. The saved link remains `/play`
(with `?viewerPreset=<name>` when a preset is selected);
configuration stays in its own JSON row. Captions are
passed as an array, not URL-encoded JSON: the supplied viewer implementation
only accepts caption arrays through its JavaScript configuration, despite the
URL-parameter documentation. `captionsLang` maps to the implementation's
`language` parameter.

No CA selector SDK or CCA authoring UI loads on published pages. The Adobe viewer loader,
its bundles, the asset, and caption URLs must be accessible to visitors.
Loading/initialization failures show a message; normal playback failures are
handled by the Adobe viewer. Wait for EW autosave, then preview and publish.
