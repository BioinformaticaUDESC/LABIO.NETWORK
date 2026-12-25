# LABIO MAFFT mobile module

Android Expo module for MAFFT 7.525 using the official `disttbfast`
core executable. The mobile workflow implements MAFFT's default FFT-NS-2
progressive alignment strategy and supports nucleotide and protein FASTA.

The packaged ARM64 executable is built from the official
`mafft-7.525-without-extensions-src.tgz` source with Android NDK r27,
API 24, multithreading enabled, and the upstream BSD license preserved in
`LICENSE.mafft.txt`.
