package my.giftpoll

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.webkit.WebViewAssetLoader
import java.lang.ref.WeakReference

/**
 * Overlay terapung yang dipaparkan di atas app lain (untuk TikTok LIVE mod gaming / skrin).
 * Saiz: Kecil -> Separuh -> Penuh. Boleh diseret melalui bar pemegang di atas.
 */
class OverlayService : Service() {
    private lateinit var wm: WindowManager
    private var root: LinearLayout? = null
    private var web: WebView? = null
    private var handle: LinearLayout? = null
    private lateinit var lp: WindowManager.LayoutParams
    private var size = SIZE_SMALL
    private val fadeHandle = Runnable { handle?.animate()?.alpha(0.25f)?.setDuration(300)?.start() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = true
        wm = getSystemService(WINDOW_SERVICE) as WindowManager
        startAsForeground()
        createWindow()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACT_START -> Hub.runMain("cmd('start')")
            ACT_END -> Hub.runMain("cmd('end')")
            ACT_SIZE -> cycleSize()
            ACT_CLOSE -> { stopSelf(); return START_NOT_STICKY }
            ACT_REFRESH -> notifyUpdate()
        }
        return START_NOT_STICKY
    }

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun createWindow() {
        val type = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        lp = WindowManager.LayoutParams(
            0, 0, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.START; x = dp(8); y = dp(80) }

        val r = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply { setColor(Color.parseColor("#0d0d16")); cornerRadius = dp(14).toFloat() }
            clipToOutline = true
        }

        // ---- Bar pemegang ----
        val h = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#CC1a1a27"))
            setPadding(dp(10), 0, dp(4), 0)
        }
        fun btn(label: String, onClick: () -> Unit) = TextView(this).apply {
            text = label; setTextColor(Color.WHITE); textSize = 13f
            setPadding(dp(10), dp(4), dp(10), dp(4))
            setOnClickListener { onClick(); wakeHandle() }
        }
        val title = TextView(this).apply {
            text = "⠿ Gift Poll"; setTextColor(Color.parseColor("#9a9ab0")); textSize = 12f
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        h.addView(title)
        h.addView(btn("⤢ Saiz") { cycleSize() })
        h.addView(btn("✕") { stopSelf() })
        r.addView(h, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(30)))

        // Seret tetingkap melalui bar pemegang
        var sx = 0; var sy = 0; var tx = 0f; var ty = 0f
        title.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { sx = lp.x; sy = lp.y; tx = e.rawX; ty = e.rawY; wakeHandle() }
                MotionEvent.ACTION_MOVE -> if (size != SIZE_FULL) {
                    lp.x = sx + (e.rawX - tx).toInt(); lp.y = sy + (e.rawY - ty).toInt()
                    root?.let { wm.updateViewLayout(it, lp) }
                }
            }
            true
        }

        // ---- WebView paparan poll ----
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val w = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0d0d16"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)
            }
        }
        w.addJavascriptInterface(WebBridge(applicationContext, { web }, isOverlay = true), "Android")
        w.setOnTouchListener { _, e -> if (e.action == MotionEvent.ACTION_DOWN) wakeHandle(); false }
        r.addView(w, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        w.loadUrl(Hub.ASSET_URL + "?overlay=1")

        web = w; root = r; handle = h
        Hub.overlayWeb = WeakReference(w)
        applySize()
        wm.addView(r, lp)
        wakeHandle()
    }

    private fun wakeHandle() {
        handle?.animate()?.cancel(); handle?.alpha = 1f
        handle?.removeCallbacks(fadeHandle); handle?.postDelayed(fadeHandle, 3000)
    }

    private fun applySize() {
        val dm = resources.displayMetrics
        when (size) {
            SIZE_SMALL -> { lp.width = (dm.widthPixels * 0.62).toInt(); lp.height = dp(300) }
            SIZE_HALF -> { lp.width = dm.widthPixels; lp.height = (dm.heightPixels * 0.55).toInt(); lp.x = 0 }
            else -> { lp.width = WindowManager.LayoutParams.MATCH_PARENT; lp.height = WindowManager.LayoutParams.MATCH_PARENT; lp.x = 0; lp.y = 0 }
        }
        (root?.background as? GradientDrawable)?.cornerRadius = if (size == SIZE_FULL) 0f else dp(14).toFloat()
    }

    private fun cycleSize() {
        size = (size + 1) % 3
        applySize()
        root?.let { wm.updateViewLayout(it, lp) }
        Hub.main.postDelayed({ web?.evaluateJavascript("layout()", null) }, 250)
    }

    // ---- Notifikasi foreground (dengan butang kawalan) ----
    private fun pi(action: String, code: Int) = PendingIntent.getService(
        this, code, Intent(this, OverlayService::class.java).setAction(action),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    private fun buildNotif(): Notification {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CH) == null) {
            nm.createNotificationChannel(NotificationChannel(CH, "Overlay poll", NotificationManager.IMPORTANCE_LOW))
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("Gift Poll Live — overlay aktif")
            .setContentText("TikTok: ${Hub.liveStatus}")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "▶ Mula", pi(ACT_START, 1)).build())
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "■ Tamat", pi(ACT_END, 2)).build())
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "⤢ Saiz", pi(ACT_SIZE, 3)).build())
            .build()
    }

    private fun startAsForeground() {
        val n = buildNotif()
        if (Build.VERSION.SDK_INT >= 34) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(NID, n)
    }

    private fun notifyUpdate() {
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(NID, buildNotif())
    }

    override fun onDestroy() {
        running = false
        Hub.overlayWeb = null
        root?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        web?.destroy()
        root = null; web = null
        super.onDestroy()
    }

    companion object {
        @Volatile var running = false
        const val CH = "overlay"
        const val NID = 42
        const val SIZE_SMALL = 0
        const val SIZE_HALF = 1
        const val SIZE_FULL = 2
        const val ACT_START = "my.giftpoll.START"
        const val ACT_END = "my.giftpoll.END"
        const val ACT_SIZE = "my.giftpoll.SIZE"
        const val ACT_CLOSE = "my.giftpoll.CLOSE"
        const val ACT_REFRESH = "my.giftpoll.REFRESH"
    }
}
