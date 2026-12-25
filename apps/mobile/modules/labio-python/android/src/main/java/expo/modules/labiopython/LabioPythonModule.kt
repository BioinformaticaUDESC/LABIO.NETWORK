package expo.modules.labiopython

import android.content.Context
import android.system.Os
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

class LabioPythonModule : Module() {
  private fun context():Context = appContext.reactContext
    ?: throw IllegalStateException("React context is not available")

  private fun python(context:Context):Python {
    if(!Python.isStarted()) Python.start(AndroidPlatform(context))
    return Python.getInstance()
  }

  private fun copyAssets(context:Context,path:String,target:File) {
    val children=context.assets.list(path).orEmpty()
    if(children.isEmpty()) {
      target.parentFile?.mkdirs()
      context.assets.open(path).use { input -> target.outputStream().use(input::copyTo) }
    } else {
      target.mkdirs()
      children.forEach { copyAssets(context,"$path/$it",File(target,it)) }
    }
  }

  private fun spadesRoot(context:Context):File {
    val root=File(context.filesDir,"labio-spades/root")
    val marker=File(root,".version-4.2.0-6")
    if(!marker.exists()) {
      root.deleteRecursively()
      copyAssets(context,"spades-root",root)
      marker.writeText("4.2.0-6")
    }
    val nativeDir=File(context.applicationInfo.nativeLibraryDir)
    val binDir=File(root,"bin").apply { mkdirs() }
    val names=listOf(
      "spades-core","spades-hammer","spades-ionhammer","spades-corrector-core",
      "spades-gbuilder","spades-gmapper","spades-gsimplifier",
      "spades-convert-bin-to-fasta","spades-gfa-split","spades-kmercount",
      "spades-read-filter","spades-kmer-estimating"
    )
    names.forEach { name ->
      val source=File(nativeDir,"lib${name.replace('-','_')}_exec.so")
      val destination=File(binDir,name)
      if(!source.exists()) throw IllegalStateException("SPAdes component missing: $name")
      if(destination.exists() || destination.isSymbolicLink()) destination.delete()
      Os.symlink(source.absolutePath,destination.absolutePath)
    }
    val bwa=File(binDir,"spades-bwa")
    if(bwa.exists() || bwa.isSymbolicLink()) bwa.delete()
    Os.symlink(File(nativeDir,"libspades_core_exec.so").absolutePath,bwa.absolutePath)
    return root
  }

  private fun File.isSymbolicLink():Boolean = try {
    canonicalFile != absoluteFile
  } catch(_:Exception) { false }

  override fun definition()=ModuleDefinition {
    Name("LabioPython")

    AsyncFunction("runBiopythonTask") { operation:String, sequenceContent:String,
      requestedThreads:Int ->
      val context=context()
      val threads=requestedThreads.coerceAtLeast(1)
      System.setProperty("OMP_NUM_THREADS",threads.toString())
      python(context).getModule("labio_runtime")
        .callAttr("biopython_task",operation,sequenceContent).toString()
    }

    AsyncFunction("runSpadesTask") { reads1Content:String, reads2Content:String,
      requestedThreads:Int, mode:String, memoryGb:Int ->
      if(reads1Content.isBlank() || reads2Content.isBlank()) {
        throw IllegalArgumentException("SPAdes requires paired FASTQ reads")
      }
      val context=context()
      val threads=requestedThreads.coerceAtLeast(1)
      val work=File(context.cacheDir,"labio-spades/${UUID.randomUUID()}").apply { mkdirs() }
      val root=spadesRoot(context)
      val embeddedTest=reads1Content == "__LABIO_SPADES_EMBEDDED_TEST__" && reads2Content == reads1Content
      val reads1=if(embeddedTest) File(root,"share/spades/test_dataset/ecoli_1K_1.fq")
        else File(work,"reads_1.fastq").apply { writeText(reads1Content) }
      val reads2=if(embeddedTest) File(root,"share/spades/test_dataset/ecoli_1K_2.fq")
        else File(work,"reads_2.fastq").apply { writeText(reads2Content) }
      if(!reads1.isFile || !reads2.isFile) {
        throw IllegalStateException("SPAdes embedded test reads are missing")
      }
      val nativeDir=context.applicationInfo.nativeLibraryDir
      Os.setenv("LD_LIBRARY_PATH",nativeDir,true)
      Os.setenv("OMP_NUM_THREADS",threads.toString(),true)
      try {
        python(context).getModule("labio_runtime").callAttr(
          "spades_task",root.absolutePath,work.absolutePath,
          reads1.absolutePath,reads2.absolutePath,threads,mode,memoryGb.coerceAtLeast(1)
        ).toString()
      } finally {
        work.deleteRecursively()
      }
    }
  }
}
