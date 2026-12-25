package expo.modules.labiosamtools

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioSamtoolsModule : Module() {
  private val supportedOperations = setOf("view", "flagstat", "stats", "depth")

  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val executable = File(context.applicationInfo.nativeLibraryDir, "libsamtools_exec.so")
    if (!executable.exists()) {
      throw IllegalStateException("samtools binary not found: ${executable.absolutePath}")
    }
    return executable
  }

  override fun definition() = ModuleDefinition {
    Name("LabioSamtools")

    AsyncFunction("runTask") { inputContent: String, operation: String, threads: Int ->
      require(inputContent.isNotBlank()) { "inputContent is required" }
      require(inputContent.toByteArray().size <= 24 * 1024 * 1024) {
        "samtools mobile input exceeds the 24 MB limit"
      }

      val safeOperation = operation.trim().lowercase()
      require(safeOperation in supportedOperations) {
        "Unsupported samtools operation: $operation"
      }
      val safeThreads = threads.coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val appContext = context()
      val executable = binary(appContext)
      val runDir = File(appContext.cacheDir, "labio-samtools/${UUID.randomUUID()}")
      val inputFile = File(runDir, "input.sam")
      val outputFile = File(runDir, "output.txt")
      val errorFile = File(runDir, "samtools.log")
      runDir.mkdirs()
      inputFile.writeText(inputContent.trimEnd() + "\n")

      val command = mutableListOf(executable.absolutePath, safeOperation)
      if (safeOperation != "depth") {
        command.add("-@")
        command.add(safeThreads.toString())
      }
      if (safeOperation == "view") command.add("-h")
      command.add(inputFile.absolutePath)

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
        val ok = exitCode == 0

        mapOf(
          "ok" to ok,
          "engine" to "samtools",
          "version" to "1.22.1",
          "operation" to safeOperation,
          "stdout" to stdout,
          "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to elapsedMs,
          "threads" to safeThreads,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to if (ok) null else "samtools failed with exit code $exitCode"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false,
          "engine" to "samtools",
          "version" to "1.22.1",
          "operation" to safeOperation,
          "stdout" to "",
          "stderr" to (error.message ?: error.toString()),
          "exitCode" to -1,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "threads" to safeThreads,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to (error.message ?: error.toString())
        )
      }
      runDir.deleteRecursively()
      result
    }
  }
}
