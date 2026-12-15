# Content Advisor for EW

This EW library plugin wraps Adobe's hosted Content Advisor / Asset Selector.
Unlike EW's current asset insertion resolver, it consumes the confirmed
`selectedMedia` rendition instead of discarding it when constructing the URL.
The hosted selector iframe is pinned to preview build
`PR-2345-6e685181ab1a5dc5e6152be977a0ae5ff7c1add1` through the SDK's `version`
option in `entry.js`. The SDK adds `CQ-assets-selectors_version` to the iframe URL;
the production loader script URL remains unchanged.
It replaces the earlier Image crops prototype; it does not create asset-level crops,
register presets, or write to AEM Author.

## Configure

Keep the site's existing `aem.repositoryId` setting (a repository hostname,
without `https://`). For an author repository, set `aem.asset.dm.delivery` to
`on`. Images/videos must be approved and activated for delivery; sets must finish
publishing to Scene7 instead. Existing
`aem.assets.prod.origin` and `aem.assets.prod.basepath` overrides are respected.
The plugin reads DA organization/site configuration using the EW SDK's
authenticated `daFetch`; site values override organization values.
Organization defaults are optional: an org-config 403 is skipped when using
accessible site settings. Site-config 403s and authentication/service errors
still stop startup. Put all required asset settings in the site configuration
when organization defaults cannot be read.
Put these key/value settings in the **data** sheet. Its position does not matter;
the **library** sheet contains panel definitions, not asset settings.
Legacy configurations without a data sheet use their first sheet.
This configuration reader targets DA-backed sites using `admin.da.live/config`.

Set `aem.assets.image.type` to `link` to insert a visible delivery URL in EW,
matching the built-in panel's link mode. Without that setting, the wrapper
retains its editable-image insertion. Both modes preserve the selected rendition.

In the site's EW configuration **library** sheet, add:

| title | path |
| --- | --- |
| Content Advisor | /tools/content-advisor.html |

Remove the obsolete `Image crops` row if you configured the old prototype.
Code changes alone do not update this sheet. The wrapper is an EW plugin,
not a Copilot extension and not a replacement for EW's built-in Assets panel.
Open this new panel to use the rendition-preserving insertion path.

## Author

1. Open an editable EW document and put the cursor in the destination image cell
   of DM Image, Hero, Cards, or Columns.
2. Open this Content Advisor panel and select an approved image. Use CA's Dynamic
   Media detail panel to choose an existing Smart Crop or preset and modifiers.
3. Click **Select** at the bottom of the panel. The wrapper inserts at the EW cursor,
   using the site's link setting and the asset's description metadata. There is
   no separate URL preview or Insert button. Review description/alt text in EW.
4. Check the insertion, wait for EW autosave, then preview and publish normally.

The selector fills the available panel height; no space is reserved for a
second insertion form. A compact status/error message appears when needed.
The SDK uses `noWrap: true` to embed CA without its modal dialog/focus scope.
The wrapper supplies the single Select footer because that SDK mode omits the
dialog's footer. Highlighting an asset or adjusting a rendition updates the
pending selection only; insertion occurs on Select. The Select button is
disabled until exactly one asset is selected and EW reports an editable document.
The editor and panel can be used side by side without forcing focus into CA.
The EW panel remains open after CA's Select/completion event so it can be reused.
Use EW's panel controls to dismiss it; CA's completion callback does not close EW.

The picker follows EW's live block selection: DM Image defaults to images,
DM Video to videos, and DM Set to images, videos, and the three supported set types. All supported
File Type options remain available and editable in every context; no filter
fields or options are read-only. Outside these blocks, all supported types
are selected by default. Switching contexts clears pending selections and remounts only
the picker to reset the SDK's query defaults. Repeated notifications for an
unchanged context do not reload it or discard configuration drafts.
DM Image and DM Video default to an editable approval filter, including unlocking
the field/options supplied by EW's hosted selector helper. DM Set has an optional
`scene7PublishStatus: PublishComplete` filter, unselected by default, and no approval filter.
Authors can clear or change these browsing filters. The mixed picker outside these
blocks has neither default status filter, so
published sets are not hidden by image/video approval requirements. Insertion
still validates eligibility separately for each asset type and rejects incompatible
block replacements. Making filters editable does not bypass delivery approval or
set publication requirements.
Selecting DM Image or DM Video still opens that block's configuration editor.
**Choose another asset** opens the context-filtered picker; **Back to image/video
settings** returns to the same selected block. Stale picker callbacks cannot
insert into a different context or trigger a configuration save.
Image/Smart Crop and video settings use Content Advisor-style white panels,
neutral controls, and tabbed sections. The top-right **Close** (×) button returns
to the picker without saving and clears any pending asset selection. For a selected
block, **Back to image/video settings** reloads its saved configuration.

