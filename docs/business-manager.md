# Contentful management in Business Manager

[Quick start](../README.md) · [Configuration reference](configuration.md) · [Model mappings](model-mappings.md)

Select a merchant site, then open **Merchant Tools → Contentful** for Status,
Configuration and Content Picker. Configuration edits the same connection and
reference-depth site preferences as **Site Preferences → Custom Preferences →
Contentful Integration**. Mappings are [storefront JSON](model-mappings.md).

## Enable access

Install the CAP before assigning access.

Grant Status access to diagnostic users and Configuration access to connection
administrators. Page Designer authors need the separate **Content Picker** module
permission, which grants entry and asset search without configuration access. Its
management page links to the selected site's configured Contentful space and
environment to manage content models. Add this permission to the authors' existing role.

### Grant the Content Picker permission

1. Sign in to Business Manager as an administrator who can manage roles.
2. Open **Administration → Organization → Roles & Permissions** and select the
   existing role used by your Page Designer authors.
3. Open the **Business Manager Modules** tab.
4. Click **Select Context**, choose **Sites**, select the merchant site or sites
   where authors will use the picker, and click **Apply**. Use the merchant site
   context, not **Organization** or the Business Manager organization site (`Sites-Site`).
5. Expand **Contentful** and enable **Content Picker** with full module
   access. Read-only access is insufficient for this custom action. Leave
   **Configuration** unselected unless the role also needs to edit app settings.
6. Click **Update** to save the permission changes. Repeat for additional author
   roles or site contexts as needed.
7. On the role's **Users** tab, confirm the intended authors are assigned to the
   role; assign them if necessary. Keep their existing **Content → Page Designer**
   permission as well: picker access does not grant access to Page Designer itself.
8. Have an author reload Page Designer for an authorized site, open a **Contentful
   Content** component, and search for a published entry by ID or text.

If **Content Picker** is missing from the module list, confirm the
`bm_contentful` cartridge is deployed in the active code version and is on
the Business Manager site's cartridge path, then reopen the role editor with the
merchant site context selected. If search returns 403, check the role assignment
and the saved grant for that site, then reload Page Designer to renew its session
and CSRF token. Access to the native Page Designer module alone does not authorize
the Contentful search endpoint.

## Status

Shows space ID, environment and key-presence indicators.
Opening/reloading checks Delivery and, when its key is configured, Preview access
independently. Each API has its own status row and uses its corresponding BM host
and key with the configured space/environment. A missing key is shown as not
configured and is never replaced with the other API's key. Keys and upstream
response bodies are never displayed. The CAP health hook checks Delivery only.
The Preview key does not configure MRT or enable storefront Live Preview. Connectivity checks model
access, not individual entries, draft rendering, images or deployment. Governed
service timeouts, rate limits and circuit breakers still apply.

## Configuration

