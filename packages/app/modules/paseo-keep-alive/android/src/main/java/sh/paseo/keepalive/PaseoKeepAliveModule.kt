package sh.paseo.keepalive

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PaseoKeepAliveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PaseoKeepAlive")

    Function("start") { title: String, text: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        false
      } else {
        try {
          KeepAliveService.start(context, title, text)
          true
        } catch (error: IllegalStateException) {
          false
        } catch (error: SecurityException) {
          false
        }
      }
    }

    Function("stop") {
      val context = appContext.reactContext?.applicationContext
      if (context != null) {
        KeepAliveService.stop(context)
      }
    }

    OnDestroy {
      val context = appContext.reactContext?.applicationContext
      if (context != null) {
        KeepAliveService.stop(context)
      }
    }
  }
}
