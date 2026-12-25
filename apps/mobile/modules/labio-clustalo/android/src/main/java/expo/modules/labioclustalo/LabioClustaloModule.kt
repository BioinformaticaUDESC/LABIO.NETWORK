package expo.modules.labioclustalo

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import org.json.JSONObject

class LabioClustaloModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val executable=File(context.applicationInfo.nativeLibraryDir,"libclustalo_exec.so")
    if(!executable.exists()) throw IllegalStateException("Clustal Omega binary not found")
    return executable
  }

  private fun deviceInfo():String = "${Build.MANUFACTURER} ${Build.MODEL}"

  override fun definition()=ModuleDefinition {
    Name("LabioClustalo")

    AsyncFunction("runTask") { inputContent:String, optionsJson:String ->
      if(inputContent.isBlank()) throw IllegalArgumentException("inputContent is required")
      if(inputContent.toByteArray().size > 8 * 1024 * 1024){
        throw IllegalArgumentException("Clustal Omega mobile input exceeds the 8 MB limit")
      }
      val sequenceCount=Regex("(?m)^\\s*>").findAll(inputContent).count()
      if(sequenceCount < 2) throw IllegalArgumentException("Clustal Omega requires at least two FASTA sequences")

      val context=context()
      val options=JSONObject(optionsJson)
      val safeThreads=options.optInt("threads",1).coerceIn(1,Runtime.getRuntime().availableProcessors().coerceAtLeast(1))
      val runDir=File(context.cacheDir,"labio-clustalo/${UUID.randomUUID()}")
      val inputFile=File(runDir,"input.fa")
      val outputFile=File(runDir,"aligned.fa")
      val logFile=File(runDir,"clustalo.log")
      runDir.mkdirs()
      inputFile.writeText(inputContent.trimEnd()+"\n")
      val started=System.nanoTime()

      val result=try {
        val process=ProcessBuilder(
          binary(context).absolutePath,
          "-i",inputFile.absolutePath,
          "-o",outputFile.absolutePath,
          "--threads=$safeThreads",
          "--outfmt=fasta",
          "--auto",
          "--force"
        ).directory(runDir)
          .redirectOutput(ProcessBuilder.Redirect.appendTo(logFile))
          .redirectError(ProcessBuilder.Redirect.appendTo(logFile))
          .start()
        val exitCode=process.waitFor()
        val stdout=if(outputFile.exists()) outputFile.readText() else ""
        val stderr=if(logFile.exists()) logFile.readText() else ""
        val elapsedMs=(System.nanoTime()-started)/1_000_000L
        val ok=exitCode==0 && stdout.isNotBlank()
        mapOf(
          "ok" to ok,"engine" to "clustalo","version" to "1.2.4",
          "stdout" to stdout,"stderr" to stderr,"exitCode" to exitCode,
          "elapsedMs" to elapsedMs,"threads" to safeThreads,
          "sequenceCount" to sequenceCount,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "error" to if(ok) null else "Clustal Omega did not produce an alignment"
        )
      } catch(e:Exception){
        mapOf(
          "ok" to false,"engine" to "clustalo","version" to "1.2.4",
          "stdout" to "","stderr" to (e.message ?: e.toString()),"exitCode" to -1,
          "elapsedMs" to ((System.nanoTime()-started)/1_000_000L),
          "threads" to safeThreads,"sequenceCount" to sequenceCount,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),"error" to (e.message ?: e.toString())
        )
      }
      runDir.deleteRecursively()
      result
    }
  }
}
