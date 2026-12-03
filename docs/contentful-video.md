# Contentful Video

[Overlay](storefront-next.md) · [Direct Video Example](examples/video.md)

Contentful Video displays a published video asset in Page Designer or route markup,
with an optional poster image. It uses the site's Contentful connection and needs
no wrapper entry or model mapping. Draft video assets aren't supported.

## Configuration

Complete [overlay setup](storefront-next.md), including the media Content Security Policy (CSP). Authors need the
[Content Picker permission](commerce-app.md#grant-the-content-picker-permission).

### Select and Publish

1. Upload and publish a web-playable video in Contentful.
2. Add **Contentful Video** to a Page Designer region and choose **Choose video**.
3. Browse or search, preview a selected video, then apply. Optionally select a
   **Poster image**, save, and publish the page. Canceling preserves the selection.

Missing videos render nothing. A missing optional poster doesn't hide a valid video.

### Playback Settings

| Setting            | Behavior                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Poster image       | Optional independently selected published Contentful image shown before playback.                                             |
| Custom video label | Optional accessible player name, falling back to the video's Contentful description or title.                                 |
| Autoplay           | Off by default. Requests automatic playback and forces initial muted audio. Browser policy still decides whether to play.     |
| Muted              | Off by default. Starts playback muted when enabled. Autoplay always starts muted.                                             |
| Loop               | Off by default. Repeats the video after it ends.                                                                              |
| Preload            | Optional. Defaults to `auto`. `none` and `metadata` are also available. This is a browser hint, and autoplay may override it. |
| Captions URL       | Optional WebVTT file URL. The app doesn't infer a caption file from Contentful metadata.                                      |
| Captions language  | Optional BCP 47 tag, such as `en-US`, describing the actual caption language. Defaults to the resolved storefront locale.     |

Native controls and inline playback remain enabled. Browser policy controls
autoplay. Provide captions and any transcript or audio description the content needs.
A player label doesn't replace them.

### CSP, Captions, and Verification

The [media contributor](storefront-next.md#allow-contentful-images) permits standard
US and EU delivery origins. Add custom video, poster, and caption origins explicitly.
Captioned video uses anonymous cross-origin resource sharing (CORS). Both the video and WebVTT servers must permit the
storefront origin. The app doesn't infer, proxy, or automatically allow captions.

Contentful serves the uploaded file without automatic transcoding or adaptive
streaming. Choose codecs supported by your target browsers. The app doesn't
sign embargoed assets. See [Contentful video delivery](https://www.contentful.com/blog/integrate-video-with-contentful/).

## Usage

Use the Page Designer controls above or [embed video in a route](examples/video.md).
Verify playback, posters, captions, seeking, and autoplay in your target browsers.
