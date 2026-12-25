package expo.modules.labiofreesasa

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import org.json.JSONObject

class LabioFreeSasaModule : Module() {

  private fun context():Context {
    return appContext.reactContext
      ?: throw IllegalStateException(
        "React context is not available"
      )
  }

  private fun binary(context:Context):File {
    val executable=File(
      context.applicationInfo.nativeLibraryDir,
      "libfreesasa_exec.so"
    )

    if(!executable.exists()){
      throw IllegalStateException(
        "FreeSASA binary not found: ${executable.absolutePath}"
      )
    }

    return executable
  }

  private fun deviceInfo():String =
    "${Build.MANUFACTURER} ${Build.MODEL}"

  private fun numberFromOutput(
    output:String,
    label:String
  ):Double? {
    return Regex(
      "(?m)^${Regex.escape(label)}\\s*:\\s*([0-9]+(?:\\.[0-9]+)?)"
    ).find(output)?.groupValues?.getOrNull(1)?.toDoubleOrNull()
  }

  override fun definition()=ModuleDefinition {

    Name("LabioFreeSasa")

    AsyncFunction("version") {
      val executable=binary(context())

      mapOf(
        "ok" to true,
        "engine" to "freesasa",
        "version" to "2.1.3",
        "architecture" to
          Build.SUPPORTED_ABIS.joinToString(","),
        "device" to deviceInfo(),
        "binary" to executable.absolutePath
      )
    }

    AsyncFunction("runTask") {
        pdbContent:String,
        optionsJson:String ->

      if(pdbContent.isBlank()){
        throw IllegalArgumentException(
          "pdbContent is required"
        )
      }

      if(pdbContent.toByteArray().size > 12 * 1024 * 1024){
        throw IllegalArgumentException(
          "FreeSASA mobile input exceeds the 12 MB limit"
        )
      }

      val atomCount=Regex(
        "(?m)^(?:ATOM  |HETATM)"
      ).findAll(pdbContent).count()

      if(atomCount < 1){
        throw IllegalArgumentException(
          "FreeSASA requires PDB ATOM or HETATM records"
        )
      }

      val context=context()
      val executable=binary(context)
      val options=JSONObject(optionsJson)
      val safeThreads=options.optInt("threads",1).coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val algorithm=options.optString(
        "algorithm",
        "lee-richards"
      ).lowercase()
      val safeAlgorithm=
        if(algorithm == "shrake-rupley") "shrake-rupley"
        else "lee-richards"
      val safeProbeRadius=options.optDouble(
        "probeRadius",
        1.4
      ).coerceIn(0.1,10.0)
      val defaultResolution=
        if(safeAlgorithm == "shrake-rupley") 100
        else 20
      val safeResolution=options.optInt(
        "resolution",
        defaultResolution
      ).coerceIn(1,10000)
      val radii=options.optString("radii","protor").lowercase()
      val safeRadii=
        if(radii == "naccess") "naccess"
        else "protor"
      val includeHetatm=options.optBoolean("includeHetatm",false)
      val includeHydrogen=options.optBoolean("includeHydrogen",false)
      val runDir=File(
        context.cacheDir,
        "labio-freesasa/${UUID.randomUUID()}"
      )
      val inputFile=File(runDir,"input.pdb")
      val outputFile=File(runDir,"result.txt")
      val errorFile=File(runDir,"freesasa.log")

      runDir.mkdirs()
      inputFile.writeText(pdbContent.trimEnd()+"\n")

      val args=mutableListOf(
        executable.absolutePath,
        "-t",
        safeThreads.toString(),
        "-n",
        safeResolution.toString(),
        "--probe-radius=$safeProbeRadius",
        "--$safeAlgorithm",
        "--radii=$safeRadii",
        "--unknown=guess",
        "--format=log",
        "--format=rsa"
      )

      if(includeHetatm){
        args.add("--hetatm")
      }

      if(includeHydrogen){
        args.add("--hydrogen")
      }

      args.add(inputFile.absolutePath)

      val started=System.nanoTime()

      val result=try {
        val process=ProcessBuilder(args)
          .directory(runDir)
          .redirectOutput(outputFile)
          .redirectError(errorFile)
          .start()
        val exitCode=process.waitFor()
        val stdout=
          if(outputFile.exists()) outputFile.readText()
          else ""
        val stderr=
          if(errorFile.exists()) errorFile.readText()
          else ""
        val elapsedMs=(System.nanoTime()-started)/1_000_000L
        val common=mapOf(
          "engine" to "freesasa",
          "version" to "2.1.3",
          "stdout" to stdout,
          "stderr" to stderr,
          "exitCode" to exitCode,
          "elapsedMs" to elapsedMs,
          "threads" to safeThreads,
          "algorithm" to safeAlgorithm,
          "probeRadius" to safeProbeRadius,
          "resolution" to safeResolution,
          "totalArea" to numberFromOutput(stdout,"Total"),
          "apolarArea" to numberFromOutput(stdout,"Apolar"),
          "polarArea" to numberFromOutput(stdout,"Polar"),
          "atomCount" to atomCount,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo()
        )

        if(exitCode == 0 && stdout.isNotBlank()){
          common+mapOf("ok" to true)
        }else{
          common+mapOf(
            "ok" to false,
            "error" to if(stderr.isNotBlank())
              stderr
            else
              "FreeSASA failed with exit code $exitCode"
          )
        }
      } catch(e:Exception){
        mapOf(
          "ok" to false,
          "engine" to "freesasa",
          "version" to "2.1.3",
          "stdout" to "",
          "stderr" to (e.message ?: e.toString()),
          "exitCode" to -1,
          "elapsedMs" to
            ((System.nanoTime()-started)/1_000_000L),
          "threads" to safeThreads,
          "algorithm" to safeAlgorithm,
          "probeRadius" to safeProbeRadius,
          "resolution" to safeResolution,
          "atomCount" to atomCount,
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
