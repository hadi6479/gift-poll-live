package my.giftpoll

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView

/** Objek `window.Android` dalam halaman web. */
class WebBridge(private val ctx: Context, web: () -> WebView?, private val isOverlay: Boolean) {
    private val net = NetBridge(web)

    @JavascriptInterface fun http(id: String, url: String, headers: String) = net.http(id, url, headers)
    @JavascriptInterface fun wsOpen(id: String, url: String, headers: String) = net.wsOpen(id, url, headers)
    @JavascriptInterface fun wsSend(id: String, b64: String) = net.wsSend(id, b64)
    @JavascriptInterface fun wsClose(id: String) = net.wsClose(id)

    @JavascriptInterface fun pushState(state: String) {
        if (!isOverlay) Hub.pushToOverlay(state)
    }

    @JavascriptInterface fun overlayReady() {
        Hub.lastState?.let { Hub.pushToOverlay(it) }
    }

    @JavascriptInterface fun setLiveStatus(text: String) {
        Hub.liveStatus = text
        if (OverlayService.running) {
            ctx.startService(Intent(ctx, OverlayService::class.java).setAction(OverlayService.ACT_REFRESH))
        }
    }

    @JavascriptInterface fun hasOverlayPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)

    @JavascriptInterface fun requestOverlayPermission() {
        val i = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
    }

    @JavascriptInterface fun startOverlay() {
        val i = Intent(ctx, OverlayService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
    }

    /** Mod Live: sorok bar status & navigasi supaya penonton nampak poll sahaja. */
    @JavascriptInterface fun setImmersive(on: Boolean) {
        Hub.main.post { Hub.activity?.get()?.setLiveImmersive(on) }
    }

    @JavascriptInterface fun stopOverlay() {
        ctx.stopService(Intent(ctx, OverlayService::class.java))
    }

    fun destroy() = net.closeAll()
}
