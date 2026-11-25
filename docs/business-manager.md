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

Opening/reloading Status checks Delivery and, when configured, Preview independently
using the site's hosts, keys, space and environment. It shows connection details
and key-presence indicators, never saved keys. The CAP health hook checks Delivery
only. Neither check validates MRT credentials, mappings or storefront deployment;
a Preview success does not enable storefront Live Preview.

## Configuration

Use [Guided Setup](configuration.md#guided-setup) to select a Contentful space,
Delivery key and enabled environment/alias. After saving, set native credential
passwords and apply the separate MRT secrets snippet. BM saves do not deploy MRT
secrets; Services administration permission is required to enter passwords.

For manual changes, expand **Connected Environment** and follow its Delivery/Preview
key links. **Content Retrieval** controls reference depth, retries and timeout.
**Live Preview** provides inspector/editor-origin options and instructions for
setting `CONTENTFUL_PREVIEW_SECRET` in MRT. See the
[configuration reference](configuration.md) for defaults, limits and credential lifecycle.

## Page Designer content picker

In the Contentful Content component's property panel, enter an entry ID or text.
After a short pause, the picker checks for an exact ID first, then searches
all published Contentful content when no exact entry exists. Selection does not
check the storefront mapping; verify that the selected type has a deployed mapping. Text search covers Contentful text fields, including body
content, rather than only the displayed title; it matches word prefixes and ignores
single-character search tokens. Use at least two characters for text search.

Results are grouped by content type and show its configured display field,
falling back to the entry ID. Use **Load more results…** for more search results.
An empty picker initially shows up to 100 recently modified published entries;
search to find others. Unpublished edits do not affect the recent list.

Selecting an item saves only `{ "entryId": "selected-entry-id" }`; typing or
navigating results does not change the saved value. Clear selection saves `null`.

Picker searches use the selected site's ECOM credentials and BM permissions,
separately from MRT. Publication visibility and Contentful delivery caching apply.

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

BM thumbnails and storefront images need browser CSP access to their actual hosts;
see [media CSP setup](configuration.md#allow-contentful-images). Storefront rendering
uses the separately configured MRT Delivery credentials.

## Page Designer video picker

Add **Contentful Video** and use **Choose video** to open its native selection
dialog. Search or browse published videos, select a file card and use the native
player to preview it. Only the selected video is loaded; result cards show the MIME
type, filename and file size instead of downloading every video. Apply saves
`{ "assetId": "selected-asset-id" }`; Cancel preserves the previous selection and
Clear saves `null`. The same site-specific **Content Picker** permission and
session/CSRF protections apply.

Video selection and playback always use published Delivery assets with the site's
configured connection and storefront request locale. No entry or model mapping
is required. Browser codec support
determines which uploaded video files can play. See [video configuration and
Contentful capabilities](contentful-video.md) for poster images, playback options,
captions and browser/CSP requirements.

## Content Picker page

Open **Merchant Tools → Contentful → Content Picker**, then select **Open content
models in Contentful**. The link opens the configured Space ID and Environment in
the Contentful web app, using its EU web app when the Delivery host is
`cdn.eu.contentful.com`. Sign in to Contentful with access to that space.

If Space ID is missing, the page links to configuration. Renderer mappings remain in the
[storefront JSON file](model-mappings.md).

## Translating the Business Manager interface

The CAP ships English fallback bundles. To add a BM language, create UTF-8
locale-suffixed siblings under
`src/package/cartridges/bm_cartridges/bm_contentful/cartridge/templates/resources/`:

| Resource                                     | Translates                                    |
| -------------------------------------------- | --------------------------------------------- |
| `contentfulManagement.properties`            | Management pages, field help and validation   |
| `contentfulPicker.properties`                | Entry/image/video pickers, dialogs and errors |
| `experience/components/Content/*.properties` | Native component and attribute labels         |
| `experience/componentgroups/*.properties`    | Component group names                         |

For example, add `contentfulManagement_de.properties`. Preserve the component
subdirectory for metadata bundles. Missing keys fall back to English. Preserve
numbered placeholders and stored IDs; browser messages use literal `{0}` tokens,
while server `Resource.msgf()` messages use Java MessageFormat.

Localize BM navigation in `bm_contentful/cartridge/bm_extensions.xml` with
`xml:lang`, and preference labels in
`package/impex/install/meta/system-objecttype-extensions.xml`. Keep `x-default`
fallbacks. Health-hook translations use locale-suffixed
`contentfulHealth.properties` in the site cartridge's `templates/resources/`.
Installed setup-checklist translations are separate JSON files under
`package/app-configuration/translations/`.

Deploy the cartridge changes, reload BM and reopen Page Designer. BM interface
language is independent of the storefront content locale; the app does not
translate Contentful-authored titles or descriptions.
