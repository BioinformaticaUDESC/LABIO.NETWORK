# LABIO.NETWORK source recovery

Recovery date: 2026-12-25.

## Recovered components

| Component | Version | Location |
|---|---|---|
| Backend | Recovered production source | backend/ |
| Website and Workspace | V11.4 | frontend/ |
| Android application | 1.0.14 | apps/mobile/ |
| Scientific compute server | 0.5.1 | apps/server/ |
| Mobile web application | MVP | apps/mobile-web/ |
| Local AI prototype | Experimental | ai/local/ |
| Upload prototype | V2 | experimental/upload/ |
| Mobile SDK prototype | 1.0.0 | experimental/mobile-sdk57/ |

## Recovery limitations

This snapshot preserves recovered application source code.

Native scientific dependencies, locally compiled libraries,
Android signing credentials and generated binaries are excluded.

The Android application is not yet guaranteed to build
from a clean checkout.

Third-party software retains its respective licensing terms.
Dependency versions, upstream patches and redistribution
requirements must be documented before complete releases.

The server download archive must be restored through an
audited release or deployment packaging procedure.

No production database dumps or authentication secrets
are intentionally included.

## HyPhy inherited conflict marker correction

The recovered HyPhy resource
`TemplateBatchFiles/Samplers/srs-ErrorEst.ibf`
contained an inherited unresolved merge marker block.

The original Android assets, debug and release build
assets, and local vendor copy had identical SHA-256 hashes.

Both sides of the conflict were empty. Only the conflict
marker block was removed; scientific instructions were
preserved.

Original SHA-256:
3035afede7140c83a1c8ccb302803a4e07882257fc8d80360ac54be705c5f11d

The original local application and vendor sources remain
unchanged. Runtime validation remains pending.
