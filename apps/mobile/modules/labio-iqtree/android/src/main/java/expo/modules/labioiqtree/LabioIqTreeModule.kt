package expo.modules.labioiqtree

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioIqTreeModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val executable=File(context.applicationInfo.nativeLibraryDir,"libiqtree2_exec.so")
    if(!executable.exists()) throw IllegalStateException("IQ-TREE2 binary not found")
    return executable
  }

  override fun definition()=ModuleDefinition {
    Name("LabioIqTree")

    AsyncFunction("runTask") { alignmentContent:String, threads:Int, dataType:String, requestedModel:String ->
      require(alignmentContent.isNotBlank()) { "Aligned FASTA content is required" }
      require(alignmentContent.toByteArray().size <= 2 * 1024 * 1024) {
        "IQ-TREE2 mobile input exceeds the 2 MB light-inference limit"
      }
      val sequenceCount=Regex("(?m)^\\s*>").findAll(alignmentContent).count()
      require(sequenceCount in 3..500) { "IQ-TREE2 mobile requires 3 to 500 aligned sequences" }
      val safeType=dataType.trim().lowercase()
      require(safeType == "dna" || safeType == "protein") { "dataType must be dna or protein" }
      val dnaModels=setOf("GTR+G","HKY+G","JC+G")
      val proteinModels=setOf("LG+G","JTT+G","WAG+G")
      val allowedModels=if(safeType == "protein") proteinModels else dnaModels
      val model=requestedModel.trim().uppercase()
      require(model in allowedModels) { "Model is not allowed for this data type" }

      val safeThreads=threads.coerceIn(1,2)
      val appContext=context()
      val runDir=File(appContext.cacheDir,"labio-iqtree/${UUID.randomUUID()}")
      val inputFile=File(runDir,"alignment.fa")
      val prefix=File(runDir,"result")
      val logFile=File(runDir,"iqtree.stderr.log")
      runDir.mkdirs()
      inputFile.writeText(alignmentContent.trimEnd()+"\n")
      val started=System.nanoTime()

      val result=try {
        val command=listOf(
          binary(appContext).absolutePath,
          "-s",inputFile.absolutePath,
          "-m",model,
          "-T",safeThreads.toString(),
          "--fast",
          "-pre",prefix.absolutePath,
          "-redo",
          "-quiet"
        )
        val process=ProcessBuilder(command).directory(runDir)
          .redirectOutput(ProcessBuilder.Redirect.appendTo(logFile))
          .redirectError(ProcessBuilder.Redirect.appendTo(logFile))
          .start()
        val exitCode=process.waitFor()
        val treeFile=File(runDir,"result.treefile")
        val reportFile=File(runDir,"result.iqtree")
        val tree=if(treeFile.exists()) treeFile.readText() else ""
        val report=if(reportFile.exists()) reportFile.readText() else ""
        val stderr=if(logFile.exists()) logFile.readText() else ""
        val ok=exitCode==0 && tree.isNotBlank()
        mapOf(
          "ok" to ok,"engine" to "iqtree2","version" to "2.4.0",
          "tree" to tree,"report" to report,"stderr" to stderr,
          "exitCode" to exitCode,"elapsedMs" to (System.nanoTime()-started)/1_000_000L,
          "threads" to safeThreads,"sequenceCount" to sequenceCount,"model" to model,
          "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
          "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
          "error" to if(ok) null else "IQ-TREE2 did not produce a phylogenetic tree"
        )
      } catch(error:Exception) {
        mapOf(
          "ok" to false,"engine" to "iqtree2","version" to "2.4.0",
          "tree" to "","report" to "","stderr" to (error.message ?: error.toString()),
          "exitCode" to -1,"elapsedMs" to (System.nanoTime()-started)/1_000_000L,
          "threads" to safeThreads,"sequenceCount" to sequenceCount,"model" to model,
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
