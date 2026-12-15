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
parameter is `viewerPreset=<name>`; it must match the saved preset snapshot.
Image custom-origin/base-path overrides do not enable custom video hosts.

### Viewer presets

Select a preset in the video's Dynamic Media tab in CCA. It fills in playback
and transition settings, which remain editable. **Select** saves both
`/play?viewerPreset=<name>` and Viewer Config atomically. For example:

```json
{
  "autoplay": false,
  "controls": true,
  "mode": "smartcrop",
  "transition": "fade,1,2",
  "styles": { "--dm-accent-color": "#ff6600" },
  "viewerPreset": {
    "name": "Video-theme",
    "settings": {
      "description": "Video theme",
      "modifiers": [
        { "key": "autoplay", "value": "1" },
        { "key": "controls", "value": "1" },
        { "key": "transition", "value": "fade,1,2" },
        { "key": "playbackrates", "value": "0.5,1,1.5" },
        { "key": "themescopeid", "value": "dm-preset-example" },
        { "key": "style", "value": "/adobe/assets/urn:aaid:aem:theme-id/original/as/Video-theme.css" }
      ]
    }
  }
}
```

The original API settings are retained under `viewerPreset.settings`, including
their string values and optional description/style. Top-level settings such as
`autoplay` are the editable, typed values used by this block: in the example,
the author's `autoplay: false` overrides the preset's original `"1"`.
Preset booleans accept `0`/`1` and `true`/`false`; playback rates are positive
numbers. Supported additional modifiers are `initialbitrate`,
`progressivebitrate`, `playback`/`playbacktype`, `isletterboxed`, and
`themescopeid`. The editable playback/layout booleans and transition are also
supported, as is `mode` (`smartcrop` or an empty string). Preset mode values are
normalized to lowercase. Unknown modifiers produce an explicit error rather than being
silently discarded or forwarded as arbitrary viewer parameters.

The block passes saved settings directly to the embed API; it never fetches a
new version of the named preset. Selecting a different preset replaces the draft;
reopening a block restores the saved settings and overrides. The named link on
its own refers to the published preset, while this block's rendering uses its
saved JSON. Blocks without a preset use the same editable playback and smart-crop
settings without a preset snapshot.

Preset `style` (either a modifier or `settings.style`) must be a CSS asset under
`/adobe/assets/urn:aaid:aem:.../original/as/...css` on the same delivery origin
as the video, without credentials, query parameters, or a fragment.
The block owns the stylesheet link and waits for it before initializing the
viewer. A failed stylesheet shows a load error instead of rendering unthemed.
The theme scope is passed to the viewer; CCA's `styles` remain optional,
instance-scoped overrides. The CSS stays a reference, not a copy or decoded
appearance-control values. The referenced CSS and video must remain accessible.
No localhost dependency is saved for published playback.

### Playback and appearance

**Smart crop** in **Behavior → Playback and layout** is on by default and saves
`"mode":"smartcrop"` in Viewer Config. Turning it off saves `"mode":""`, which
disables smart crop and remains off when the block is reopened. Missing `mode`
uses the default-on behavior. The saved mode is passed directly to the video
viewer, independently of other blocks and without changing the saved `/play` URL.

Playback settings are booleans. `responsive` adapts controls, `fill` fills the player container, and `fluid`
lets the viewer adapt its height. The inline player container is 16:9.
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
and removed on the next CCA save. A preset's `isletterboxed` modifier is retained
in its snapshot and applied without reintroducing a standalone CCA control.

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
`/as/thumbnail.jpeg?preferwebp=true`. The saved JSON supplies viewer parameters.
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
