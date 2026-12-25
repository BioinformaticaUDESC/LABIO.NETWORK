package expo.modules.labiobedtools

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioBedtoolsModule : Module() {
  private val binaryOperations = setOf("intersect", "coverage", "closest")
  private val unaryOperations = setOf("merge", "sort")

  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val file = File(context.applicationInfo.nativeLibraryDir, "libbedtools_exec.so")
    if (!file.exists()) throw IllegalStateException("BEDTools binary not found")
    return file
  }

  override fun definition() = ModuleDefinition {
    Name("LabioBedtools")

    AsyncFunction("runTask") { inputA: String, inputB: String, operation: String ->
      require(inputA.isNotBlank()) { "inputA is required" }
      val safeOperation = operation.trim().lowercase()
      require(safeOperation in binaryOperations || safeOperation in unaryOperations) {
        "Unsupported BEDTools operation: $operation"
      }
      if (safeOperation in binaryOperations) require(inputB.isNotBlank()) {
        "$safeOperation requires inputB"
      }
      require(inputA.toByteArray().size + inputB.toByteArray().size <= 24 * 1024 * 1024) {
        "BEDTools mobile input exceeds the 24 MB limit"
      }

      val appContext = context()
      val runDir = File(appContext.cacheDir, "labio-bedtools/${UUID.randomUUID()}")
      val fileA = File(runDir, "a.bed")
      val fileB = File(runDir, "b.bed")
      val outputFile = File(runDir, "output.bed")
      val errorFile = File(runDir, "bedtools.log")
      runDir.mkdirs()
      fileA.writeText(inputA.trimEnd() + "\n")
      if (inputB.isNotBlank()) fileB.writeText(inputB.trimEnd() + "\n")

      val command = mutableListOf(binary(appContext).absolutePath, safeOperation)
      if (safeOperation in binaryOperations) {
        command.addAll(listOf("-a", fileA.absolutePath, "-b", fileB.absolutePath))
      } else {
        command.addAll(listOf("-i", fileA.absolutePath))
      }

      val started = System.nanoTime()
      val result = try {
        val process = ProcessBuilder(command).directory(runDir)
          .redirectOutput(outputFile).redirectError(errorFile).start()
        val exitCode = process.waitFor()
        val stdout = if (outputFile.exists()) outputFile.readText() else ""
        val stderr = if (errorFile.exists()) errorFile.readText() else ""
        val ok = exitCode == 0
        mapOf(
          "ok" to ok, "engine" to "bedtools", "version" to "2.31.1",
          "operation" to safeOperation, "stdout" to stdout, "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to if (ok) null else "BEDTools failed with exit code $exitCode"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false, "engine" to "bedtools", "version" to "2.31.1",
          "operation" to safeOperation, "stdout" to "",
          "stderr" to (error.message ?: error.toString()), "exitCode" to -1,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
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
