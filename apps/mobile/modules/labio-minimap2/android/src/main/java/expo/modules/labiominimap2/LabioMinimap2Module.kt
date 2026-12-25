package expo.modules.labiominimap2

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioMinimap2Module : Module() {
  private val supportedPresets = setOf(
    "map-ont", "map-hifi", "map-pb", "sr", "splice", "splice:hq",
    "asm5", "asm10", "asm20"
  )

  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val executable = File(
      context.applicationInfo.nativeLibraryDir,
      "libminimap2_exec.so"
    )
    if (!executable.exists()) {
      throw IllegalStateException("minimap2 binary not found: ${executable.absolutePath}")
    }
    return executable
  }

  private fun deviceInfo(): String = "${Build.MANUFACTURER} ${Build.MODEL}"

  override fun definition() = ModuleDefinition {
    Name("LabioMinimap2")

    AsyncFunction("version") {
      val executable = binary(context())
      val process = ProcessBuilder(executable.absolutePath, "--version")
        .redirectErrorStream(true)
        .start()
      val output = process.inputStream.bufferedReader().readText().trim()
      val exitCode = process.waitFor()

      mapOf(
        "ok" to (exitCode == 0),
        "engine" to "minimap2",
        "version" to output.ifBlank { "2.31" },
        "exitCode" to exitCode,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to deviceInfo()
      )
    }

    AsyncFunction("runTask") {
        referenceContent: String,
        queryContent: String,
        preset: String,
        outputFormat: String,
        threads: Int ->

      require(referenceContent.isNotBlank()) { "referenceContent is required" }
      require(queryContent.isNotBlank()) { "queryContent is required" }

      val safePreset = preset.lowercase()
      require(safePreset in supportedPresets) { "Unsupported minimap2 preset: $preset" }

      val safeOutputFormat = outputFormat.lowercase()
      require(safeOutputFormat == "paf" || safeOutputFormat == "sam") {
        "outputFormat must be paf or sam"
      }

      val totalBytes = referenceContent.toByteArray().size + queryContent.toByteArray().size
      require(totalBytes <= 24 * 1024 * 1024) {
        "minimap2 mobile input exceeds the 24 MB limit"
      }

      val safeThreads = threads.coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val appContext = context()
      val executable = binary(appContext)
      val runDir = File(appContext.cacheDir, "labio-minimap2/${UUID.randomUUID()}")
      val referenceFile = File(runDir, "reference.fa")
      val queryFile = File(runDir, "query.fa")
      val outputFile = File(runDir, if (safeOutputFormat == "sam") "alignment.sam" else "alignment.paf")
      val errorFile = File(runDir, "minimap2.log")

      runDir.mkdirs()
      referenceFile.writeText(referenceContent.trimEnd() + "\n")
      queryFile.writeText(queryContent.trimEnd() + "\n")

      val command = mutableListOf(
        executable.absolutePath,
        "-x", safePreset,
        "-t", safeThreads.toString()
      )
      if (safeOutputFormat == "sam") command.add("-a") else command.add("-c")
      command.add(referenceFile.absolutePath)
      command.add(queryFile.absolutePath)

      val started = System.nanoTime()
      val result = try {
        val process = ProcessBuilder(command)
          .directory(runDir)
          .redirectOutput(outputFile)
          .redirectError(errorFile)
          .start()
        val exitCode = process.waitFor()
        val stdout = if (outputFile.exists()) outputFile.readText() else ""
        val stderr = if (errorFile.exists()) errorFile.readText() else ""
        val elapsedMs = (System.nanoTime() - started) / 1_000_000L
        val ok = exitCode == 0 && stdout.isNotBlank()

        mapOf(
          "ok" to ok,
          "engine" to "minimap2",
          "version" to "2.31",
          "preset" to safePreset,
          "outputFormat" to safeOutputFormat,
          "stdout" to stdout,
          "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to elapsedMs,
          "threads" to safeThreads,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "error" to if (ok) null else "minimap2 failed or produced an empty alignment"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false,
          "engine" to "minimap2",
          "version" to "2.31",
          "preset" to safePreset,
          "outputFormat" to safeOutputFormat,
          "stdout" to "",
          "stderr" to (error.message ?: error.toString()),
          "exitCode" to -1,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "threads" to safeThreads,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "error" to (error.message ?: error.toString())
        )
      }

      runDir.deleteRecursively()
      result
    }
  }
}
