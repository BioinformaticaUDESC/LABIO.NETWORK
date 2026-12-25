package expo.modules.labiobackground

import android.content.Intent
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LabioBackgroundModule : Module() {
  companion object {
    @Volatile var current: LabioBackgroundModule? = null
    fun emitTick() { current?.sendEvent("onTick") }
  }

  override fun definition() = ModuleDefinition {
    Name("LabioBackground")
    Events("onTick")

    OnCreate { current = this@LabioBackgroundModule }
    OnDestroy { if (current === this@LabioBackgroundModule) current = null }

    AsyncFunction("start") { apiBase: String, accessToken: String, nodeId: String, capabilities: List<String> ->
      val context = requireNotNull(appContext.reactContext)
      val intent = Intent(context, LabioWorkerService::class.java).apply {
        putExtra(LabioWorkerService.EXTRA_API_BASE, apiBase)
        putExtra(LabioWorkerService.EXTRA_ACCESS_TOKEN, accessToken)
        putExtra(LabioWorkerService.EXTRA_NODE_ID, nodeId)
        putStringArrayListExtra(
          LabioWorkerService.EXTRA_CAPABILITIES,
          ArrayList(capabilities)
        )
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      true
    }

    AsyncFunction("stop") {
      val context = requireNotNull(appContext.reactContext)
      context.stopService(Intent(context, LabioWorkerService::class.java))
      LabioWorkerService.clearStoredConfig(context)
      true
    }

    AsyncFunction("isRunning") {
      LabioWorkerService.isRunning
    }
  }
}
