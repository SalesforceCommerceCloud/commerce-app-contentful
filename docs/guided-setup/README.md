# Connect to Contentful with Guided Setup

[Quick start](../../README.md) · [Full settings](../configuration.md) · [BM permissions](../business-manager.md)

Guided Setup discovers an existing Contentful connection using a Personal Access
Token (PAT). The PAT has the access of its Contentful user, but Guided Setup only
reads Contentful: it does not create or modify spaces, keys, environments or content.
After key retrieval and environment-grant checks, the app saves the selected connection in Business Manager and
shows the Delivery and Preview API keys for native service credentials and MRT.

PAT creation and management are outside the Commerce App. The app uses the PAT
provided to it and never revokes it.

## Connect

1. Grant connection administrators the site's **Configuration** module under
   **Merchant Tools → Contentful**. Organization context or read-only BM access
   does not grant this site-specific permission. The Content Picker permission is
   separate and is intended for Page Designer authors. Token setup also requires
   native **Administration → Operations → Services** administration permission.
2. Select the merchant site and open **Contentful → Configuration → Guided Setup**.
   The instructions contain a [personal access token link](https://app.contentful.com/account/profile/cma_tokens)
   that opens Contentful in a new window.
3. Enter the PAT in the password field and choose the data residency region of
   the Contentful space. Choose **Connect to Contentful**. The input clears when
   submitted; the PAT is sent only to the authenticated BM endpoint, not in a URL.
   Management requests run on the server. Standard US/EU API endpoints are used;
   custom hosts remain available through manual Connected Environment.

The Contentful user must be able to read the desired spaces, API keys, environments
and aliases. A successful connection does not prove access to every space or key.
The wizard checks those resources again when they are selected and saved.

## Select and save

1. Select a **space**, then an **API key** in that space. Options show names,
   falling back to IDs when unnamed. Changing the space clears the key and environment.
2. Select an environment or alias enabled for the chosen key. Choices are grouped
   into **Aliases** and **Environments**. An alias and its target are separate access
   paths; the selected grant must be explicitly enabled on the key. Aliases retain
   their stable ID in the saved connection. Changing keys clears the environment.
   Reselect the space after changing key permissions to refresh discovery.
3. Choose **Save**. The app re-reads the selected Delivery key and its associated
   Preview key, checks the selected environment grant, then atomically saves the
   site's non-secret connection settings. Missing key records, an invalid grant or
   a failed settings write leave existing settings unchanged. Delivery and Preview
   connectivity is checked only after native credential entry. Content Retrieval
   settings are preserved. **Cancel** ends setup and discards the temporary PAT
   without changing the existing configuration.
4. The Guided Setup heading gains a checkmark and **Completed** marker. The
   guidance below it introduces the next steps: **Service Credentials** and
   **Managed Runtime Environment Variables**. The Service Credentials table lists Delivery and
   Preview, each API key with an icon copy button, and the credential's status.
   Click **Delivery** and **Preview** to copy each key automatically and open its
   native editor popup. Paste the key into **Password** and save. The listing checks
   the credential automatically after a new editor page finishes loading and when
   the popup closes.
   The CAP installs `contentful.<site ID>.delivery` and `.preview` for each site.
   Native Services administration permission is required.

   **Configured** / **Not configured** initially report password presence. Automatic
   checks use the same governed probe as Status. **Checking…** reports a pending
   check; **Connected** confirms access, **Not configured** means required settings
   or a password are missing, and **Credential Error** reports an API or request error.
   If clipboard access fails, copy the selected key manually. Allow popups when
   prompted. For an immediate connectivity check, open **Contentful → Status**.

5. Copy the **Managed Runtime Environment Variables** snippet and apply it to every associated
   MRT environment. It always contains `CONTENTFUL_CDA_TOKEN` and
   `CONTENTFUL_PREVIEW_TOKEN`, never the PAT. For example, save it in an untracked
   `.env` in the storefront repository and run:

   ```sh
   b2c mrt env var push --file .env --project YOUR_MRT_PROJECT --environment YOUR_MRT_ENVIRONMENT
   ```

   Authorized live preview additionally requires `CONTENTFUL_PREVIEW_SECRET`.
   Generate a long random value and configure that variable directly in MRT and
   the Contentful preview URLs. **Live Preview** provides a reminder; BM does not
   store or export the secret. See [full settings](../configuration.md) and
   [Live Preview](../live-preview.md).

6. Connected Environment refreshes automatically alongside Content Retrieval.
   Leaving or reloading the page removes the displayed API keys and MRT snippet;
   it does not save or deploy anything further. Reconnect to retrieve the keys
   again. If the manual-model refresh fails, the saved settings and key handoff
   remain successful; copy the available values and reload before manual edits.

Never commit the displayed API keys or MRT snippet. Nothing is stored in browser
storage. Guided Setup never changes service credential passwords automatically.
Credential checks use the currently saved connection and native password, rather
than comparing it with the displayed key. Use **Contentful → Status** for an
immediate check after edits outside the popup workflow. If the
selected BM site changes while an editor is open, reopen Configuration for the
intended site before continuing. Saved credential passwords are never redisplayed.

The BM Status page probes Preview when its native key is configured; the CAP health
hook checks Delivery only. Neither establishes storefront mappings, rendering or
MRT environment configuration.

## Temporary credential handling

The PAT is held only in the private BM setup session for the selected merchant
site. Setup access expires after **15 minutes**. Saving, **Cancel**, rejected Management
authorization, or setup expiry removes or invalidates that temporary copy. A new
connection attempt replaces the previous setup session. The app never saves the
PAT in site preferences, MRT settings, browser storage, view models or diagnostics.
Discarding the temporary copy does not change the PAT in Contentful.

Management discovery responses are redacted from service communication logs.
Selectors receive only names, IDs and enabled environment IDs. Fixed, translated
messages are displayed instead of raw provider errors.

## Troubleshooting

| Situation                                          | Recovery                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PAT connection rejected                            | Check the entered token, selected region and the Contentful user's access, then reconnect.                                                                     |
| No spaces, or space listing denied                 | Check access to the intended organization/space and selected region, then reconnect.                                                                           |
| No keys or unavailable discovery                   | Choose another space or correct its permissions, then reselect the space.                                                                                      |
| Key has no enabled environment/alias               | Check key grants or choose another key; reselect the space after changes.                                                                                      |
| Selected key/grant changed                         | Refresh the space choices and reselect the key and environment.                                                                                                |
| Delivery/Preview validation rejected               | Check the selected key and environment/alias. Both API key records must be readable before saving; validate connectivity after native credential entry.        |
| Temporary failure or rate limiting                 | Retry; wait briefly when rate limited. Existing preferences are not changed.                                                                                   |
| Connection cannot be saved                         | Retry; if it persists, have an administrator inspect preference metadata and BM logs. No credential export is produced.                                        |
| Setup expired or Management authorization rejected | Re-enter the PAT and connect for the selected site.                                                                                                            |
| BM rejects the request                             | Reopen Configuration and check site-specific Configuration permission. The rejection alone does not identify login, module authorization or CSRF as the cause. |

During saved-credential validation, a Delivery/Preview 404 can mean missing or
inaccessible content, not necessarily a
deleted environment. If saving was interrupted, inspect Connected Environment before
retrying: a lost response does not establish whether the save completed. Manual
configuration remains available.

If the Management service is unavailable, check `contentful.management.api` and
its installation data; deploying cartridge files alone does not install services.

## Multiple sites and credential lifecycle

Credential records are instance-wide, but the CAP derives each pair's IDs from the
trusted selected site. Each site can therefore use different Contentful spaces,
environments and tokens. Service URL and username fields are unused: the CAP uses
the configured API host and sends the password as a Bearer token with native Basic
authentication disabled. Shared service definitions and their profile govern calls.

Install the CAP for every site to provision its pair. Passwords are omitted from
installation XML so merge imports preserve existing passwords. No token is written
by Guided Setup; only a native administrator saves the passwords.

Native CAP uninstall imports run only when the last site uninstalls. That final
site's credential pair is removed then; pairs belonging to earlier uninstalled
sites can remain. After confirming that a site no longer uses the integration,
remove its remaining pair manually in **Administration → Operations → Services →
Credentials**. Do not remove another active site's pair.
