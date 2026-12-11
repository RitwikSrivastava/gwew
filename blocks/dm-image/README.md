# DM Image

Displays one image directly from an HTTPS Dynamic Media delivery URL. No assets
plugin is required. The block uses the original delivery service rather than
the EDS media-bus image optimiser. It changes crop/width commands for responsive
delivery while preserving other authored modifiers.

## Author in DA / EW

Create a one-column table:

| DM Image |
| --- |
| A link to your image delivery URL |

The heading row must contain **DM Image**, which normalises to `dm-image`.
In the content row, insert a delivery URL as a **link** or use the
[Content Advisor wrapper](../../tools/content-advisor/README.md).
Do not use an AEM author UI URL. Give a manual link descriptive text; the block uses it as the
image's alt text. An explicit link title takes precedence. A raw URL is not
used as alt text.

Example delivery URL:

```text
https://delivery-p66302-e574366.adobeaemcloud.com/adobe/assets/urn:aaid:aem:524a7b76-3c01-4152-831e-428c7a37407e/as/AdobeStock_140634652.avif
```

For example, link the text "Adobe Stock sample image" to that URL. Replace the
description with accurate alt text for your chosen asset.

Use any valid, browser-accessible HTTPS image delivery URL, including Dynamic
Media OpenAPI or classic Scene7. The asset must be published and accessible to
your site's visitors. Add resizing, format, or crop parameters supported by your
delivery service directly to the URL. The block can use existing Smart Crops
or block-local crop overrides; it never changes the AEM asset.

Only the first image is used. Keep the table to one image cell; this block
does not render captions, CTAs, or multiple slides. Missing links and invalid or
non-HTTPS URLs produce explicit decoration errors. Image delivery failures show
an error message and log the failure.

### Available Smart Crops

With the cursor inside DM Image, the Content Advisor wrapper saves the image
and its discovered crops in one guarded block update. The authored structure is:

| DM Image | |
| --- | --- |
| Image | A link to your image delivery URL |
| Smart Crops | `[{"name":"Small","width":400,"height":400,"aspectRatio":{"width":1,"height":1}}]` |

The original one-column image row also works alongside the two-column metadata
row. The list belongs to this image, not the page. Reselect through the wrapper
to refresh it after changing assets or their available crops. `[]` means the
discovery endpoint returned no crops; failures do not replace the authored block.
Old blocks without the row continue to work.

The block validates the list, hides the metadata row, and makes the JSON available
on `img.dataset.smartCrops`. Each entry includes a unique crop name and positive
pixel dimensions; `aspectRatio` is preserved when supplied, or derived from the
dimensions for manually authored entries. Malformed metadata raises a decoration
error rather than silently discarding it.

### Edit Smart Crops in CCA

With CCA open, click the image to select its DM Image block in EW Layout.
Inline image selection is disabled for this block in Layout only.
The image crop editor loads
the public OpenAPI asset `/metadata` endpoint, reads the original dimensions
from `assetMetadata`, and converts the named `repositoryMetadata.smartcrops`
rectangles from normalized coordinates to original-image pixels.

Choose **Crop** and move its rectangle by dragging it, or resize using
its bottom-right corner. Open **Exact crop coordinates** to edit **Left (px)**, **Top (px)**,
**Crop width (px)**, and **Crop height (px)** with the Spectrum controls.
Click **Save image settings** to update that block's **Smart Crops** JSON with
EW's guarded replacement, then wait for autosave. Saving refreshes the live
document first, preserving crop drafts across selection-only changes.
Changes to the selected block or edit access prevent saving; document changes
after the refresh still fail EW's exact-content guard.
**Choose another asset** returns to the asset picker.
**Back to image settings** reloads saved settings, discarding unsaved edits.

