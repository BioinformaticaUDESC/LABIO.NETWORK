package expo.modules.labiofeaturecounts

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioFeatureCountsModule : Module() {
  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val executable = File(context.applicationInfo.nativeLibraryDir, "libfeaturecounts_exec.so")
    if (!executable.exists()) throw IllegalStateException("featureCounts binary not found")
    return executable
  }

  private fun safeIdentifier(value: String, fallback: String): String {
    val normalized = value.trim()
    return if (normalized.matches(Regex("[A-Za-z_][A-Za-z0-9_.-]{0,63}"))) normalized else fallback
  }

  override fun definition() = ModuleDefinition {
    Name("LabioFeatureCounts")

    AsyncFunction("runTask") { alignmentContent: String, annotationContent: String,
      threads: Int, pairedEnd: Boolean, featureType: String, attributeType: String ->
      require(alignmentContent.isNotBlank()) { "SAM alignment content is required" }
      require(annotationContent.isNotBlank()) { "GTF/GFF annotation content is required" }
      val inputBytes = alignmentContent.toByteArray().size + annotationContent.toByteArray().size
      require(inputBytes <= 24 * 1024 * 1024) { "featureCounts mobile input exceeds 24 MB" }

      val safeThreads = threads.coerceIn(1, Runtime.getRuntime().availableProcessors().coerceAtLeast(1))
      val appContext = context()
      val runDir = File(appContext.cacheDir, "labio-featurecounts/${UUID.randomUUID()}")
      val alignmentFile = File(runDir, "alignment.sam")
      val annotationFile = File(runDir, "annotation.gtf")
      val outputFile = File(runDir, "counts.txt")
      val errorFile = File(runDir, "featurecounts.log")
      runDir.mkdirs()
      alignmentFile.writeText(alignmentContent.trimEnd() + "\n")
      annotationFile.writeText(annotationContent.trimEnd() + "\n")

      val command = mutableListOf(
        binary(appContext).absolutePath,
        "-a", annotationFile.absolutePath,
        "-o", outputFile.absolutePath,
        "-T", safeThreads.toString(),
        "-t", safeIdentifier(featureType, "exon"),
        "-g", safeIdentifier(attributeType, "gene_id")
      )
      if (pairedEnd) command.add("-p")
      command.add(alignmentFile.absolutePath)

      val started = System.nanoTime()
      val result = try {
        val process = ProcessBuilder(command).directory(runDir)
          .redirectError(errorFile).redirectOutput(File(runDir, "stdout.log")).start()
        val exitCode = process.waitFor()
        val counts = if (outputFile.exists()) outputFile.readText() else ""
        val summaryFile = File(runDir, "counts.txt.summary")
        val summary = if (summaryFile.exists()) summaryFile.readText() else ""
        val stderr = if (errorFile.exists()) errorFile.readText() else ""
        val ok = exitCode == 0 && counts.isNotBlank()
        mapOf(
          "ok" to ok, "engine" to "featureCounts", "version" to "2.0.6",
          "stdout" to counts, "summary" to summary, "stderr" to stderr,
          "exitCode" to exitCode, "elapsedMs" to (System.nanoTime() - started) / 1_000_000L,
          "threads" to safeThreads, "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to if (ok) null else "featureCounts failed or produced empty output"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false, "engine" to "featureCounts", "version" to "2.0.6",
          "stdout" to "", "summary" to "", "stderr" to (error.message ?: error.toString()),
          "exitCode" to -1, "elapsedMs" to (System.nanoTime() - started) / 1_000_000L,
          "threads" to safeThreads, "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to (error.message ?: error.toString())
        )
      }
      runDir.deleteRecursively()
      result
    }
  }
}
