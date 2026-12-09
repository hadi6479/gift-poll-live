package my.giftpoll

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import org.json.JSONObject
import java.lang.ref.WeakReference

/** Penghubung antara panel kawalan (MainActivity) dan overlay terapung (OverlayService). */
object Hub {
    val main = Handler(Looper.getMainLooper())
    var mainWeb: WeakReference<WebView>? = null
    var activity: WeakReference<MainActivity>? = null
    var overlayWeb: WeakReference<WebView>? = null
    @Volatile var lastState: String? = null
    @Volatile var liveStatus: String = "Belum sambung"

    const val ASSET_URL = "https://appassets.androidplatform.net/assets/www/index.html"

    fun runMain(js: String) = main.post { mainWeb?.get()?.evaluateJavascript(js, null) }

    fun pushToOverlay(state: String) {
        lastState = state
        main.post { overlayWeb?.get()?.evaluateJavascript("applyRemote(${JSONObject.quote(state)})", null) }
    }
}
