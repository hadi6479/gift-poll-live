package my.giftpoll

import android.util.Base64
import android.webkit.WebView
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Rangkaian untuk connector TikTok dalam WebView: HTTP dan WebSocket dibuat oleh OkHttp
 * (boleh letak header Cookie/User-Agent, tiada CORS), hasil dihantar balik ke JS.
 */
class NetBridge(private val web: () -> WebView?) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()
    private val sockets = ConcurrentHashMap<String, WebSocket>()

    private fun js(code: String) = Hub.main.post { web()?.evaluateJavascript(code, null) }
    private fun q(s: String?) = JSONObject.quote(s ?: "")

    private fun request(url: String, headersJson: String): Request {
        val b = Request.Builder().url(url)
        val h = JSONObject(headersJson.ifBlank { "{}" })
        h.keys().forEach { k -> b.header(k, h.optString(k)) }
        return b.build()
    }

    fun http(id: String, url: String, headersJson: String) {
        val req = try { request(url, headersJson) } catch (e: Exception) {
            js("window.__nb.httpFail(${q(id)},${q(e.message)})"); return
        }
        client.newCall(req).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                js("window.__nb.httpFail(${q(id)},${q(e.message ?: "Rangkaian gagal")})")
            }
            override fun onResponse(call: Call, response: Response) {
                response.use { r ->
                    val headers = JSONObject()
                    r.headers.names().forEach { n -> headers.put(n.lowercase(), r.headers(n).joinToString("\n")) }
                    val body = r.body?.bytes() ?: ByteArray(0)
                    val b64 = Base64.encodeToString(body, Base64.NO_WRAP)
                    js("window.__nb.httpDone(${q(id)},${r.code},${q(headers.toString())},'$b64')")
                }
            }
        })
    }

    fun wsOpen(id: String, url: String, headersJson: String) {
        val req = try { request(url, headersJson) } catch (e: Exception) {
            js("window.__nb.wsErr(${q(id)},${q(e.message)})"); return
        }
        sockets[id] = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                js("window.__nb.wsOpen(${q(id)})")
            }
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                js("window.__nb.wsMsg(${q(id)},'${bytes.base64()}')")
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                js("window.__nb.wsMsg(${q(id)},'${text.toByteArray().toByteString().base64()}')")
            }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                sockets.remove(id)
                js("window.__nb.wsClose(${q(id)},$code,${q(reason)})")
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                sockets.remove(id)
                val msg = response?.header("handshake-msg") ?: t.message ?: "WebSocket gagal"
                js("window.__nb.wsErr(${q(id)},${q(msg)})")
            }
        })
    }

    fun wsSend(id: String, b64: String) {
        val bytes = Base64.decode(b64, Base64.NO_WRAP)
        sockets[id]?.send(bytes.toByteString())
    }

    fun wsClose(id: String) {
        sockets.remove(id)?.close(1000, null)
    }

    fun closeAll() {
        sockets.values.forEach { it.close(1000, null) }
        sockets.clear()
    }
}
