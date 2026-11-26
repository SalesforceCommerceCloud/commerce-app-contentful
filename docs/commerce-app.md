# Contentful Commerce App

[Overview](../README.md) · [Storefront Next overlay](storefront-next.md) · [Troubleshooting](debugging.md)

The **Contentful Commerce App** provides a streamlined configuration surface that connects a site to a Contentful environment, establishing the credentials used to access Contentful and providing settings that control storefront rendering. The settings established by the Commerce App and the custom property editors it provides are utilized by the [Storefront Next overlay](storefront-next.md).

The Commerce App includes the following pages in Business Manager under Merchant Tools:

- Status - Displays the current status of the connection to the configured Contentful environment, testing access to the content in the connected environment.
- Configuration - Settings that establish the connection to a Contentful environment.
- Content Picker - Supplemental information related to the use of the included overlay components in Page Designer.

Additionally, the Commerce App includes custom picker controls for Contentful image, video, and content entry selection. These controls are provided with the **Contentful Image**, **Contentful Video**, and **Contentful Content** components in the [Storefront Next overlay](storefront-next.md).

## Installation

From Business Manager, select the site you wish to connect to Contentful and install the "Contentful Integration" from the App Catalog.

### Multi-Site Installation

If you wish to connect multiple sites to different (or the same) Contentful environment, simply install the **Contentful Integration** Commerce App for each site: the settings and credentials for each site will be independent.

## Configuration

Once installed for the site, open **Merchant Tools → Contentful → Configuration** to configure a connection to Contentful.

Follow the [README quick start](../README.md#quick-start) for App Catalog installation.
For local builds and manual cartridge/metadata deployment, see
[sandbox deployment](sandbox-development.md#manual-ecom-deployment).

## Business Manager Connection

Select the target site and open **Merchant Tools → Contentful → Configuration**.

> [!NOTE]
> Configuration requires elevated access permissions. See [user permissions](#user-permissions).

### Guided Setup

Guided Setup is the recommended path to configure a connection to a Contentful environment, using a Personal Access Token to select from the available Contentful environments and reduce the likelihood of errors. Simply follow the instructions, setting the indicated service credentials and Managed Runtime environment variables accordingly.

### Manual Setup

Use **Connected Environment** to adjust the connection settings and follow its
service credential links to set API keys. **Content Retrieval** contains reference
depth, retries and timeout. **Live Preview** contains inspector and editor-origin
options covered in the [Live Preview guide](live-preview.md#business-manager-settings).

## User Permissions

Grant **Status** access to diagnostic users and **Configuration** access to connection
administrators. Page Designer authors need the separate **Content Picker** module
permission, which grants entry and asset search without configuration access.

### Grant the Content Picker Permission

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