Confirmed single-image, single-video, and single-set selections are accepted. Upload and drag/drop
insertion are not enabled. Invalid/unsupported rendition payloads are rejected
visibly rather than silently reverting to the original image. For author-tier
images/videos, the wrapper checks EW's delivery-approval metadata; the delivery tier itself
serves delivery-eligible assets.

OpenAPI uses `smartcrop=...` or `preset=...`. Classic Scene7 uses the crop suffix
or `$preset$` syntax and requires Scene7 domain/file metadata in CA's payload.
Modifier fragments retain their order, duplicates, and encoding. Site-wide
image-modifier defaults and MIME rendition overrides are deliberately not
applied here: the CA selection determines the rendition.

In link mode, the wrapper sends a normal `<a href="...">delivery URL</a>`
through EW's `sendHTML`, so Content mode displays the URL as linked text.
Otherwise it adds `data-edit-as="image"`: EW represents that as an editable image
and serializes it back to a link. Both retain the complete URL.
The plugin does not overwrite the document
or store credentials. `sendHTML` insertion is unacknowledged by EW, so a "sent"
message is not a persistence confirmation.

### Save available Smart Crops in DM Image

Selecting an existing **DM Image** in Layout now opens its crop editor directly
while CCA is open. Use the footer's asset-picker action to choose a replacement
asset and run the discovery flow below.

Put the cursor inside an existing **DM Image** block before clicking Select.
The wrapper fetches the asset's public OpenAPI `/smartCrops` endpoint without
credentials and replaces that block's image and **Smart Crops** row together.
It saves all crop names, pixel widths/heights and aspect ratios as ordinary JSON
text in the row, not custom anchor attributes. A successful empty result saves
`[]`, clearing metadata from a previously selected asset. The selected delivery
URL still retains its chosen crop, preset and modifiers.

The original one-cell image row and a two-cell `Image | URL` row are supported.
An existing Smart Crops row is updated rather than duplicated. Block variants
and other rows are retained. The wrapper uses EW's guarded `sendHTML` replacement:
changes to the document, selected block or edit access during discovery prevent
the update. Discovery errors and unsupported host replacement are shown explicitly;
there is no link-only fallback. Successful replacement is acknowledged by EW,
but authors must still wait for autosave.

This metadata flow requires an OpenAPI asset URL and a host supporting guarded
replacement. Scene7-only URLs cannot supply this discovery endpoint. Outside
DM Image, the existing cursor insertion remains unchanged: Hero, Cards and
Columns do not yet save crop metadata. There is no shared block-level crop list
for multiple images.

