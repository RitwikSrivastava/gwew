# Content Advisor for EW

This EW library plugin wraps Adobe's hosted Content Advisor / Asset Selector.
Unlike EW's current asset insertion resolver, it consumes the confirmed
`selectedMedia` rendition instead of discarding it when constructing the URL.
It replaces the earlier Image crops prototype; it does not create new crops,
register presets, or write to AEM Author.

## Configure

Keep the site's existing `aem.repositoryId` setting (a repository hostname,
without `https://`). For an author repository, set `aem.asset.dm.delivery` to
`on`. Assets must be approved and activated for delivery. Existing
`aem.assets.prod.origin` and `aem.assets.prod.basepath` overrides are respected.
The plugin reads DA organization/site configuration using the EW SDK's
authenticated `daFetch`; site values override organization values.
This configuration reader targets DA-backed sites using `admin.da.live/config`.

In the site's EW configuration **library** sheet, add:

| title | path |
| --- | --- |
| Content Advisor | /tools/content-advisor.html |

Remove the obsolete `Image crops` row if you configured the old prototype.
Code changes alone do not update this sheet. The wrapper is an EW plugin,
not a Copilot extension and not a replacement for EW's built-in Assets panel.
Open this new panel to use the rendition-preserving insertion path.

## Author

1. Open an editable EW document and this Content Advisor panel.
2. Select an approved image. Use CA's Dynamic Media detail panel to choose an
   existing Smart Crop or preset and supported modifiers, then confirm in CA.
3. Check the complete delivery URL displayed below CA and enter accurate alt text.
4. Put the EW cursor in an image cell of DM Image, Hero, Cards, or Columns.
   Click **Insert image at cursor**, check the insertion, and wait for EW autosave.
5. Preview and publish content through the normal EW workflow.

Only confirmed single-image selections are accepted. Upload and drag/drop
insertion are not enabled. Invalid/unsupported rendition payloads are rejected
visibly rather than silently reverting to the original image. For author-tier
assets, the wrapper checks EW's delivery-approval metadata; the delivery tier itself
serves delivery-eligible assets.

OpenAPI uses `smartcrop=...` or `preset=...`. Classic Scene7 uses the crop suffix
or `$preset$` syntax and requires Scene7 domain/file metadata in CA's payload.
Modifier fragments retain their order, duplicates, and encoding. Site-wide
image-modifier defaults and MIME rendition overrides are deliberately not
applied here: the CA selection determines the rendition.

The wrapper sends `<a data-edit-as="image" href="...">` through EW's `sendHTML`.
EW's parser represents that as an editable image and serializes it back to a
link, retaining the complete URL. The plugin does not overwrite the document
or store credentials. `sendHTML` insertion is unacknowledged by EW, so a "sent"
message is not a persistence confirmation.

`scripts/dm-images.js` converts editable image links and bare DM image URLs to
pictures before block decoration. It preserves `data-image-*` instrumentation,
removes generated responsive sources that could override the selected rendition,
and leaves ordinary descriptive CTA links alone. Cards skips its EDS image
optimizer for DM URLs; ordinary images retain their existing optimization.
No new `srcset` sizes are invented that could override a selected preset.

## Local checks and limits

Run `npx -y @adobe/aem-cli up` from the repository. Open EW with `?ref=local`
before the hash and allow local-network access for da.live when prompted.
Deploy the same code for Layout preview if EW is still using a remote code ref.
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
