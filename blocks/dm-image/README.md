# DM Image

Displays one image directly from an HTTPS Dynamic Media delivery URL. No assets
plugin is required. The block preserves the delivery host, path, and query
parameters rather than applying the EDS media-bus image optimiser.

## Author in DA / EW

Create a one-column table:

| DM Image |
| --- |
| A link to your image delivery URL |

The heading row must contain **DM Image**, which normalises to `dm-image`.
In the content row, insert the URL as a **link**, not an uploaded image or an
AEM author UI URL. Give the link descriptive text; the block uses it as the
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
delivery service directly to the URL; the block does not invent renditions or
configure smart crops.

Only the first image link is used. Keep the table to one image cell; this block
does not render captions, CTAs, or multiple slides. Missing links and invalid or
non-HTTPS URLs produce explicit decoration errors. Image delivery failures show
an error message and log the failure.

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
