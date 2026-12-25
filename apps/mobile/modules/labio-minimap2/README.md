# LABIO minimap2 Android module

Packages minimap2 2.31 for Android ARM64 and exposes controlled PAF/SAM
alignment jobs to the LABIO Mobile Expo application. The binary is compiled
from the official `lh3/minimap2` source with ARMv8 NEON support.

Mobile safeguards:

- ARM64 only;
- maximum combined reference/query input of 24 MB;
- allowlisted presets and output formats;
- thread count capped to the device CPU count;
- per-job temporary directory removed after execution.
