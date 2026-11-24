# Contentful Video

**Contentful Video** displays a published Contentful video asset in React markup or Page Designer
without a wrapper entry or model mapping. It uses the same BM connection, Content
Picker permission and private MRT Delivery key as **Contentful Image**. The
storefront locale comes from the current SFNext request site context.

Use `loadContentfulVideo({ assetId, posterAssetId, context })` from
`@/extensions/contentful/lib/load-video.server` to obtain complete component data
for an ordinary route. See the [direct video example](storefront-components.md#use-case-a-video-with-an-optional-poster); no Page Designer selection is required.

## Select and publish

1. Upload a web-playable video to Contentful and publish the asset.
2. Add **Contentful Video** to a Page Designer region and choose **Choose video**.
3. Browse or search the published video file cards. Selecting a card previews that
   video with native controls; other cards do not download their media files.
4. Apply the selection, optionally choose a **Poster image**, then save and publish
   the Page Designer page. Cancel preserves the previously saved selection.

Both video and poster selections save only `{ "assetId": "..." }`; clearing saves
`null`. Assets are resolved server-side through the configured Delivery host on
each loader call. Tokens and raw API responses never enter saved component values
or browser configuration. Missing videos render nothing; an unavailable optional
poster does not hide a playable video. Videos use published Delivery content only.

## Playback settings

| Setting            | Behavior                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Poster image       | Optional independently selected published Contentful image shown before playback.                                             |
| Custom video label | Optional accessible player name, falling back to the video's Contentful description or title.                                 |
| Autoplay           | Off by default. Requests automatic playback and forces initial muted audio; browser policy still decides whether to play.     |
| Muted              | Off by default; starts playback muted when enabled. Autoplay always starts muted.                                             |
| Loop               | Off by default; repeats the video after it ends.                                                                              |
| Preload            | Optional; defaults to `auto`. `none` and `metadata` are also available. This is a browser hint, and autoplay may override it. |
| Captions URL       | Optional WebVTT file URL. No caption file is inferred from Contentful metadata.                                               |
| Captions language  | Optional BCP 47 tag, such as `en-US`, describing the actual caption language. Defaults to the resolved storefront locale.     |

Native playback controls and inline playback remain enabled, including a pause
mechanism for autoplay or looping videos. A player label describes the video but
does not replace captions or a transcript. Provide appropriate captions and any
additional transcript/audio descriptions needed by the content.

These controls use the [HTML video and text-track features](https://html.spec.whatwg.org/multipage/media.html#the-video-element).
Muted autoplay and inline playback follow [WebKit's documented playback policies](https://webkit.org/blog/6784/new-video-policies-for-ios/);
actual autoplay is browser-controlled.

## Contentful capabilities and limits

The Delivery API supports standalone assets filtered by `mimetype_group=video`,
including localized title, description and file metadata. Standard video assets
provide their original file URL, MIME type, filename and byte size; duration,
dimensions, posters and caption relationships are not guaranteed asset fields.
See the [Asset reference](https://www.contentful.com/developers/docs/references/content-delivery-api/assets/)
and [search parameters](https://www.contentful.com/developers/docs/references/content-delivery-api/search-parameters/).

Contentful's native asset delivery serves the uploaded video without automatic
transcoding, scaling or format conversion. This component preserves that URL and
uses its MIME type on a native `<source>`; it does not apply image transformations.
Choose an uploaded file and codecs supported by the target browsers. Adaptive
streaming, automatic thumbnails and managed captions from services such as Mux
are separate integrations, not features of this standalone asset component.
[Contentful's video delivery guide](https://www.contentful.com/blog/integrate-video-with-contentful/)
describes these distinctions.

## CSP, captions and verification

Register `createContentfulCspContributor` as described in
[configuration](configuration.md#allow-contentful-images). It supplies `img-src`
for `https://images.ctfassets.net` and `media-src` for the standard `videos`, `assets`
and `downloads` Contentful delivery domains and their EU equivalents. Add any other actual media
or caption origins required by your content. Poster origins need `img-src`; for
example, EU posters need `https://images.eu.ctfassets.net`. These CSP defaults do
not restrict configured API hosts or rewrite returned file URLs.

Caption-enabled videos use anonymous CORS. Both the video and WebVTT servers must
permit access from the storefront origin; the caption host must also be allowed
by media CSP. A third-party captions URL is not automatically allowed or proxied.
See the [HTML text-track fetching rules](https://html.spec.whatwg.org/multipage/media.html#sourcing-out-of-band-text-tracks).
This app does not generate signatures for embargoed assets.

Regenerate registry/cartridge metadata and build the consumer storefront after
copying the overlay. Verify playback, poster display, captions, seeking and muted
autoplay in the target browsers and deployed BM/storefront contexts. Local unit
tests mock API/session boundaries and do not establish real codec support,
Contentful publication visibility, native modal behavior or deployment CSP.