On the published site DM Image reads and validates the row, removes it from the
visible output, and exposes the list as JSON on `img.dataset.smartCrops`.
It selects the nearest crop ratios for the block's 1:1 mobile, 4:3 tablet and
16:9 desktop targets at 600px and 900px breakpoints. With no saved crops, it
uses width-only delivery (750px below 600px; 2000px above). CA presets remain
authoritative and receive width-only delivery even when crop metadata exists.
Other modifiers remain intact. No delivery discovery runs on published pages.
Crop names do not imply viewport names, and crop dimensions are not breakpoints.
See [DM Image](../../blocks/dm-image/README.md#responsive-selection) for details.

### Edit image crops

With CCA open, click a DM Image in Layout to select the block and open its editor.
The Layout crop editor reads the asset's public OpenAPI `/metadata` endpoint.
It combines the original image dimensions with the named crops' normalized
positions and sizes. Choose **Crop** and drag/resize its preview rectangle
or enter original-image pixels directly. Editing is freeform; the saved target
aspect ratio still drives responsive selection.

Click **+** at the far right of the crop selector to add a custom crop. Provide
a unique name and positive whole-pixel target dimensions, then click **Add crop**.
It starts with the selected rectangle, or the full image when no delivered crops
exist. Adjust its rectangle and save the block normally.
The addition form must be completed or cancelled before saving or changing crops.
New crops are stored only in this block's JSON, not in asset metadata.

Saving adds a validated `crop` rectangle to the corresponding **Smart Crops**
entry, including `x`, `y`, `width`, `height`, `sourceWidth`, and `sourceHeight`.
Use **Save image settings**, then wait for autosave. **Revert to delivered crop**
removes the selected override and restores its delivered target dimensions,
proportions when saved.
The image URL and other crop entries remain associated with the same block.
Reverting an edited crop restores its delivered named Smart Crop.
These are block-local overrides, not writes to asset metadata.
Before saving, the wrapper refreshes EW's document snapshot without discarding
the crop draft for an unchanged block. Changes to the target or edit access
cancel the save; EW still checks the exact document HTML before replacing it.

DM Image's responsive ratio matching honors those overrides with
`crop=x,y,width,height` URLs; unedited crops keep named delivery.
Existing presets remain authoritative. Metadata load failures and invalid
rectangles block saving rather than discarding existing crop configuration.
Switching blocks during a metadata request cannot apply the previous image's
response to the newly selected block. No editor or metadata requests run on
published pages.

`scripts/dm-images.js` converts editable image links and bare DM image URLs to
pictures before block decoration. It preserves `data-image-*` instrumentation,
removes backend-generated responsive sources that could override the selected rendition,
and leaves ordinary descriptive CTA links alone. Cards skips its EDS image
optimizer for DM URLs; ordinary images retain their existing optimization.
DM Image adds its own responsive sources after normalization; those are marked
so repeat normalization preserves them. Other blocks keep their existing behavior.

### Transform and adjust an image

Selecting DM Image opens **Image** first, with **Crops** as the second tab.
One shared output preview sits above both tabs and shows the combined edits,
identified by the selected crop's actual name. The preview stays fixed while
the controls below scroll. It hides when the editor is shorter than 440px and
returns when space is available. Crops is the original
freeform editor: choose a crop, drag/resize its rectangle or edit visible pixel
fields, add a crop with **+**, and revert delivered crops. There are no shape,
lock, zoom or extra reframing controls. Image keeps flip/rotation, brightness,
contrast, saturation, a **Black and white** toggle, blur, opacity and optional tint.
Turning Black and white off restores the previous draft saturation (zero after
reopening a saved monochrome image). Saturation changes keep the toggle in sync.
Changes remain drafts across tabs. Crops shows the original image as a positioning
canvas; the shared preview remains independent of the tabs and always shows the
delivered result. There are no container fitting or screen-size controls.
The image keeps the delivered crop's proportions with automatic height.

Previously saved fitting is preserved with a notice in Image. **Use crop proportions**
removes only that fitting; **Reset image settings** removes it along with other image
adjustments. Retired `containerFit` values remain readable but are ignored and
removed on the next save, preserving other image adjustments and crop rectangles.

**Save image settings** atomically saves Smart Crops and an allowlisted
**Image Config** JSON row. Configuration applies to all responsive sources.
Neutral modifiers are omitted. Resetting image settings retains crop rectangles;
individual adjustment resets are also available. Preset-driven images disable
manual controls to avoid conflicting transformations. Different assets and preset
renditions do not inherit old Image Config. Existing unconfigured images retain
their original delivery behavior.

The coordinate stage remains untransformed and uses original-image pixels.
Previously saved crop locks remain readable but are cleared when the crop is
edited with the restored freeform controls.
DM background color, brand preset discovery and component text overlays are not
part of this editor. See the [DM Image guide](../../blocks/dm-image/README.md#transform-and-adjust-in-cca)
for configuration and delivery details.

### Configure a video viewer

Choose a video to reveal the **Video viewer** configurator below the selector.
Set playback, layout, appearance, control-bar transition, and captions/subtitles, then click
the same **Select** button. Highlighting a video does not insert it.
The controls live in CCA (this repository's Custom Content Advisor wrapper),
alongside Adobe's hosted CA; they do not require changes to Adobe's hosted picker.
Settings use two Spectrum tabs: **Appearance** contains colors and sizing;
**Behavior** contains playback/layout, control-bar transitions, and caption tracks.
Switching tabs preserves unsaved settings. Saving includes both tabs, and
validation opens the tab containing an invalid setting.

**Smart crop** under **Behavior → Playback and layout** is on by default.
Saving writes `"mode":"smartcrop"` into the block's Viewer Config; turning the
switch off writes `"mode":""`. Reopening restores the saved switch state,
including an explicit off state.

The wrapper saves a **DM Video** block with the asset's
`https://delivery-p...-e....adobeaemcloud.com/adobe/assets/urn:aaid:aem:<asset-id>/play`
link and a **Viewer Config** row containing JSON text. A selected DM Video is
updated with guarded replacement; otherwise a new block is sent to the cursor.
Do not select a DM Image as a video destination. Both asset types require
delivery approval on author-tier repositories.

For a video, open **Dynamic Media** and choose **Base rendition** or one of the
viewer presets listed below it. Base inserts the normal `/play` URL without a
viewer preset; switching from a preset back to Base clears its initialized values
and resets playback settings to the defaults. An explicit base selection must
be unmodified; unsupported modifiers or conflicting preset settings fail visibly.
Choosing a viewer preset fetches its current settings and theme stylesheet
from the video's delivery origin. It fills playback, transition, and supported
appearance controls without inserting anything. CSS is parsed in an unattached
stylesheet: only allowlisted variables from the matching theme-scoped `.video-js`
rule are read; arbitrary CSS is not applied to CCA.
You can change those settings before clicking
**Select**. Choosing another preset on the same video replaces the draft with
that preset's settings; repeated callbacks for the same selection preserve edits.
**Select** and **Update video** stay disabled until loading finishes. Failures
show an error with a retry action; late results cannot overwrite another draft.

The configurator's **Viewer preset** dropdown shows the current choice above the
settings. It loads the preset list from the list API, including additional pages.
Choose another preset to replace the draft with that preset's settings, or choose
**No preset (block defaults)** to start from block defaults. These changes are not
saved until **Select** or **Update video**. If listing fails, the current preset
and its editable settings remain available; **Retry preset list** retries discovery.

Viewer Config always uses `{"preset":null,"overrides":{}}`. Base uses `null`
and block defaults; a preset uses its name, for example
`{"preset":"Video-theme","overrides":{"autoplay":true}}`.
Only explicit edits are saved under `overrides`; appearance edits use its
`styles` object. An untouched preset saves an empty overrides object, not a
settings or CSS snapshot. The Video link ends in `/play?viewerPreset=<name>`
when selected, and `/play` for Base. Bare `{}` and the earlier flat settings
format are not supported.

Published playback passes the live preset name as the viewer's `config` and
only authored parameter/style overrides. Preset-only options such as playback
rates, bitrates, playback format, letterboxing, and theme CSS remain managed by
the native viewer. Reopening fetches the latest baseline before overlaying saved
edits. Backend preset updates therefore reach every unmodified setting.
Reverting a draft to its baseline removes that override. Clear a color field
or reset a slider to inherit its current preset value. **Reset to preset** releases
all overrides; Base offers **Reset to block defaults**.

The selector preview and configurator discover presets through
`https://no1010042v2xrgt.corp.adobe.com:8443/adobe/assets/viewerPresets`,
using the shared HTTPS backend. Authors need corporate-network access and must
trust its certificate's development CA unless a corporate certificate is used.
Browsers may also require Local Network Access permission for the selector
origin; a denied permission blocks the request even when TLS and CORS are valid.
The backend permits the selector iframe origin `https://experience.adobe.com`
and the configurator origin `https://main--gwew--ritwiksrivastava.aem.page`,
with the `x-adobe-routing` and `x-sky-dm-storage-container` request headers.
Preview routing is configured only for `cm-p66302-e574366`; IMS credentials
are not forwarded. No preview URL or routing header is saved in the block,
and published playback does not require the shared preset backend.
Other delivery origins use their own `/adobe/assets/viewerPresets` collection.

With CCA open, select a DM Video block in EW Layout to open its saved
configuration directly. The configurator replaces the asset browser; click
**Update video** to save changes to that selected block without choosing the
asset again. Repeated document notifications for the unchanged block preserve
in-progress edits. Selecting a different block loads that block's settings.
Read-only documents cannot be updated.

Click **Choose another asset** to return to the asset browser and replace the
selected video's asset; **Back to video settings** reloads its saved settings.
Changing modes discards unsaved configuration edits. A different asset resets
the controls to block defaults unless a preset is selected.
Captions have an HTTPS WebVTT URL, label, language, kind, and optional default.
Autoplay remains subject to browser policies. Overlays, chapters, arbitrary
viewer parameters, custom delivery domains, and Scene7 videos are not included.
**Viewer appearance** controls the viewer's supported CSS variables, including
colors, control-bar/play-button sizes, play-button shape, and accessible slider
color. Leave a field blank to inherit its baseline. Overrides are saved under
`overrides.styles` in the same JSON and scoped to the individual video.
Click a color swatch to open its Spectrum picker: saturation/brightness area,
hue slider, and opacity slider. Exact CSS values remain editable in the text field.
Control-bar size, play-button size, and play-button corner radius use horizontal
Spectrum sliders without duplicate text fields. Saved `em`, `rem`, `px`, or `%` units and exact values
are preserved until a slider is adjusted.
Play-button shape uses a Tall-to-Wide slider with a live ratio readout instead
of a raw aspect-ratio field or button preview.
It ranges from 1:4 to 4:1 in 0.25 ratio increments.
Existing ratios are preserved until adjusted.
Each slider's **Reset** button removes its override and restores its inherited value.
See [DM Video](../../blocks/dm-video/README.md) for the JSON contract and runtime.

### Insert a media set

Select an image set, mixed-media set, or spin set, then click **Select**.
The **File Type** filter includes all three multipart MIME types. The wrapper
reads the primary `dc:format`, including the embedded repository metadata shape,
and saves a **DM Set** block with a hosted Scene7 viewer link and **Set Type** row.
It uses `repo:scene7Domain` and `repo:scene7File`, never a thumbnail rendition
or the set's path-suffixed OpenAPI ID. Image/video delivery-origin overrides
do not replace these Scene7 coordinates.

The published block chooses ZoomViewer, MixedMediaViewer, or SpinViewer and
keeps the hosted viewer URL in the **Set** row, then initializes the hosted JavaScript
viewer in a responsive inline container, like DM Video, rather than an iframe.
No additional click-through link is rendered. Existing image-serving set links
remain supported and are converted to viewer URLs on the next CCA save.
There is no additional
set settings UI. Sets require `repo:scene7FileStatus: PublishComplete`, not
`dam:assetStatus: approved` or a delivery activation target. Missing or incomplete
Scene7 publication produces an error instead of inserting a broken set.
Selecting an existing DM Set replaces its link and type together with guarded
replacement. Choose a destination outside DM Image and DM Video for a new set.
See [DM Set](../../blocks/dm-set/README.md) for its contract and supported hosts.

## Local checks and limits

The configurator and footer use locally served Spectrum Web Components.
Only the required components are pinned in `devDependencies`; published video
blocks do not import them. `tools/content-advisor/vendor/` contains the checked-in
browser bundle and dependency license notices, so deployment has no build step
and does not rely on a component CDN or changes to EW.

After updating Spectrum packages, run `npm ci` and `npm run vendor:spectrum`,
then commit the regenerated bundle and notices with `package-lock.json`.
Do not edit generated vendor files manually.

Run `npx -y @adobe/aem-cli up` from the repository. Open EW with `?ref=local`
before the hash and allow local-network access for da.live when prompted.
EW Layout uses hosted branch code even with `?ref=local`. Push the same changes
to a feature branch and use `?ref=<branch-name>` to test them in Layout.
`/test/content-advisor.html` runs deterministic mock-selection and block tests.

The selector requires the current user's IMS access and Content Advisor
entitlement. Tokens stay in memory and go only to the official EW/Adobe services.
The plugin imports EW's hosted SDK and pure asset helpers; it intentionally
avoids host-only config/auth loaders. Those hosted APIs and the CA payload are
external dependencies and must be checked when EW/CA versions change.
It accepts the documented `dc:format`, `repo:id`, and `repo:name` fields and
does not require EW's additional, optional `aem:formatName` field.

Authenticated CA selection, EW autosave, DA serialization, and published delivery
still need an end-to-end check in the configured EW site. Existing content that
already lost its rendition settings must be reselected using this panel.
