package expo.modules.labioopenbabel

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioOpenBabelModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun binary(context:Context):File {
    val file=File(context.applicationInfo.nativeLibraryDir,"libobabel_exec.so")
    if(!file.exists()) throw IllegalStateException("Open Babel binary not found")
    return file
  }

  private fun runtime(context:Context):Pair<File,File>{
    val root=File(context.filesDir,"labio-openbabel")
    val plugins=File(root,"plugins")
    val data=File(root,"data")
    plugins.mkdirs()
    data.mkdirs()

    fun copyAssets(path:String,target:File){
      for(name in context.assets.list(path).orEmpty()){
        val childPath="$path/$name"
        val children=context.assets.list(childPath).orEmpty()
        if(children.isNotEmpty()){
          copyAssets(childPath,File(target,name))
        }else{
          target.mkdirs()
          val output=File(target,name)
          if(name.endsWith(".so")) continue
          context.assets.open(childPath).use { input ->
            output.outputStream().use { input.copyTo(it) }
          }
          if(name.endsWith(".so")) output.setExecutable(true,false)
        }
      }
    }

    copyAssets("labio-openbabel/plugins",plugins)
    plugins.listFiles()
      ?.filter { it.name.endsWith(".so") }
      ?.forEach { it.delete() }
    copyAssets("labio-openbabel/data",data)
    return Pair(plugins,data)
  }

  private fun process(context:Context,args:List<String>):Triple<Int,String,String>{
    val (plugins,data)=runtime(context)
    val builder=ProcessBuilder(listOf(binary(context).absolutePath)+args)
    val nativeLibraries=context.applicationInfo.nativeLibraryDir
    val inheritedLibraryPath=builder.environment()["LD_LIBRARY_PATH"]
    builder.environment()["LD_LIBRARY_PATH"]=listOfNotNull(
      nativeLibraries,
      inheritedLibraryPath?.takeIf { it.isNotBlank() }
    ).joinToString(":")
    builder.environment()["BABEL_LIBDIR"]=plugins.absolutePath
    builder.environment()["BABEL_DATADIR"]=data.absolutePath
    val process=builder.start()
    val stdout=process.inputStream.bufferedReader().readText()
    val stderr=process.errorStream.bufferedReader().readText()
    return Triple(process.waitFor(),stdout,stderr)
  }

  override fun definition()=ModuleDefinition {
    Name("LabioOpenBabel")

    AsyncFunction("version") {
      val context=context()
      val (code,stdout,stderr)=process(context,listOf("-V"))
      mapOf(
        "ok" to (code==0), "engine" to "openbabel",
        "version" to (stdout+stderr).trim(), "exitCode" to code,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
      )
    }

    AsyncFunction("runTask") {
        inputContent:String,
        inputFormat:String,
        outputFormat:String,
        addHydrogens:Boolean,
        generate3d:Boolean ->
      if(inputContent.isBlank()) throw IllegalArgumentException("inputContent is required")
      val context=context()
      val work=File(context.cacheDir,"labio-openbabel/${UUID.randomUUID()}")
      work.mkdirs()
      val input=File(work,"input.${inputFormat.lowercase()}")
      val output=File(work,"output.${outputFormat.lowercase()}")
      input.writeText(inputContent)
      val args=mutableListOf(
        "-i${inputFormat.lowercase()}",input.absolutePath,
        "-o${outputFormat.lowercase()}","-O",output.absolutePath
      )
      if(addHydrogens) args.add("-h")
      if(generate3d) args.add("--gen3d")
      val started=System.currentTimeMillis()
      val (code,stdout,stderr)=process(context,args)
      val result=if(output.exists()) output.readText() else ""
      val response=mapOf(
        "ok" to (code==0 && result.isNotBlank()),
        "engine" to "openbabel", "exitCode" to code,
        "elapsedMs" to (System.currentTimeMillis()-started),
        "inputFormat" to inputFormat.lowercase(),
        "outputFormat" to outputFormat.lowercase(),
        "stdout" to stdout, "stderr" to stderr,
        "output" to result, "threads" to 1,
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}"
      )
      work.deleteRecursively()
      response
    }
  }
}
