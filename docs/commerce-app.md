# Contentful Integration Commerce App

[Overview](../README.md) · [Storefront Next overlay](storefront-next.md) · [Troubleshooting](debugging.md)

The **Contentful Integration Commerce App** provides a streamlined way to connect a site to a Contentful environment. It sets the credentials used to access Contentful and the settings that control storefront rendering. The [Storefront Next overlay](storefront-next.md) uses these settings and the custom property editors that the app provides.

The app adds the following pages in Business Manager under **Merchant Tools**:

- **Status**: Displays the status of the connection to the configured Contentful environment and tests access to its content.
- **Configuration**: Settings that establish the connection to a Contentful environment.
- **Content Picker**: Supplemental information about using the included overlay components in Page Designer.

The app also includes custom picker controls to select Contentful images, videos, and content entries. These controls come with the **Contentful Image**, **Contentful Video**, and **Contentful Content** components in the [Storefront Next overlay](storefront-next.md).

## Installation

In Business Manager, select the site that you want to connect to Contentful. Then install the Contentful Integration Commerce App from the App Catalog.

### Multi-Site Installation

To connect multiple sites to different Contentful environments, or to the same one, install the Contentful Integration Commerce App for each site. The settings and credentials for each site are independent.

## Configuration

After you install the app for the site, go to **Merchant Tools > Contentful > Configuration** and configure a connection to Contentful.

> [!NOTE]
> Configuration requires elevated access permissions. See [user permissions](#user-permissions).

### Guided Setup

Guided Setup is the recommended way to configure a connection to a Contentful environment. It uses a Personal Access Token to list the available Contentful environments, which reduces the chance of errors. Follow the instructions to set the indicated service credentials and Managed Runtime environment variables.

### Manual Setup

Use **Connected Environment** to adjust the connection settings and follow its
service credential links to set API keys. **Content Retrieval** contains reference
depth, retries, and timeout. **Live Preview** contains inspector and editor-origin
options described in the [Live Preview guide](live-preview.md#business-manager-settings).

## User Permissions

Grant **Status** access to diagnostic users and **Configuration** access to connection
administrators. Page Designer authors need the separate **Content Picker** module
permission, which grants entry and asset search without configuration access.

### Grant the Content Picker Permission

1. Sign in to Business Manager as an administrator who can manage roles.
2. Open **Administration > Organization > Roles & Permissions** and select the
   existing role used by your Page Designer authors.
3. Open the **Business Manager Modules** tab.
4. Click **Select Context**, choose **Sites**, select the merchant site or sites
   where authors will use the picker, and click **Apply**. Use the merchant site
   context, not **Organization** or the Business Manager organization site (`Sites-Site`).
5. Expand **Contentful** and enable **Content Picker** with full module
   access. Read-only access isn't enough for this custom action. Leave
   **Configuration** unselected unless the role also needs to edit app settings.
6. Click **Update** to save the permission changes. Repeat for additional author
   roles or site contexts as needed.
7. On the role's **Users** tab, confirm the intended authors are assigned to the
   role. Assign them if necessary. Keep their existing **Content > Page Designer**
   permission as well, because picker access doesn't grant access to Page Designer itself.
8. Have an author reload Page Designer for an authorized site, open a **Contentful
   Content** component, and search for a published entry by ID or text.
