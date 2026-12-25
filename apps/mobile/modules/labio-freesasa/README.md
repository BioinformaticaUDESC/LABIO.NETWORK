# LABIO FreeSASA mobile module

Android Expo module for FreeSASA 2.1.3. It packages the official ARM64
command-line engine for PDB input, Lee & Richards or Shrake & Rupley
calculations, ProtOr/NACCESS radii, summary output, and per-residue RSA.

The executable is built from the official 2.1.3 source with Android NDK
r27, API 24, multithreading enabled, and optional XML/JSON dependencies
disabled. The C++ runtime is linked statically so the executable can run
directly from Android's native library directory. The upstream MIT license
is preserved in `LICENSE.freesasa.txt`.
