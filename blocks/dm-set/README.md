# DM Set

Displays a published Dynamic Media Classic set in an isolated Scene7 HTML5
viewer. CCA inserts this block when an image, mixed-media, or spin set is selected.

| DM Set | |
| --- | --- |
| Set | https://smartimaging.scene7.com/is/image/AEMDevLabs1/3dmodel |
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
selector metadata or the embedded repository metadata, then builds the set URL
from `repo:scene7Domain` and `repo:scene7File`. Thumbnail renditions are ignored.
MIME matching is case-insensitive and accepts whitespace and quoted `type` values.
The picker requires `scene7PublishStatus: PublishComplete`. Insertion checks
`repo:scene7FileStatus` for the same value; missing or incomplete publication
blocks insertion. Sets do not require DAM approval or a delivery activation target.

The responsive iframe uses a 4:3 frame with `serverurl` pointing to the same
Scene7 host's `/is/image/`; mixed-media sets also receive `videoserverurl` under
`/is/content/`. The link title supplies its accessible title. Only Scene7 HTTPS
hosts are accepted; HTTP metadata is upgraded to HTTPS. Custom CNAME hosts,
arbitrary viewer parameters, and a set configurator are not supported.

Selecting an existing DM Set and choosing a different set updates its URL and
type together through EW's guarded replacement. Block variants and other rows
are preserved. Images and videos cannot replace a selected DM Set, and sets
cannot replace selected DM Image or DM Video blocks. Outside those blocks, CCA
sends a new DM Set to the cursor; wait for EW autosave before publishing.
