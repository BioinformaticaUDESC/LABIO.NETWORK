package expo.modules.labiomuscle

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import org.json.JSONObject

class LabioMuscleModule : Module() {

  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val executable=File(
      context.applicationInfo.nativeLibraryDir,
      "libmuscle_exec.so"
    )
    if(!executable.exists()){
      throw IllegalStateException(
        "MUSCLE binary not found: ${executable.absolutePath}"
      )
    }
    return executable
  }

  private fun deviceInfo():String = "${Build.MANUFACTURER} ${Build.MODEL}"

  override fun definition()=ModuleDefinition {
    Name("LabioMuscle")

    AsyncFunction("version") {
      mapOf(
        "ok" to true,
        "engine" to "muscle",
        "version" to "5.3",
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to deviceInfo(),
        "binary" to binary(context()).absolutePath
      )
    }

    AsyncFunction("runTask") { inputContent:String, optionsJson:String ->
      if(inputContent.isBlank()){
        throw IllegalArgumentException("inputContent is required")
      }
      if(inputContent.toByteArray().size > 8 * 1024 * 1024){
        throw IllegalArgumentException("MUSCLE mobile input exceeds the 8 MB limit")
      }

      val sequenceCount=Regex("(?m)^\\s*>").findAll(inputContent).count()
      if(sequenceCount < 2){
        throw IllegalArgumentException("MUSCLE requires at least two FASTA sequences")
      }

      val context=context()
      val executable=binary(context)
      val options=JSONObject(optionsJson)
      val safeThreads=options.optInt("threads",1).coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val requestedMode=options.optString("mode","align").lowercase()
      val mode=if(requestedMode=="super5") "super5" else "align"
      val runDir=File(context.cacheDir,"labio-muscle/${UUID.randomUUID()}")
      val inputFile=File(runDir,"input.fa")
      val outputFile=File(runDir,"aligned.fa")
      val logFile=File(runDir,"muscle.log")

      runDir.mkdirs()
      inputFile.writeText(inputContent.trimEnd()+"\n")
      val started=System.nanoTime()

      val result=try {
        val processBuilder=ProcessBuilder(
          executable.absolutePath,
          "-$mode",
          inputFile.absolutePath,
          "-output",
          outputFile.absolutePath,
          "-threads",
          safeThreads.toString()
        )
          .directory(runDir)
          .redirectOutput(ProcessBuilder.Redirect.appendTo(logFile))
          .redirectError(ProcessBuilder.Redirect.appendTo(logFile))

        processBuilder.environment()["LANG"]="C"
        processBuilder.environment()["OMP_NUM_THREADS"]=safeThreads.toString()

        val process=processBuilder.start()
        val exitCode=process.waitFor()
        val stdout=if(outputFile.exists()) outputFile.readText() else ""
        val stderr=if(logFile.exists()) logFile.readText() else ""
        val elapsedMs=(System.nanoTime()-started)/1_000_000L

        if(exitCode != 0 || stdout.isBlank()){
          mapOf(
            "ok" to false,
            "engine" to "muscle",
            "version" to "5.3",
            "mode" to mode,
            "stdout" to stdout,
            "stderr" to stderr,
            "exitCode" to exitCode,
            "elapsedMs" to elapsedMs,
            "threads" to safeThreads,
            "sequenceCount" to sequenceCount,
            "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
            "device" to deviceInfo(),
            "error" to if(exitCode != 0)
              "MUSCLE failed with exit code $exitCode"
            else "MUSCLE produced an empty alignment"
          )
        } else {
          mapOf(
            "ok" to true,
            "engine" to "muscle",
            "version" to "5.3",
            "mode" to mode,
            "stdout" to stdout,
            "stderr" to stderr,
            "exitCode" to exitCode,
            "elapsedMs" to elapsedMs,
            "threads" to safeThreads,
            "sequenceCount" to sequenceCount,
            "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
            "device" to deviceInfo()
          )
        }
      } catch(e:Exception){
        mapOf(
          "ok" to false,
          "engine" to "muscle",
          "version" to "5.3",
          "mode" to mode,
          "stdout" to "",
          "stderr" to (e.message ?: e.toString()),
          "exitCode" to -1,
          "elapsedMs" to ((System.nanoTime()-started)/1_000_000L),
          "threads" to safeThreads,
          "sequenceCount" to sequenceCount,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "error" to (e.message ?: e.toString())
        )
      }

      runDir.deleteRecursively()
      result
    }
  }
}
