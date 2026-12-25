package expo.modules.labiohyphy

import android.content.Context
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioHyphyModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val file=File(context.applicationInfo.nativeLibraryDir,"libhyphy_exec.so")
    if(!file.exists()) throw IllegalStateException("HyPhy binary not found")
    return file
  }

  private fun copyAssets(context:Context):File {
    val destination=File(context.filesDir,"labio-hyphy/res")
    val marker=File(destination,".version-2.5.74")
    if(marker.exists()) return destination
    destination.deleteRecursively()
    fun copy(path:String,target:File) {
      val children=context.assets.list(path).orEmpty()
      if(children.isEmpty()) {
        target.parentFile?.mkdirs()
        context.assets.open(path).use { input -> target.outputStream().use(input::copyTo) }
      } else {
        target.mkdirs()
        children.forEach { copy("$path/$it",File(target,it)) }
      }
    }
    copy("hyphy-res",destination)
    marker.writeText("2.5.74")
    return destination
  }

  private fun process(context:Context,args:List<String>,work:File,threads:Int):Triple<Int,String,String> {
    val nativeLibraries=context.applicationInfo.nativeLibraryDir
    val builder=ProcessBuilder(listOf(binary(context).absolutePath)+args).directory(work)
    builder.environment()["LD_LIBRARY_PATH"]=nativeLibraries
    builder.environment()["OMP_NUM_THREADS"]=threads.toString()
    builder.redirectErrorStream(true)
    val process=builder.start()
    val output=process.inputStream.bufferedReader().readText()
    return Triple(process.waitFor(),output,File(work,"errors.log").takeIf { it.exists() }?.readText().orEmpty())
  }

  override fun definition()=ModuleDefinition {
    Name("LabioHyphy")

    AsyncFunction("version") {
      val context=context()
      val work=File(context.cacheDir,"labio-hyphy/version").apply { mkdirs() }
      val (code,stdout,stderr)=process(context,listOf("--help"),work,1)
      mapOf("ok" to (code==0),"engine" to "hyphy","version" to "HyPhy 2.5.74",
        "stdout" to stdout,"stderr" to stderr,"exitCode" to code,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","))
    }

    AsyncFunction("runTask") { analysis:String, alignmentBase64:String, tree:String,
      scriptBase64:String, requestedThreads:Int ->
      val context=context()
      val threads=requestedThreads.coerceAtLeast(1)
      val work=File(context.cacheDir,"labio-hyphy/${UUID.randomUUID()}").apply { mkdirs() }
      val library=copyAssets(context)
      val outputFile=File(work,"result.json")
      val args=mutableListOf("CPU=$threads","LIBPATH=${library.absolutePath}","BASEPATH=${work.absolutePath}")
      if(scriptBase64.isNotBlank()) {
        val script=File(work,"analysis.bf")
        script.writeBytes(Base64.decode(scriptBase64,Base64.DEFAULT))
        args.add(script.absolutePath)
      } else {
        if(analysis.isBlank()) throw IllegalArgumentException("analysis or scriptBase64 is required")
        if(alignmentBase64.isBlank()) throw IllegalArgumentException("alignmentBase64 is required")
        val alignment=File(work,"alignment.fasta")
        alignment.writeBytes(Base64.decode(alignmentBase64,Base64.DEFAULT))
        args.addAll(listOf(analysis,"--alignment",alignment.absolutePath))
        if(tree.isNotBlank()) {
          val treeFile=File(work,"tree.nwk").apply { writeText(tree) }
          args.addAll(listOf("--tree",treeFile.absolutePath))
        }
        args.addAll(listOf("--output",outputFile.absolutePath))
      }
      val started=System.currentTimeMillis()
      val (code,stdout,stderr)=process(context,args,work,threads)
      val result=mapOf("ok" to (code==0),"engine" to "hyphy","exitCode" to code,
        "elapsedMs" to (System.currentTimeMillis()-started),"stdout" to stdout,
        "stderr" to stderr,"output" to outputFile.takeIf { it.exists() }?.readText().orEmpty(),
        "threads" to threads,"architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}")
      work.deleteRecursively()
      result
    }
  }
}
