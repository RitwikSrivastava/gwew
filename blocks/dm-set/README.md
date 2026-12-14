# DM Set

Displays a published Dynamic Media Classic set in an embedded Scene7 HTML5
viewer. CCA inserts this block when an image, mixed-media, or spin set is selected.

| DM Set | |
| --- | --- |
| Set | https://smartimaging.scene7.com/s7viewers/html5/SpinViewer.html?asset=AEMDevLabs1%2F3dmodel |
| Set Type | spinset |

The example names the author's set; it must finish publishing to Scene7 before
it can be delivered. The link identifies the set, not its author-tier thumbnail
or OpenAPI UUID. A one-cell link row is also supported.

| Set Type | MIME type | Viewer |
| --- | --- | --- |
| imageset | Multipart/Related; type=application/x-ImageSet | ZoomViewer |
| mixedmediaset | Multipart/Related; type=application/x-MixedMediaSet | MixedMediaViewer |
| spinset | Multipart/Related; type=application/x-SpinSet | SpinViewer |

Exactly one **Set Type** row is required. CCA reads `dc:format` from flattened
selector metadata or the embedded repository metadata, then builds the hosted viewer URL
from `repo:scene7Domain` and `repo:scene7File`. Thumbnail renditions are ignored.
MIME matching is case-insensitive and accepts whitespace and quoted `type` values.
The picker requires `scene7PublishStatus: PublishComplete`. Insertion checks
`repo:scene7FileStatus` for the same value; missing or incomplete publication
blocks insertion. Sets do not require DAM approval or a delivery activation target.

The **Set** row stores `/s7viewers/html5/<Viewer>.html` with `asset`, `serverurl`,
and `contenturl` parameters; mixed media also includes `videoserverurl`.
Decoration extracts the asset and server parameters,
loads `/s7viewers/html5/js/<Viewer>.js` from its Scene7 host and initializes
`s7viewers.<Viewer>` in a unique, responsive 4:3 container, not an iframe.
`serverurl` points to `/is/image/` and
`contenturl` to `/is/content/`. Mixed-media sets also receive `videoserverurl`
under `/is/content/`. The link title supplies its accessible label. Only Scene7 HTTPS
hosts are accepted; HTTP metadata is upgraded to HTTPS. Custom CNAME hosts,
arbitrary viewer parameters, and a set configurator are not supported.
Viewer scripts run in the page, as DM Video does. Each script is shared between
matching viewers; detached EW replacements initialize only after mounting.
Removing a viewer disposes its resources, and failed script loads can be retried.
An **Open media set** link remains below the viewer, including on load failure,
and opens the hosted viewer in a new tab. Its text uses the authored title.
This is a crawlable link, not a guarantee of search indexing.
Existing `/is/image/<company>/<set>` links still render; the next CCA save
converts them to hosted viewer URLs. Viewer types must match the Set Type row.
Duplicate/unknown parameters and server URLs outside the matching Scene7 origin
are rejected.

Selecting an existing DM Set and choosing a different set updates its URL and
type together through EW's guarded replacement. Block variants and other rows
are preserved. Images and videos cannot replace a selected DM Set, and sets
cannot replace selected DM Image or DM Video blocks. Outside those blocks, CCA
sends a new DM Set to the cursor; wait for EW autosave before publishing.
