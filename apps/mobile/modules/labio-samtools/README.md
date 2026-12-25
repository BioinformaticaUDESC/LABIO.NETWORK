# LABIO SAMtools Android module

Packages SAMtools 1.22.1 and HTSlib 1.22.1 for Android ARM64. The mobile
executor intentionally exposes text-safe SAM operations (`view`, `flagstat`,
`stats`, and `depth`) with bounded input size and CPU threads. Binary BAM/CRAM
pipelines remain assigned to LABIO Server until file transport is implemented.
