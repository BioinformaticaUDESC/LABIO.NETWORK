package expo.modules.labiodocking

import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class LabioDockingModule : Module() {

  companion object {
    init {
      System.loadLibrary("labio_docking")
    }
  }

  private external fun nativeCppTest(): String

  private external fun nativeDockingTest(
    receptorPath: String,
    ligandPath: String,
    cpuThreads: Int,
    exhaustiveness: Int,
    numModes: Int,
    maxEvals: Int
  ): String

  private fun copyAssetToCache(
    assetPath: String,
    outputName: String
  ): File {
    val context = appContext.reactContext
      ?: throw IllegalStateException(
        "LABIO: React Context indisponível"
      )

    val outputFile = File(
      context.cacheDir,
      outputName
    )

    context.assets.open(assetPath).use { input ->
      outputFile.outputStream().use { output ->
        input.copyTo(output)
      }
    }

    return outputFile
  }

  override fun definition() = ModuleDefinition {

    Name("LabioDocking")

    AsyncFunction("nativeTest") {
      val startedAt = SystemClock.elapsedRealtime()

      var accumulator = 0.0

      for (i in 1..1_000_000) {
        accumulator += kotlin.math.sqrt(
          ((i % 1000) + 1).toDouble()
        )
      }

      val elapsedMs =
        SystemClock.elapsedRealtime() - startedAt

      mapOf(
        "ok" to true,
        "engine" to "LABIO Android Native",
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
        "iterations" to 1_000_000,
        "elapsed_ms" to elapsedMs,
        "result" to accumulator
      )
    }

    AsyncFunction("cppTest") {
      mapOf(
        "ok" to true,
        "engine" to "LABIO C++ NDK",
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
        "message" to nativeCppTest()
      )
    }

    AsyncFunction("dockingTest") { cpuThreads: Int, exhaustiveness: Int, numModes: Int, maxEvals: Int ->
      val startedAt =
        SystemClock.elapsedRealtime()

      val cpu = cpuThreads.coerceAtLeast(1)
      val effort = exhaustiveness.coerceIn(1, 32)
      val modes = numModes.coerceIn(1, 20)
      val evaluations = maxEvals.coerceIn(0, 100_000_000)

      val receptor = copyAssetToCache(
        "labio-docking/1iep_receptor.pdbqt",
        "1iep_receptor.pdbqt"
      )

      val ligand = if (evaluations > 0) {
        copyAssetToCache(
          "labio-docking/smoke_ligand.pdbqt",
          "smoke_ligand.pdbqt"
        )
      } else {
        copyAssetToCache(
          "labio-docking/1iep_ligand.pdbqt",
          "1iep_ligand.pdbqt"
        )
      }

      val message = nativeDockingTest(
        receptor.absolutePath,
        ligand.absolutePath,
        cpu,
        effort,
        modes,
        evaluations
      )

      val elapsedMs =
        SystemClock.elapsedRealtime() -
        startedAt

      val result = mapOf(
        "ok" to message.startsWith(
          "LABIO DOCKING OK"
        ),
        "engine" to "AutoDock Vina",
        "architecture" to
          Build.SUPPORTED_ABIS.joinToString(","),
        "device" to
          "${Build.MANUFACTURER} ${Build.MODEL}",
        "elapsed_ms" to elapsedMs,
        "receptor_path" to
          receptor.absolutePath,
        "ligand_path" to
          ligand.absolutePath,
        "message" to message
      )

      receptor.delete()
      ligand.delete()
      result
    }

    AsyncFunction("prepareDockingTestFiles") {
      val receptor = copyAssetToCache(
        "labio-docking/1iep_receptor.pdbqt",
        "1iep_receptor.pdbqt"
      )

      val ligand = copyAssetToCache(
        "labio-docking/1iep_ligand.pdbqt",
        "1iep_ligand.pdbqt"
      )

      val result = mapOf(
        "ok" to true,
        "receptor_path" to receptor.absolutePath,
        "ligand_path" to ligand.absolutePath,
        "receptor_size" to receptor.length(),
        "ligand_size" to ligand.length()
      )

      receptor.delete()
      ligand.delete()
      result
    }
  }
}