Use **+** at the right of **Crop** to add a block-local crop. Enter a
unique name and choose its shape or custom whole-pixel target dimensions, then click
**Add crop**. The target ratio determines responsive crop selection. The new
crop fits the chosen shape around the selected rectangle, or the full original
image if no delivered crops exist. Adjust it with the existing rectangle/coordinate tools
and click **Save image settings**. **Cancel** discards only the pending addition.
Finish or cancel the addition before saving or switching crops. New crops
never modify asset metadata.

The selector identifies delivered **Smart Crop** and block-local **Custom**
entries. Only custom entries expose **Edit shape**, which reopens the shape form
without changing the crop name. **Apply shape** updates just that custom entry;
**Cancel** retains its previous shape and framing.

An edited entry keeps its existing name, target dimensions, and aspect ratio,
and adds an optional rectangle:

```json
{
  "name": "Small",
  "width": 400,
  "height": 400,
  "aspectRatio": { "width": 1, "height": 1 },
  "crop": {
    "x": 100,
    "y": 50,
    "width": 300,
    "height": 300,
    "sourceWidth": 741,
    "sourceHeight": 414
  }
}
```

Reframing always preserves the selected rectangle's proportions. Existing saved
rectangles are retained rather than reshaped on load. Responsive crop selection
still uses each entry's target aspect ratio, not the edited rectangle's ratio.
Coordinates must be finite integers. Rectangles must have positive dimensions
and remain within the original image bounds. The saved source dimensions allow
validation without fetching metadata on published pages.

For an edited entry, OpenAPI delivery uses `crop=x,y,width,height` instead of
`smartcrop=name`; reverting removes that entry's override and restores named
Smart Crop delivery. Other entries and unrelated URL modifiers are preserved.
Overrides belong only to this block; the asset's delivered Smart Crops are not
modified. Existing entries without `crop` retain their previous behavior.
**Restore original Smart Crop** removes the override and restores the delivered
target dimensions and proportions when saved.
Metadata failures are shown explicitly and do not erase saved overrides.
If the preview cannot load but metadata succeeds, coordinate editing remains
available. Existing rectangles whose source dimensions no longer match the
asset are rejected, not automatically remapped.
The visual editor requires an OpenAPI asset with valid dimensions and crop
metadata; Scene7 delivery remains supported but has no metadata crop editor.

### Transform and adjust in CCA

The image editor has **Transform** and **Adjust** tabs. Switching tabs retains
both drafts, and **Save image settings** saves them together with the same guarded
replacement used for crops.

The single **Crop** selector stays above a single image area. **Edit crop**
shows the original image with its editable rectangle; **Preview result** replaces
it with the delivered image. Preview screen sizes only simulate responsive
selection and identify which crop is displayed; they never change the crop being
edited. Shape choices appear only when adding or editing a custom crop. The separate
**Display settings - all crops** group affects every responsive rendition.

**Transform** includes natural proportions, fill-frame and show-entire-image fit
modes, clockwise rotation in 90-degree steps, and horizontal/vertical flipping.
Width/height edits and corner resizing change both dimensions together, rounded
to whole pixels and bounded by the source. New or reshaped custom crops store
`lockAspectRatio: true`; older saved crop metadata remains compatible.
There is no second shape selector or lock switch outside the custom crop form.
Zoom changes the selected crop's
rectangle around its center; it does not use a server-side scale command.
Zoom is relative to the current crop and returns to 1 after manual coordinate
edits or reopening; the resulting crop rectangle remains saved. Click
the original image outside the rectangle to center the crop on that subject.

**Adjust** provides brightness, contrast, saturation, blur and opacity sliders,
black-and-white, and an optional tint color. Individual resets restore each
adjustment. **Reset image settings** restores global fit, orientation and
adjustments but retains crop rectangles. Neutral modifiers are omitted, not sent
as zero-valued transformations.

Global settings are stored in an optional **Image Config** JSON row, for example:

```json
{"brightness":25,"saturation":-100,"rotate":90,"fit":"contain","opacity":60}
```

