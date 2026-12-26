package co.mivibra.tv.nat

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

/** Deportes de Movimiento y juegos web de la tienda en su propia pantalla de la versión de TV.
 *  El juego va dentro de un marco (como en la app) y su avatar se pide a tu cuenta a través de la app. */
class GameWebActivity : Activity() {
    private lateinit var web: WebView
    companion object {
        fun open(ctx: Context, url: String) = ctx.startActivity(Intent(ctx, GameWebActivity::class.java).putExtra("url", url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    private inner class Js {
        @JavascriptInterface fun avatarGet() { co.mivibra.tv.MainActivity.runJs("MV.natAvatarGet&&MV.natAvatarGet()") }
        @JavascriptInterface fun avatarSave(json: String) { co.mivibra.tv.MainActivity.runJs("MV.natAvatarSave&&MV.natAvatarSave(" + JSONObject.quote(json) + ")") }
        @JavascriptInterface fun lan(): String = co.mivibra.tv.RemoteServer.localIp(applicationContext).orEmpty()
        @JavascriptInterface fun close() { runOnUiThread { finish() } }
    }
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true; web.settings.domStorageEnabled = true; web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.databaseEnabled = true
        web.setBackgroundColor(android.graphics.Color.parseColor("#3E4144"))
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/media/", co.mivibra.tv.MediaFiles(this))
            .addPathHandler("/games/", co.mivibra.tv.GameFiles(File(filesDir, "games").apply { mkdirs() }))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(r.url)
        }
        web.webChromeClient = object : WebChromeClient() { override fun onPermissionRequest(r: PermissionRequest) { r.grant(r.resources) } }
        web.addJavascriptInterface(Js(), "NatGame")
        setContentView(web)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Respuestas de la app (avatar) → al juego
        NatBus.listener = { k, v -> if (k == "avatar" || k == "avatarSaved") runOnUiThread { web.evaluateJavascript("window.__natMsg&&__natMsg(" + JSONObject.quote(k) + "," + JSONObject.quote(v) + ")", null) } }
        val src = intent.getStringExtra("url").orEmpty()
        val html = """<!DOCTYPE html><html><head><meta name=viewport content='width=device-width,initial-scale=1'><style>html,body{margin:0;height:100%;background:#3E4144;overflow:hidden}iframe{border:0;width:100%;height:100%}</style></head>
<body><iframe id=f src='${src.replace("'", "%27")}' allow='autoplay; fullscreen; gamepad; camera; microphone' allowfullscreen></iframe><script>
var f=document.getElementById('f');f.onload=function(){try{f.focus();f.contentWindow.focus()}catch(e){}};
function ub(t){var s=atob(t),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer}
function bb(buf){var u=new Uint8Array(buf),s='',C=32768;for(var i=0;i<u.length;i+=C)s+=String.fromCharCode.apply(null,u.subarray(i,i+C));return btoa(s)}
var org='*';
window.__natMsg=function(k,v){var o=JSON.parse(v);if(k==='avatar'){if(o.vrm){var b=ub(o.vrm);f.contentWindow.postMessage({mv:'avatar',vrm:b,name:o.name},org,[b])}else f.contentWindow.postMessage({mv:'avatar',vrm:null},org)}
else if(k==='avatarSaved')f.contentWindow.postMessage({mv:'avatar-saved',ok:!!o.ok,msg:o.msg||''},org)};
window.addEventListener('message',function(e){if(e.source!==f.contentWindow)return;var d=e.data||{};if(typeof d!=='object')return;
if(d.mv==='avatar-get')NatGame.avatarGet();else if(d.mv==='avatar-save'&&d.vrm)NatGame.avatarSave(JSON.stringify({vrm:bb(d.vrm),name:d.name||''}));else if(d.mv==='lan')f.contentWindow.postMessage({mv:'lan',ip:NatGame.lan()},org);else if(d.mv==='close')NatGame.close();});
</script></body></html>"""
        web.loadDataWithBaseURL("https://appassets.androidplatform.net/", html, "text/html", "utf-8", null)
    }
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) { finish(); return true }
        return super.onKeyDown(keyCode, event)
    }
    override fun onPause() { super.onPause(); web.onPause() }
    override fun onResume() { super.onResume(); web.onResume() }
    override fun onDestroy() { NatBus.listener = null; try { web.destroy() } catch (_: Exception) {}; super.onDestroy() }
}
