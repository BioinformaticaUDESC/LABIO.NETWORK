package expo.modules.labioseqkit

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioSeqKitModule : Module() {
  private val supportedOperations = setOf("stats", "seq", "fx2tab", "grep", "translate")

  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val executable = File(context.applicationInfo.nativeLibraryDir, "libseqkit_exec.so")
    if (!executable.exists()) throw IllegalStateException("SeqKit binary not found")
    return executable
  }

  private fun deviceInfo(): String = "${Build.MANUFACTURER} ${Build.MODEL}"

  private fun intOption(options: Map<String, Any?>, key: String): Int? =
    (options[key] as? Number)?.toInt()?.takeIf { it > 0 }

  override fun definition() = ModuleDefinition {
    Name("LabioSeqKit")

    AsyncFunction("version") {
      val process = ProcessBuilder(binary(context()).absolutePath, "version")
        .redirectErrorStream(true)
        .start()
      val output = process.inputStream.bufferedReader().readText().trim()
      val exitCode = process.waitFor()
      mapOf(
        "ok" to (exitCode == 0), "engine" to "seqkit", "version" to output,
        "exitCode" to exitCode, "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to deviceInfo()
      )
    }

    AsyncFunction("runTask") { inputContent: String, operation: String, options: Map<String, Any?>, threads: Int ->
      require(inputContent.isNotBlank()) { "inputContent is required" }
      require(inputContent.toByteArray().size <= 24 * 1024 * 1024) { "SeqKit mobile input exceeds 24 MB" }
      val safeOperation = operation.lowercase()
      require(safeOperation in supportedOperations) { "Unsupported SeqKit operation: $operation" }

      val safeThreads = threads.coerceIn(1, Runtime.getRuntime().availableProcessors().coerceAtLeast(1))
      val appContext = context()
      val executable = binary(appContext)
      val runDir = File(appContext.cacheDir, "labio-seqkit/${UUID.randomUUID()}")
      val inputFile = File(runDir, "input.fasta")
      val outputFile = File(runDir, "output.txt")
      val errorFile = File(runDir, "seqkit.log")
      runDir.mkdirs()
      inputFile.writeText(inputContent.trimEnd() + "\n")

      val command = mutableListOf(executable.absolutePath, safeOperation, "--threads", safeThreads.toString())
      when (safeOperation) {
        "stats" -> command.addAll(listOf("--all", "--tabular"))
        "seq" -> {
          intOption(options, "minLength")?.let { command.addAll(listOf("--min-len", it.toString())) }
          intOption(options, "maxLength")?.let { command.addAll(listOf("--max-len", it.toString())) }
          if (options["reverse"] == true) command.add("--reverse")
          if (options["complement"] == true) command.add("--complement")
          if (options["removeGaps"] == true) command.add("--remove-gaps")
        }
        "fx2tab" -> command.addAll(listOf("--name", "--length", "--gc"))
        "grep" -> {
          val pattern = options["pattern"]?.toString()?.trim().orEmpty()
          require(pattern.isNotBlank() && pattern.length <= 200) { "SeqKit grep requires a short pattern" }
          command.addAll(listOf("--pattern", pattern))
        }
        "translate" -> {
          val code = intOption(options, "geneticCode")?.coerceIn(1, 33) ?: 1
          command.addAll(listOf("--transl-table", code.toString()))
        }
      }
      command.add(inputFile.absolutePath)

      val started = System.nanoTime()
      val result = try {
        val process = ProcessBuilder(command).directory(runDir)
          .redirectOutput(outputFile).redirectError(errorFile).start()
        val exitCode = process.waitFor()
        val stdout = if (outputFile.exists()) outputFile.readText() else ""
        val stderr = if (errorFile.exists()) errorFile.readText() else ""
        val ok = exitCode == 0 && stdout.isNotBlank()
        mapOf(
          "ok" to ok, "engine" to "seqkit", "version" to "2.13.0",
          "operation" to safeOperation, "stdout" to stdout, "stderr" to stderr,
          "exitCode" to exitCode, "elapsedMs" to (System.nanoTime() - started) / 1_000_000L,
          "threads" to safeThreads, "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(), "error" to if (ok) null else "SeqKit failed or produced empty output"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false, "engine" to "seqkit", "version" to "2.13.0",
          "operation" to safeOperation, "stdout" to "", "stderr" to (error.message ?: error.toString()),
          "exitCode" to -1, "elapsedMs" to (System.nanoTime() - started) / 1_000_000L,
          "threads" to safeThreads, "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(), "error" to (error.message ?: error.toString())
        )
      }
      runDir.deleteRecursively()
      result
    }
  }
}
