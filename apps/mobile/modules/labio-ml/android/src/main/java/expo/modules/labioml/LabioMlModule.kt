package expo.modules.labioml

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LabioMlModule : Module() {
  private val modelBase64 = "CAoSDUxBQklPLk5FVFdPUks6/QEKHQoIZmVhdHVyZXMKAVcSBnNjb3JlcyIGTWF0TXVsChgKBnNjb3JlcwoBQhIGYmlhc2VkIgNBZGQKLQoGYmlhc2VkEg1wcm9iYWJpbGl0aWVzIgdTb2Z0bWF4KgsKBGF4aXMYAaABAhIWbGFiaW9fbGlnaHRfY2xhc3NpZmllciorCAQIAhABIiDNzEw/zcxMv83MzD7NzMy+mpmZvpqZmT6amRk/mpkZv0IBVyoRCAIQASIIAAAAAAAAAABCAUJaGgoIZmVhdHVyZXMSDgoMCAESCAoCCAEKAggEYh8KDXByb2JhYmlsaXRpZXMSDgoMCAESCAoCCAEKAggCQgQKABAN"

  override fun definition() = ModuleDefinition {
    Name("LabioMl")

    Function("getAvailableProcessors") {
      Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
    }

    AsyncFunction("runEmbeddedLinear") { features: List<Double>, requestedThreads: Int ->
      require(features.size == 4) { "embedded-linear-v1 requer exatamente 4 features" }
      val availableProcessors = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
      val threads = requestedThreads.coerceIn(1, availableProcessors)
      val started = System.currentTimeMillis()
      val environment = OrtEnvironment.getEnvironment()
      val options = OrtSession.SessionOptions().apply {
        setIntraOpNumThreads(threads)
        setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
      }
      val model = Base64.decode(modelBase64, Base64.DEFAULT)
      val values = arrayOf(features.map { it.toFloat() }.toFloatArray())
      environment.createSession(model, options).use { session ->
        OnnxTensor.createTensor(environment, values).use { input ->
          session.run(mapOf("features" to input)).use { output ->
            @Suppress("UNCHECKED_CAST")
            val probabilities = (output[0].value as Array<FloatArray>)[0]
            val label = if (probabilities[0] >= probabilities[1]) "class_a" else "class_b"
            mapOf(
              "engine" to "ONNX Runtime Mobile",
              "model" to "embedded-linear-v1",
              "label" to label,
              "probabilities" to probabilities.map { it.toDouble() },
              "features" to features,
              "threads" to threads,
              "elapsed_ms" to (System.currentTimeMillis() - started)
            )
          }
        }
      }
    }
  }
}
