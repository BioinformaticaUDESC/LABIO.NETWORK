package expo.modules.labiommseqs

import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import org.json.JSONObject

class LabioMmseqsModule : Module() {

  private fun context():Context {
    return appContext.reactContext
      ?: throw IllegalStateException(
        "React context is not available"
      )
  }

  private fun binary(context:Context):File {
    val executable=File(
      context.applicationInfo.nativeLibraryDir,
      "libmmseqs_exec.so"
    )

    if(!executable.exists()){
      throw IllegalStateException(
        "MMseqs2 binary not found: ${executable.absolutePath}"
      )
    }

    return executable
  }

  private fun deviceInfo():String =
    "${Build.MANUFACTURER} ${Build.MODEL}"

  override fun definition()=ModuleDefinition {

    Name("LabioMmseqs")

    AsyncFunction("version") {
      val executable=binary(context())

      try {
        val process=ProcessBuilder(
          executable.absolutePath,
          "version"
        )
          .redirectErrorStream(true)
          .start()

        val output=process.inputStream
          .bufferedReader()
          .readText()
          .trim()

        val exitCode=process.waitFor()

        mapOf(
          "ok" to (exitCode == 0),
          "engine" to "mmseqs2",
          "version" to output,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "binary" to executable.absolutePath
        )
      } catch(e:Exception){
        mapOf(
          "ok" to false,
          "engine" to "mmseqs2",
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo(),
          "binary" to executable.absolutePath,
          "error" to (e.message ?: e.toString())
        )
      }
    }

    AsyncFunction("runEasySearchTask") {
        queryContent:String,
        targetContent:String,
        optionsJson:String ->

      if(queryContent.isBlank()){
        throw IllegalArgumentException(
          "queryContent is required"
        )
      }

      if(targetContent.isBlank()){
        throw IllegalArgumentException(
          "targetContent is required"
        )
      }

      val context=context()
      val executable=binary(context)
      val options=JSONObject(optionsJson)
      val safeThreads=options.optInt("threads",1).coerceIn(
        1,
        Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      )
      val safeSearchType=options.optInt("searchType",3).coerceIn(0,4)
      val safeSensitivity=options.optDouble("sensitivity",1.0).coerceIn(1.0,7.5)
      val safeKmerLength=options.optInt("kmerLength",8).coerceIn(4,15)
      val safeMaxSeqs=options.optInt("maxSeqs",50).coerceIn(1,10000)
      val splitMemoryLimit=options.optString("splitMemoryLimit","512M")
      val safeSplitMemoryLimit=
        if(splitMemoryLimit.matches(Regex("^[1-9][0-9]*[BKMG]$")))
          splitMemoryLimit
        else
          "512M"
      val mask=options.optBoolean("mask",false)
      val safeMinUngappedScore=
        options.optInt("minUngappedScore",1).coerceIn(0,1000)
      val formatOutput=options.optString(
        "formatOutput",
        "query,target,pident,alnlen,mismatch,gapopen,qstart,qend,tstart,tend,evalue,bits"
      )
      val safeFormatOutput=
        if(formatOutput.matches(Regex("^[a-z0-9_,]+$")))
          formatOutput
        else
          "query,target,pident,alnlen,mismatch,gapopen,qstart,qend,tstart,tend,evalue,bits"

      if(safeSearchType == 2 || safeSearchType == 4){
        throw IllegalArgumentException(
          "Translated MMseqs2 searches are not supported on mobile yet"
        )
      }

      val databaseType=when(safeSearchType){
        1 -> "1"
        3 -> "2"
        else -> "0"
      }

      val runDir=File(
        context.cacheDir,
        "labio-mmseqs/${UUID.randomUUID()}"
      )
      val queryFile=File(runDir,"query.fa")
      val targetFile=File(runDir,"target.fa")
      val queryDb=File(runDir,"queryDB")
      val targetDb=File(runDir,"targetDB")
      val prefilterDb=File(runDir,"prefilterDB")
      val resultDb=File(runDir,"resultDB")
      val resultFile=File(runDir,"result.m8")

      runDir.mkdirs()
      queryFile.writeText(queryContent)
      targetFile.writeText(targetContent)

      val started=System.nanoTime()
      val processLog=StringBuilder()

      val result=try {
        fun runStep(name:String,args:List<String>){
          val stepOutput=File(runDir,"$name.log")
          val processBuilder=ProcessBuilder(
            listOf(executable.absolutePath)+args
          )
            .directory(runDir)
            .redirectErrorStream(true)
            .redirectOutput(stepOutput)

          processBuilder.environment()["OMP_NUM_THREADS"]=
            safeThreads.toString()

          val process=processBuilder.start()
          val exitCode=process.waitFor()
          val output=
            if(stepOutput.exists()) stepOutput.readText()
            else ""

          processLog
            .append("[$name]\n")
            .append(output)
            .append('\n')

          if(exitCode != 0){
            throw IllegalStateException(
              "$name failed with exit code $exitCode\n$output"
            )
          }
        }

        runStep(
          "createdb-query",
          listOf(
            "createdb",
            queryFile.absolutePath,
            queryDb.absolutePath,
            "--dbtype",
            databaseType,
            "--shuffle",
            "0",
            "--threads",
            safeThreads.toString()
          )
        )
        runStep(
          "createdb-target",
          listOf(
            "createdb",
            targetFile.absolutePath,
            targetDb.absolutePath,
            "--dbtype",
            databaseType,
            "--shuffle",
            "0",
            "--threads",
            safeThreads.toString()
          )
        )
        runStep(
          "prefilter",
          listOf(
            "prefilter",
            queryDb.absolutePath,
            targetDb.absolutePath,
            prefilterDb.absolutePath,
            "--threads",
            safeThreads.toString(),
            "-s",
            safeSensitivity.toString(),
            "-k",
            safeKmerLength.toString(),
            "--max-seqs",
            safeMaxSeqs.toString(),
            "--split-memory-limit",
            safeSplitMemoryLimit,
            "--mask",
            if(mask) "1" else "0",
            "--min-ungapped-score",
            safeMinUngappedScore.toString(),
            "--spaced-kmer-mode",
            "0"
          )
        )
        runStep(
          "align",
          listOf(
            "align",
            queryDb.absolutePath,
            targetDb.absolutePath,
            prefilterDb.absolutePath,
            resultDb.absolutePath,
            "--threads",
            safeThreads.toString()
          )
        )
        runStep(
          "convertalis",
          listOf(
            "convertalis",
            queryDb.absolutePath,
            targetDb.absolutePath,
            resultDb.absolutePath,
            resultFile.absolutePath,
            "--threads",
            safeThreads.toString(),
            "--format-output",
            safeFormatOutput
          )
        )

        val elapsedMs=(System.nanoTime()-started)/1_000_000L
        val output=
          if(resultFile.exists()) resultFile.readText()
          else ""

        mapOf(
          "ok" to true,
          "engine" to "mmseqs2",
          "stdout" to output,
          "processOutput" to processLog.toString(),
          "stderr" to "",
          "exitCode" to 0,
          "elapsedMs" to elapsedMs,
          "threads" to safeThreads,
          "searchType" to safeSearchType,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo()
        )
      } catch(e:Exception){
        val errorMessage=buildString {
          append(e.message ?: e.toString())

          if(processLog.isNotEmpty()){
            append("\n\n")
            append(processLog)
          }
        }

        mapOf(
          "ok" to false,
          "engine" to "mmseqs2",
          "stdout" to "",
          "processOutput" to processLog.toString(),
          "stderr" to errorMessage,
          "exitCode" to -1,
          "elapsedMs" to
            ((System.nanoTime()-started)/1_000_000L),
          "threads" to safeThreads,
          "searchType" to safeSearchType,
          "architecture" to
            Build.SUPPORTED_ABIS.joinToString(","),
          "device" to deviceInfo()
        )
      }

      runDir.deleteRecursively()
      result
    }
  }
}
