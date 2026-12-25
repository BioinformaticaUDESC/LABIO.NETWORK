package expo.modules.labiomafft

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import org.json.JSONObject

class LabioMafftModule : Module() {

  private fun context():Context {
    return appContext.reactContext
      ?: throw IllegalStateException(
        "React context is not available"
      )
  }

  private fun binary(context:Context):File {
    val executable=File(
      context.applicationInfo.nativeLibraryDir,
      "libmafft_exec.so"
    )

    if(!executable.exists()){
      throw IllegalStateException(
        "MAFFT binary not found: ${executable.absolutePath}"
      )
    }

    return executable
  }

  private fun deviceInfo():String =
    "${Build.MANUFACTURER} ${Build.MODEL}"

  override fun definition()=ModuleDefinition {

    Name("LabioMafft")

    AsyncFunction("version") {
      val executable=binary(context())

      mapOf(
        "ok" to true,
        "engine" to "mafft",
        "version" to "7.525",
        "strategy" to "FFT-NS-2",
        "architecture" to
          Build.SUPPORTED_ABIS.joinToString(","),
        "device" to deviceInfo(),
        "binary" to executable.absolutePath
      )
    }

    AsyncFunction("runTask") {
        inputContent:String,
        optionsJson:String ->

      if(inputContent.isBlank()){
        throw IllegalArgumentException(
          "inputContent is required"
        )
      }

      if(inputContent.toByteArray().size > 8 * 1024 * 1024){
        throw IllegalArgumentException(
          "MAFFT mobile input exceeds the 8 MB limit"
        )
      }

      val sequenceCount=Regex(
        "(?m)^\\s*>"
      ).findAll(inputContent).count()

      if(sequenceCount < 2){
        throw IllegalArgumentException(
          "MAFFT requires at least two FASTA sequences"
        )
      }

      val context=context()
      val executable=binary(context)
      val options=JSONObject(optionsJson)
      val safeThreads=options.optInt("threads",1).coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val runDir=File(
        context.cacheDir,
        "labio-mafft/${UUID.randomUUID()}"
      )
      val inputFile=File(runDir,"input.fa")
      val outputFile=File(runDir,"aligned.fa")
      val errorFile=File(runDir,"mafft.log")

      runDir.mkdirs()
      inputFile.writeText(
        inputContent.trimEnd()+"\n\n"
      )

      val started=System.nanoTime()

      val result=try {
        val processBuilder=ProcessBuilder(
          executable.absolutePath,
          "-q",
          "0",
          "-E",
          "2",
          "-V",
          "-1.53",
          "-s",
          "0.0",
          "-W",
          "6",
          "-O",
          "-C",
          "$safeThreads-$safeThreads",
          "-b",
          "62",
          "-g",
          "0",
          "-f",
          "-1.53",
          "-Q",
          "100.0",
          "-h",
          "0",
          "-F",
          "-X",
          "0.1",
          "-x",
          "100"
        )
          .directory(runDir)
          .redirectInput(inputFile)
          .redirectOutput(outputFile)
          .redirectError(errorFile)

        processBuilder.environment()["LANG"]="C"
        processBuilder.environment()["OMP_NUM_THREADS"]=
          safeThreads.toString()

        val process=processBuilder.start()
        val exitCode=process.waitFor()
        val stdout=
          if(outputFile.exists()) outputFile.readText()
          else ""
        val stderr=
          if(errorFile.exists()) errorFile.readText()
          else ""
        val elapsedMs=(System.nanoTime()-started)/1_000_000L

        if(exitCode != 0){
          mapOf(
            "ok" to false,
            "engine" to "mafft",
            "version" to "7.525",
            "strategy" to "FFT-NS-2",
            "stdout" to stdout,
            "stderr" to stderr,
            "exitCode" to exitCode,
            "elapsedMs" to elapsedMs,
            "threads" to safeThreads,
            "sequenceCount" to sequenceCount,
            "architecture" to
              Build.SUPPORTED_ABIS.joinToString(","),
            "device" to deviceInfo(),
            "error" to "MAFFT failed with exit code $exitCode"
          )
        } else if(stdout.isBlank()){
          mapOf(
            "ok" to false,
            "engine" to "mafft",
            "version" to "7.525",
            "strategy" to "FFT-NS-2",
            "stdout" to "",
            "stderr" to stderr,
            "exitCode" to exitCode,
            "elapsedMs" to elapsedMs,
            "threads" to safeThreads,
            "sequenceCount" to sequenceCount,
            "architecture" to
              Build.SUPPORTED_ABIS.joinToString(","),
            "device" to deviceInfo(),
            "error" to "MAFFT produced an empty alignment"
          )
        } else {
          mapOf(
            "ok" to true,
            "engine" to "mafft",
            "version" to "7.525",
            "strategy" to "FFT-NS-2",
            "stdout" to stdout,
            "stderr" to stderr,
            "exitCode" to exitCode,
            "elapsedMs" to elapsedMs,
            "threads" to safeThreads,
            "sequenceCount" to sequenceCount,
            "architecture" to
              Build.SUPPORTED_ABIS.joinToString(","),
            "device" to deviceInfo()
          )
        }
      } catch(e:Exception){
        mapOf(
          "ok" to false,
          "engine" to "mafft",
          "version" to "7.525",
          "strategy" to "FFT-NS-2",
          "stdout" to "",
          "stderr" to (e.message ?: e.toString()),
          "exitCode" to -1,
          "elapsedMs" to
            ((System.nanoTime()-started)/1_000_000L),
          "threads" to safeThreads,
          "sequenceCount" to sequenceCount,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "error" to (e.message ?: e.toString())
        )
      }

      runDir.deleteRecursively()
      result
    }
  }
}
