package expo.modules.labiofastp

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class LabioFastpModule : Module() {

  companion object {
    init {
      System.loadLibrary("labio_fastp")
    }
  }

  private external fun nativeVersion(): String

  private external fun nativeRunFastpTask(
    input1: String,
    input2: String,
    output1: String,
    output2: String,
    json: String,
    html: String,
    threads: Int
  ): String

  override fun definition() = ModuleDefinition {

    Name("LabioFastp")

    AsyncFunction("version") {
      mapOf(
        "ok" to true,
        "engine" to "fastp",
        "architecture" to Build.SUPPORTED_ABIS.joinToString(","),
        "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
        "message" to nativeVersion()
      )
    }

    AsyncFunction("runFastpTask") {
        input1: String,
        input2: String?,
        output1: String,
        output2: String?,
        json: String,
        html: String?,
        threads: Int ->

      val raw = nativeRunFastpTask(
        input1,
        input2 ?: "",
        output1,
        output2 ?: "",
        json,
        html ?: "",
        threads
      )

      val parsed = JSONObject(raw)

      val result = mutableMapOf<String, Any?>()

      val keys = parsed.keys()

      while (keys.hasNext()) {
        val key = keys.next()
        result[key] = parsed.opt(key)
      }

      result["architecture"] =
        Build.SUPPORTED_ABIS.joinToString(",")

      result["device"] =
        "${Build.MANUFACTURER} ${Build.MODEL}"

      result
    }
  }
}