Start with [Guided Setup](guided-setup/README.md), the recommended path to discover
Contentful spaces, keys and environments and validate the selected connection.
Select a space, then one of its Delivery keys, then one
of that key's enabled environments or aliases. Changing space clears the key and
environment selections; changing key clears the environment.
Use the personal access token link embedded in the instructions. Enter a PAT
and select its region to connect. The wizard only reads Contentful.
**Save** persists the site's shared settings and reveals
a Service Credentials table containing both API keys and an MRT secrets snippet to copy to the associated deployed environment. Saving in
BM does not deploy those secrets; see
[MRT settings](configuration.md#mrt-connection-and-optional-settings).

**Connected Environment**, **Live Preview** and **Content Retrieval** are collapsible
sections, closed initially. Expand a heading to edit its fields. Connected Environment groups each key card and host under **Delivery API** or
**Preview API**. The **Delivery Key** and **Preview Key** card labels open their
native credential editors in a new window; their Configured/Not configured status
matches the key cards on Status. Reference depth and storefront retry/timeout settings are under Content Retrieval.
Connected Environment links to the site's Delivery and Preview service credentials.
Set API keys in their native **Password** fields with Services administration
permission. Guided Setup offers key copying, native editor popups and connectivity
checks; see [Guided Setup](guided-setup/README.md).

The **Live Preview** section follows Connected Environment. It directs users to
set **`CONTENTFUL_PREVIEW_SECRET`** directly in each associated MRT environment.
Generate a long random value distinct from Contentful API keys and use it in the
Contentful preview URLs. The app does not accept, store or export this access secret
in Business Manager. Inspector and editor-origin preferences remain editable here.
See [preview-secret setup](configuration.md#preview-access-secret).

Saving validates reference depth and retry/timeout bounds before an atomic
preference update. Updates require POST and CSRF validation.

## Page Designer content picker

In the Contentful Content component's property panel, enter an entry ID or text.
After a short pause, the picker checks for an exact ID first, then searches
all published Contentful content when no exact entry exists. Selection does not
check the storefront mapping; verify that the selected type has a deployed mapping. Text search covers Contentful text fields, including body
content, rather than only the displayed title; it matches word prefixes and ignores
single-character search tokens. Use at least two characters for text search.

Results are grouped by Contentful content-type display name (falling back to its ID)
and use the content type's `displayField`, falling back to the entry ID when
missing or non-string.
Choose **Load more results…** for another page of text-search
results.

Focusing an empty picker loads up to 100 recently modified published entries from
all content types. This initial set is retained in memory for that editor instance
and restored when the search is cleared. Existing content-type grouping and alphabetical
labels are preserved within the selected recent set. When more than 100 entries exist,
the last row asks you to search for more; it cannot be selected or load further defaults.
Typing still performs a live search, with the usual search-result pagination.
The recent set uses the Delivery API's `sys.updatedAt` timestamp, reflecting the
published version rather than unpublished edits. See [Contentful's ordering reference](https://www.contentful.com/developers/docs/references/content-delivery-api/search-parameters/).

Selecting an item saves only `{ "entryId": "selected-entry-id" }`; typing or
navigating results does not change the saved value. Clear selection saves `null`.

Searches use the authenticated BM session and CSRF protection. Contentful
credentials stay on ECOM; picker searches use the selected site's connection
settings, separately from MRT credentials. Changing the search performs a new
query; Contentful publication visibility and delivery caching still apply.

An unavailable/deleted/unpublished saved entry is flagged for selection
or clearing. Connection failures preserve the saved value. For a permission or
session error, check the site's picker module grant and reload Page Designer to
refresh the session/CSRF token.

## Page Designer image picker

Add **Contentful Image** to a Page Designer region and use **Choose image** to
open the image-selection dialog. Browse published image thumbnails or search,
select an image, and apply the selection. Cancel closes the dialog without changing
the saved image. Clear removes the selection. Authors use the same site-specific
**Content Picker** module permission as the entry picker.

The component saves only `{ "assetId": "selected-asset-id" }`, or `null` when
cleared. It resolves the current published file and metadata on the storefront
server. No wrapper entry, content type or model mapping is required. Replacing an
asset's file in Contentful is reflected after Contentful delivery and storefront
page-response caches refresh.

**Custom alternative text** is optional and overrides the asset description or title; **Decorative image** uses an empty
alt attribute. The component renders responsive images at their natural aspect
ratio using Contentful's image transformations. Asset descriptions are general
metadata, so review their suitability as alternative text.

Selection and display always use the Delivery API, including during authorized
storefront Live Preview. Custom and regional image hosts are supported; browser
CSP must permit the actual origins. Unpublished, missing or non-image assets cannot
be selected. The app does not generate embargoed-asset signatures; supplied signed
URLs are preserved. Contentful live-preview inspector integration is not included.
A temporary connection failure preserves the selection; a confirmed unavailable
image is flagged for replacement or clearing.

Search and saved-image lookups use the authenticated BM session and
CSRF protection. Contentful credentials
stay on ECOM. Storefront rendering uses the separately configured private MRT
Delivery credentials. BM thumbnails and storefront images both need browser CSP
access to the actual image hosts. The supplied storefront CSP contributor permits
`images.ctfassets.net`; add other required origins explicitly.

## Page Designer video picker

Add **Contentful Video** and use **Choose video** to open its native selection
dialog. Search or browse published videos, select a file card and use the native
player to preview it. Only the selected video is loaded; result cards show the MIME
type, filename and file size instead of downloading every video. Apply saves
`{ "assetId": "selected-asset-id" }`; Cancel preserves the previous selection and
Clear saves `null`. The same site-specific **Content Picker** permission and
session/CSRF protections apply.

Video selection and playback always use published Delivery assets with the site's
configured connection and storefront request locale. No entry, model mapping or
process-local content cache is involved. Browser codec support
determines which uploaded video files can play. See [video configuration and
Contentful capabilities](contentful-video.md) for poster images, playback options,
captions and browser/CSP requirements.

## Content Picker page

Open **Merchant Tools → Contentful → Content Picker**, then select **Open content
models in Contentful**. The link opens the configured Space ID and Environment in
the Contentful web app, using its EU web app when the Delivery host is
`cdn.eu.contentful.com`. Sign in to Contentful with access to that space.

The page builds this link from site preferences without querying Contentful or
requiring an API key. If Space ID is missing, it links to Contentful configuration.
React renderer mappings remain in the storefront JSON file described in the
[mapping guide](model-mappings.md).

Its introduction links Roles & Permissions for administrators. The page and editor
endpoints share the stable `contentful-picker` permission ID.

## Translating the Business Manager interface

The installed app's setup checklist already includes localized task names and
descriptions in `package/app-configuration/translations/`. Those JSON files use
the task keys from `tasksList.json`; they are separate from cartridge resource
bundles. Recognizable interface and component names, such as Guided Setup and
Contentful Image, remain in English so users can find the corresponding controls.

The CAP ships English fallback resource bundles. The paths below are relative to
the source repository root. Add translations as locale-suffixed
sibling files in
`src/package/cartridges/bm_cartridges/bm_contentful/cartridge/templates/resources/`,
for example
`contentfulManagement_de.properties` and `contentfulPicker_fr.properties`. Use UTF-8.
Missing keys fall back through the platform resource-bundle lookup to English.

- `contentfulManagement.properties`: Status, Configuration and Content Picker pages,
  field labels/help and server validation messages.
- `contentfulPicker.properties`: entry/image/video editors, dialogs, accessible text,
  lookup errors and result counts. The server resolves these strings in the BM
  request locale and supplies them to both property-panel and dialog configurations.
- `experience/components/Content/contentfulVideo.properties` and the corresponding
  image/content/component bundles: native Page Designer names, descriptions, groups
  and attribute labels. Preserve the component subdirectory and append the locale
  to the filename, such as `contentfulVideo_de.properties`.
- `experience/componentgroups/`: native component-group names. Custom-editor visible
  labels come from `contentfulPicker.properties` through configuration, rather than
  automatic localization of their definition JSON.

Translate complete messages. Image and video messages have separate keys so each
language controls nouns, articles and sentence order. Count keys end in CLDR plural
categories: `zero`, `one`, `two`, `few`, `many`, `other`. English supplies `one` and
`other`; add the categories your language needs. Missing extra categories use the translated
`other` message; missing `one`/`other` keys follow platform English fallback. Browser templates use literal numbered placeholders (`{0}`, `{1}`),
with numbers formatted for the BM UI locale. Editor documents set their language
and text direction from that locale; controls wrap longer translated labels.
Preserve placeholder numbers; reorder
them as needed. Browser templates do not interpret Java MessageFormat or ICU syntax.
Server messages used with `Resource.msgf()` use Java MessageFormat instead; preserve
its formatting syntax and double literal apostrophes in those messages.

For BM navigation, repeat localized `name`/`description` elements with `xml:lang`
in `src/package/cartridges/bm_cartridges/bm_contentful/cartridge/bm_extensions.xml`,
keeping `x-default` as the English fallback. Site preference
metadata similarly supports localized `display-name`/`description` elements in
`package/impex/install/meta/system-objecttype-extensions.xml`. Keep permission, component,
attribute and preference IDs unchanged. Native enum values such as `auto`, `none`
and `metadata` remain stored tokens; the supplied native enum control does not
provide separate translated labels. Custom-editor definition names/descriptions and
CAP manifest/setup-task text remain literal JSON; cartridge resource keys are not
substituted into those fields.

Health messages use
`src/package/cartridges/site_cartridges/int_contentful/cartridge/templates/resources/contentfulHealth.properties`;
add locale-suffixed siblings for health-hook translations. BM interface language
is separate from the Contentful content locale and the shopper's storefront language.
Contentful-authored titles and descriptions remain content; the editor does not
translate them. Translations are assigned with the BM cartridge and require a code
deployment. Reload the BM page and reopen Page Designer after changing languages.