Only allowlisted OpenAPI settings are accepted. `opacity` maps to
`transparency=100-opacity`; tint maps to the verified colorize treatment.
The row is removed from visible output. Every responsive source receives the
same adjustments, while crop selection remains breakpoint-specific. Frame fit
uses the block's 1:1, 4:3 and 16:9 target ratios. Rotation is applied after cropping,
and custom output widths account for the rotated rectangle's pixel width.
Existing blocks without Image Config keep their authored modifiers unchanged;
an explicit config replaces managed URL modifiers while preserving unrelated
delivery commands. Supported existing URL adjustments initialize the editor.

The **Delivery preview** requests actual transformed images, with selected-crop
and mobile/tablet/desktop views. The coordinate editor always shows the original
image so that transforms do not change its coordinate space. Preview failures do
not save or silently substitute another image. The page changes only after Save.

Preset-driven images disable manual editing rather than silently overriding the
preset. Choose a rendition without a preset to customize it. Selecting a different
asset, or a preset rendition, clears old Image Config. DM background-color and
preset discovery are not exposed because live checks did not verify them reliably.
There are no text overlays in this standalone image block.

### Responsive selection

The block builds a native `<picture>` with these block-specific ratio targets:

| Viewport width | Target aspect ratio |
| --- | --- |
| Below 600px | 1:1 |
| 600px to below 900px | 4:3 |
| 900px and above | 16:9 |

These are practical art-direction defaults, not universal device standards.
Ratios belong to the block; names such as `Small` or `Desktop` have no special
meaning. Each breakpoint uses the closest available aspect ratio, comparing
relative ratio distance. Equal-ratio candidates prefer the higher-resolution
crop. One crop may serve several breakpoints. The image retains the delivered
crop's natural aspect ratio rather than being cropped again with CSS.

For the sample asset, 1:1 selects Small (400x400), 4:3 selects Medium (700x525),
and 16:9 selects Large (1260x720, 7:4 being the closest available ratio).
Crop requests cap output width at the saved crop width to avoid upscaling.
Custom rectangle requests also cap it at the rectangle's own pixel width.
OpenAPI uses `smartcrop` and `width`; Scene7 uses the crop-name path suffix and
`wid`. Crop names are URL-encoded. Other query modifiers retain their order,
encoding and duplicates.

When metadata is absent or `[]`, use the existing EDS width defaults instead:
750px below 600px and 2000px from 600px upward. An explicitly authored Smart
Crop remains selected in this width-only mode. An explicit CA preset always
takes priority over automatic crop matching and receives responsive widths only.
Unknown non-DM image services keep their original URL because their resize API
is not known. Delivery errors remain visible; a failed crop request is not
silently treated as absent metadata.

Responsive selection changes rendered URLs only, not the saved authoring link.
Native media sources react to viewport changes without JS resize listeners or
runtime crop-discovery requests.

## Show in the Blocks panel

Create a DA example document at `/library/blocks/dm-image` containing the table
above. Add the document to your existing library catalogue sheet with columns
`name` and `path`:

| name | path |
| --- | --- |
| DM Image | `https://content.da.live/ritwiksrivastava/gwew/library/blocks/dm-image` |

This requires an existing library configuration for your project. Adding code
to GitHub alone does not create the example document or populate the EW panel.
Deploy the code, then preview your authored page.

## Select renditions in EW

The [Content Advisor wrapper](../../tools/content-advisor/README.md) inserts the
selected delivery URL, including its existing Smart Crop, preset, and modifiers.
With `aem.assets.image.type = link`, EW displays and saves a plain delivery link;
otherwise the wrapper inserts an editable image link. Shared site decoration
converts it to a picture before blocks render; Cards does not apply the media-bus
optimizer to DM images. The wrapper saves crop overrides only in the block,
not in the AEM asset,
and no authoring controls or selector SDK are loaded by published pages.
