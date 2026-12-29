# Tooling Maintenance Constraints

Applies to `scripts/` and repository build/validation tools.
Commands and consumer workflows live in [development](../../docs/development.md).

- Keep copying a complete overlay merge: include hidden portable skills, preserve
  unrelated destination files, and do not delete old consumer files implicitly.
  Smoke tests use temporary destinations, including paths with spaces.
- Portable helpers resolve installed storefront dependencies, never this checkout.
- Keep cleanup/type synchronization before parallel compilation/copying and artifact
  checks after assembly. Compiler/copy destinations must stay disjoint. Read-only
  checks may run concurrently; mutating fixes must not.
- Task's shared `run: once` applies only within one invocation. Clear forwarded
  operation arguments for prerequisites; do not leak deployment flags into builds.
- Demo baselines are the native empty-region fallbacks, not authored Page Designer
  content. Preserve interrupted-run recovery, network-free local plans, and explicit
  remote targets. Management tooling/credentials must never ship in the overlay.

- When overriding file-discovery dependencies, check nonempty XML/content inputs:
  incompatible glob/minimatch versions can silently skip validation. Regenerate
  the lockfile and installation when changing overrides; an incremental install
  can retain invalid pinned versions. Overrides do not replace dependencies bundled
  inside npm.
- Keep the SDK's Oclif peer explicit: its CLI base class imports that optional peer
  during type synchronization, so relying on transitive hoisting can break setup.
