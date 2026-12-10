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
delivery service directly to the URL. The block uses existing Smart Crops only;
it does not create crops or change AEM assets.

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
optimizer to DM images. The wrapper does not create crops or change AEM assets,
and no authoring controls or selector SDK are loaded by published pages.
