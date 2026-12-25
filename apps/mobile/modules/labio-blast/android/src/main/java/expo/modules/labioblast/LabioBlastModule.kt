package expo.modules.labioblast

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioBlastModule : Module() {

  private fun context(): Context {
    return appContext.reactContext
      ?: throw IllegalStateException(
        "React context is not available"
      )
  }

  private val supportedPrograms = setOf(
    "blastn", "blastp", "blastx", "tblastn", "tblastx",
    "psiblast", "rpsblast", "rpstblastn"
  )

  private fun blastBinary(context: Context, program: String = "blastn"): File {
    val safeProgram = program.lowercase()
    require(safeProgram in supportedPrograms) { "Unsupported BLAST program: $program" }
    val binary = File(
      context.applicationInfo.nativeLibraryDir,
      "lib${safeProgram}_exec.so"
    )

    if (!binary.exists()) {
      throw IllegalStateException(
        "BLAST+ binary not found: ${binary.absolutePath}"
      )
    }

    return binary
  }

  private fun ensureTinySubject(context: Context, program: String): File {
    val proteinTarget = program in setOf("blastp", "blastx", "psiblast", "rpsblast")
    val assetName = if (proteinTarget) "tinydb-protein.fa" else "tinydb-nucleotide.fa"
    val target = File(context.filesDir, "labio-blast/$assetName")
    target.parentFile?.mkdirs()
    if (!target.exists()) {
      context.assets.open("labio-blast/$assetName").use { input ->
        target.outputStream().use { output -> input.copyTo(output) }
      }
    }
    return target
  }

  private fun ensureTinyDb(context: Context): String {
    val dir = File(
      context.filesDir,
      "labio-blast/db/tinydb"
    )

    dir.mkdirs()

    val extensions = listOf(
      "nhr",
      "nin",
      "nsq",
      "njs",
      "nog",
      "nsd",
      "nsi"
    )

    for (ext in extensions) {
      val target = File(
        dir,
        "tinydb.$ext"
      )

      if (!target.exists()) {
        context.assets.open(
          "labio-blast/tinydb.$ext"
        ).use { input ->

          target.outputStream().use { output ->
            input.copyTo(output)
          }
        }
      }
    }

    return File(
      dir,
      "tinydb"
    ).absolutePath
  }

  override fun definition() = ModuleDefinition {

    Name("LabioBlast")

    AsyncFunction("version") {
      val context = context()
      val binary = blastBinary(context)

      try {
        val process = ProcessBuilder(
          binary.absolutePath,
          "-version"
        )
          .redirectErrorStream(true)
          .start()

        val output =
          process.inputStream
            .bufferedReader()
            .readText()
            .trim()

        val exitCode =
          process.waitFor()

        mapOf(
          "ok" to (exitCode == 0),
          "engine" to "blastn",
          "version" to output,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to
            "${Build.MANUFACTURER} ${Build.MODEL}",
          "binary" to binary.absolutePath
        )

      } catch (e: Exception) {
        mapOf(
          "ok" to false,
          "engine" to "blastn",
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to
            "${Build.MANUFACTURER} ${Build.MODEL}",
          "binary" to binary.absolutePath,
          "error" to
            (e.message ?: e.toString())
        )
      }

    }

    AsyncFunction("runBlastnTask") {
        queryContent: String,
        database: String,
        task: String,
        outfmt: String,
        evalue: Double,
        threads: Int ->

      val context = context()
      val binary = blastBinary(context)

      if (queryContent.isBlank()) {
        throw IllegalArgumentException(
          "queryContent is required"
        )
      }

      val safeThreads = threads.coerceIn(1, Runtime.getRuntime().availableProcessors().coerceAtLeast(1))

      val databasePrefix =
        when (database.lowercase()) {
          "tinydb" ->
            ensureTinyDb(context)

          else ->
            throw IllegalArgumentException(
              "Database not bundled yet: $database"
            )
        }

      val runDir = File(
        context.cacheDir,
        "labio-blast/${UUID.randomUUID()}"
      )

      runDir.mkdirs()

      val queryFile =
        File(runDir, "query.fa")

      val resultFile =
        File(runDir, "blast.tsv")

      val stdoutFile =
        File(runDir, "stdout.txt")

      val stderrFile =
        File(runDir, "stderr.txt")

      queryFile.writeText(
        queryContent
      )

      val command =
        mutableListOf(
          binary.absolutePath,
          "-query",
          queryFile.absolutePath,
          "-db",
          databasePrefix,
          "-task",
          task,
          "-evalue",
          evalue.toString(),
          "-outfmt",
          outfmt,
          "-num_threads",
          safeThreads.toString(),
          "-out",
          resultFile.absolutePath
        )

      val started =
        System.nanoTime()

      val result = try {
        val processBuilder = ProcessBuilder(command)
          .directory(runDir)
            .redirectOutput(stdoutFile)
            .redirectError(stderrFile)
        processBuilder.environment()["BLAST_USAGE_REPORT"] = "false"
        val process = processBuilder.start()

        val exitCode =
          process.waitFor()

        val elapsedMs =
          (System.nanoTime() - started) /
          1_000_000L

        val blastOutput =
          if (resultFile.exists())
            resultFile.readText()
          else
            ""

        val stdout =
          if (stdoutFile.exists())
            stdoutFile.readText()
          else
            ""

        val stderr =
          if (stderrFile.exists())
            stderrFile.readText()
          else
            ""

        mapOf(
          "ok" to (exitCode == 0),
          "engine" to "blastn",
          "stdout" to blastOutput,
          "processStdout" to stdout,
          "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to elapsedMs,
          "threads" to safeThreads,
          "database" to database,
          "task" to task,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to
            "${Build.MANUFACTURER} ${Build.MODEL}"
        )

      } catch (e: Exception) {
        mapOf(
          "ok" to false,
          "engine" to "blastn",
          "stdout" to "",
          "stderr" to
            (e.message ?: e.toString()),
          "exitCode" to -1,
          "elapsedMs" to
            ((System.nanoTime() - started) /
             1_000_000L),
          "threads" to safeThreads,
          "database" to database,
          "task" to task,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to
            "${Build.MANUFACTURER} ${Build.MODEL}"
        )
      }

      runDir.deleteRecursively()
      result
    }

    AsyncFunction("runBlastTask") {
        program: String,
        queryContent: String,
        database: String,
        task: String,
        outfmt: String,
        evalue: Double,
        threads: Int ->

      val normalizedProgram = program.lowercase()
      val context = context()
      val binary = blastBinary(context, normalizedProgram)
      require(queryContent.isNotBlank()) { "queryContent is required" }
      require(database.lowercase() == "tinydb") { "Database not bundled yet: $database" }

      val safeThreads = threads.coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val runDir = File(context.cacheDir, "labio-blast/${UUID.randomUUID()}")
      runDir.mkdirs()
      val queryFile = File(runDir, "query.fa")
      val resultFile = File(runDir, "blast.tsv")
      val stdoutFile = File(runDir, "stdout.txt")
      val stderrFile = File(runDir, "stderr.txt")
      queryFile.writeText(queryContent)

      val command = mutableListOf(
        binary.absolutePath,
        "-query", queryFile.absolutePath,
        "-subject", ensureTinySubject(context, normalizedProgram).absolutePath,
        "-evalue", evalue.toString(),
        "-outfmt", outfmt,
        "-num_threads", safeThreads.toString(),
        "-out", resultFile.absolutePath
      )
      if (task.isNotBlank()) command.addAll(listOf("-task", task))

      val started = System.nanoTime()
      val result = try {
        val processBuilder = ProcessBuilder(command)
          .directory(runDir)
          .redirectOutput(stdoutFile)
          .redirectError(stderrFile)
        processBuilder.environment()["BLAST_USAGE_REPORT"] = "false"
        val process = processBuilder.start()
        val exitCode = process.waitFor()
        mapOf(
          "ok" to (exitCode == 0),
          "engine" to normalizedProgram,
          "stdout" to if (resultFile.exists()) resultFile.readText() else "",
          "processStdout" to if (stdoutFile.exists()) stdoutFile.readText() else "",
          "stderr" to if (stderrFile.exists()) stderrFile.readText() else "",
          "exitCode" to exitCode,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "threads" to safeThreads,
          "database" to database,
          "task" to task,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
        )
      } catch (e: Exception) {
        mapOf(
          "ok" to false,
          "engine" to normalizedProgram,
          "stdout" to "",
          "stderr" to (e.message ?: e.toString()),
          "exitCode" to -1,
          "elapsedMs" to ((System.nanoTime() - started) / 1_000_000L),
          "threads" to safeThreads,
          "database" to database,
          "task" to task,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
        )
      }
      runDir.deleteRecursively()
      result
    }
  }
}
