package expo.modules.labiogromacs

import android.content.Context
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioGromacsModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val file=File(context.applicationInfo.nativeLibraryDir,"libgmx_exec.so")
    if(!file.exists()) throw IllegalStateException("GROMACS binary not found")
    return file
  }

  private fun process(
    context:Context,
    args:List<String>,
    workDir:File,
    threads:Int
  ):Triple<Int,String,String>{
    val nativeLibraries=context.applicationInfo.nativeLibraryDir
    val builder=ProcessBuilder(listOf(binary(context).absolutePath)+args)
      .directory(workDir)
    builder.environment()["LD_LIBRARY_PATH"]=nativeLibraries
    builder.environment()["OMP_NUM_THREADS"]=threads.toString()
    builder.environment()["GMX_MAXBACKUP"]="-1"
    builder.redirectErrorStream(true)
    val process=builder.start()
    val output=process.inputStream.bufferedReader().readText()
    return Triple(process.waitFor(),output,"")
  }

  override fun definition()=ModuleDefinition {
    Name("LabioGromacs")

    AsyncFunction("version") {
      val context=context()
      val work=File(context.cacheDir,"labio-gromacs/version").apply { mkdirs() }
      val (code,stdout,stderr)=process(context,listOf("--version"),work,1)
      val result=mapOf(
        "ok" to (code==0), "engine" to "gromacs",
        "version" to (stdout+stderr).trim(), "exitCode" to code,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
      )
      work.deleteRecursively()
      result
    }

    AsyncFunction("runTask") { tprBase64:String, requestedThreads:Int, maxSteps:Int ->
      if(tprBase64.isBlank()) throw IllegalArgumentException("tprBase64 is required")
      val context=context()
      val threads=requestedThreads.coerceAtLeast(1)
      val work=File(context.cacheDir,"labio-gromacs/${UUID.randomUUID()}")
        .apply { mkdirs() }
      val input=File(work,"input.tpr")
      input.writeBytes(Base64.decode(tprBase64,Base64.DEFAULT))
      val args=mutableListOf(
        "mdrun","-s",input.absolutePath,"-deffnm",File(work,"result").absolutePath,
        "-ntomp",threads.toString(),"-pin","off"
      )
      if(maxSteps>0) args.addAll(listOf("-nsteps",maxSteps.toString()))
      val started=System.currentTimeMillis()
      val (code,stdout,stderr)=process(context,args,work,threads)
      val log=File(work,"result.log").takeIf { it.exists() }?.readText().orEmpty()
      val finalGro=File(work,"result.gro").takeIf { it.exists() }?.readText().orEmpty()
      val response=mapOf(
        "ok" to (code==0), "engine" to "gromacs", "exitCode" to code,
        "elapsedMs" to (System.currentTimeMillis()-started),
        "stdout" to stdout, "stderr" to stderr, "log" to log,
        "output" to finalGro, "threads" to threads,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
      )
      work.deleteRecursively()
      response
    }
  }
}
