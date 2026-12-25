package expo.modules.labiobcftools

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioBcftoolsModule : Module() {
  private fun context(): Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context: Context): File {
    val file = File(context.applicationInfo.nativeLibraryDir, "libbcftools_exec.so")
    if (!file.exists()) throw IllegalStateException("bcftools binary not found")
    return file
  }

  override fun definition() = ModuleDefinition {
    Name("LabioBcftools")

    AsyncFunction("runTask") { inputContent: String, operation: String ->
      require(inputContent.isNotBlank()) { "inputContent is required" }
      require(inputContent.toByteArray().size <= 24 * 1024 * 1024) {
        "BCFtools mobile input exceeds the 24 MB limit"
      }
      val safeOperation = operation.trim().lowercase()
      require(safeOperation in setOf("view", "stats", "query")) {
        "Unsupported BCFtools operation: $operation"
      }
      val appContext = context()
      val runDir = File(appContext.cacheDir, "labio-bcftools/${UUID.randomUUID()}")
      val inputFile = File(runDir, "input.vcf")
      val outputFile = File(runDir, "output.txt")
      val errorFile = File(runDir, "bcftools.log")
      runDir.mkdirs()
      inputFile.writeText(inputContent.trimEnd() + "\n")
      val command = mutableListOf(binary(appContext).absolutePath, safeOperation)
      if (safeOperation == "query") {
        command.add("-f")
        command.add("%CHROM\t%POS\t%REF\t%ALT[\t%GT]\n")
      }
      command.add(inputFile.absolutePath)
      val started = System.nanoTime()
      val result = try {
        val process = ProcessBuilder(command).directory(runDir)
          .redirectOutput(outputFile).redirectError(errorFile).start()
        val exitCode = process.waitFor()
        val stdout = if (outputFile.exists()) outputFile.readText() else ""
        val stderr = if (errorFile.exists()) errorFile.readText() else ""
        val ok = exitCode == 0
        mapOf(
          "ok" to ok, "engine" to "bcftools", "version" to "1.22",
          "operation" to safeOperation, "stdout" to stdout, "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to if (ok) null else "BCFtools failed with exit code $exitCode"
        )
      } catch (error: Exception) {
        mapOf(
          "ok" to false, "engine" to "bcftools", "version" to "1.22",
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
