# Installation Lifecycle Constraints

Applies to `package/impex/` and `package/app-configuration/`.

- Installation must preserve merchant preference values on reinstall. Native CAP
  uninstall runs only for the final site, so earlier sites' instance-wide credential
  pairs can remain. Shared files and site-owned credentials have different lifetimes;
  schema validation cannot verify install/uninstall/site-isolation behavior.
- Preserve the CAP `content-management` domain/health-hook alignment and automatic
  BM versus site cartridge assignment. `Sites-Site` is platform context, not a
  merchant site that users should create.
- Tokens never belong in install metadata or plain-text preferences. Preview's
  access secret remains MRT-only; do not add a BM preference/input/export for it.
- Setup tasks preserve authored keys, contiguous numbering, and native BM actions.
  Keep the credential/MRT handoff within Guided Setup; image verification needs
  picker access, not entry mappings.
- Canonical task labels and `translations/en-US.json` must agree. Wording changes
  require every translation plus back-translation review; preserve English interface
  and component names users must locate. Automated coherence checks do not establish
  translation quality.
