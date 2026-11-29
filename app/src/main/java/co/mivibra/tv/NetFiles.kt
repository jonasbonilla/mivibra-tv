package co.mivibra.tv

import android.content.Context
import android.net.wifi.WifiManager
import android.util.Xml
import fi.iki.elonen.NanoHTTPD
import jcifs.CIFSContext
import jcifs.config.PropertyConfiguration
import jcifs.context.BaseContext
import jcifs.smb.NtlmPasswordAuthenticator
import jcifs.smb.SmbFile
import jcifs.smb.SmbRandomAccessFile
import okhttp3.Credentials
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.apache.commons.net.ftp.FTP
import org.apache.commons.net.ftp.FTPClient
import org.apache.commons.net.ftp.FTPSClient
import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.FilterInputStream
import java.io.InputStream
import java.io.StringReader
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Properties
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.crypto.CipherInputStream

/**
 * Archivos de la red de la casa y de MEGA, para verlos sin bajarlos completos:
 * carpetas compartidas (SMB / NAS), FTP, WebDAV, servidores DLNA/UPnP y videos de MEGA.
 * El reproductor los abre desde un servidor local (127.0.0.1) que pide a la fuente solo el pedazo que necesita.
 */
object NetFiles {
    val VIDEO = Regex("\\.(mp4|mkv|webm|mov|m4v|avi|ts|m2ts|mpg|mpeg|wmv|flv|3gp)$", RegexOption.IGNORE_CASE)
    val AUDIO = Regex("\\.(mp3|m4a|aac|flac|ogg|opus|wav|wma)$", RegexOption.IGNORE_CASE)
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()

    class Spec(o: JSONObject) {
        val kind = o.optString("kind")
        val host = o.optString("host").trim().removePrefix("smb://").removePrefix("ftp://").trimEnd('/')
        val port = o.optInt("port", 0)
        val user = o.optString("user")
        val pass = o.optString("pass")
        val domain = o.optString("domain")
        val secure = o.optBoolean("secure")
        val url = o.optString("url").trimEnd('/')        // WebDAV: dirección base
    }

    // ---------- SMB ----------
    private val smbCtx = ConcurrentHashMap<String, CIFSContext>()
    private fun smb(s: Spec): CIFSContext = smbCtx.getOrPut(s.host + "|" + s.user + "|" + s.pass.hashCode()) {
        val p = Properties()
        p["jcifs.smb.client.minVersion"] = "SMB1"; p["jcifs.smb.client.maxVersion"] = "SMB311"
        p["jcifs.smb.client.responseTimeout"] = "30000"; p["jcifs.smb.client.soTimeout"] = "35000"
        p["jcifs.resolveOrder"] = "DNS,BCAST"
        val base = BaseContext(PropertyConfiguration(p))
        if (s.user.isBlank()) base.withGuestCrendentials() else base.withCredentials(NtlmPasswordAuthenticator(s.domain.ifBlank { null }, s.user, s.pass))
    }
    private fun smbUrl(s: Spec, path: String) = "smb://" + s.host + "/" + path.trim('/').let { if (it.isEmpty()) "" else "$it" }
    private fun smbDir(s: Spec, path: String) = SmbFile(smbUrl(s, path).trimEnd('/') + "/", smb(s))

    // ---------- FTP ----------
    private fun ftp(s: Spec): FTPClient {
        val c = if (s.secure) FTPSClient(false) else FTPClient()
        c.controlEncoding = "UTF-8"; c.connectTimeout = 15000; c.defaultTimeout = 30000
        c.connect(s.host.substringBefore(':'), if (s.port > 0) s.port else s.host.substringAfter(':', "").toIntOrNull() ?: 21)
        if (!c.login(s.user.ifBlank { "anonymous" }, if (s.user.isBlank()) "mivibra@" else s.pass)) { c.disconnect(); throw IllegalStateException("El FTP no aceptó el usuario o la contraseña") }
        if (c is FTPSClient) { c.execPBSZ(0); c.execPROT("P") }
        c.enterLocalPassiveMode(); c.setFileType(FTP.BINARY_FILE_TYPE); c.soTimeout = 30000
        return c
    }

    // ---------- WebDAV ----------
    private fun dav(s: Spec, path: String) = s.url + "/" + path.trim('/').split('/').filter { it.isNotEmpty() }.joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
    private fun davReq(s: Spec, u: String) = Request.Builder().url(u).also { if (s.user.isNotBlank()) it.header("Authorization", Credentials.basic(s.user, s.pass)) }

    /** Contenido de una carpeta: [{name, path, dir, size}] */
    fun list(spec: JSONObject, path: String): JSONArray {
        val s = Spec(spec); val out = JSONArray()
        fun add(name: String, p: String, dir: Boolean, size: Long) { if (name.isNotEmpty() && !name.startsWith(".") && !name.endsWith("$")) out.put(JSONObject().put("name", name).put("path", p).put("dir", dir).put("size", size)) }
        when (s.kind) {
            "smb" -> smbDir(s, path).listFiles().forEach { f ->
                val dir = f.name.endsWith("/"); val n = f.name.trimEnd('/')
                add(n, (path.trimEnd('/') + "/" + n), dir, if (dir) 0 else try { f.length() } catch (_: Exception) { 0 })
            }
            "ftp" -> { val c = ftp(s); try { c.listFiles(path.ifBlank { "/" }).forEach { f -> if (f.name != "." && f.name != "..") add(f.name, path.trimEnd('/') + "/" + f.name, f.isDirectory, f.size) } } finally { try { c.logout(); c.disconnect() } catch (_: Exception) {} } }
            "dav" -> {
                val body = """<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:displayname/></d:prop></d:propfind>"""
                val r = http.newCall(davReq(s, dav(s, path) + "/").method("PROPFIND", body.toRequestBody("text/xml".toMediaType())).header("Depth", "1").build()).execute()
                r.use {
                    if (it.code == 401) throw IllegalStateException("El servidor WebDAV no aceptó el usuario o la contraseña")
                    if (!it.isSuccessful) throw IllegalStateException("WebDAV respondió " + it.code)
                    val self = URL(dav(s, path) + "/").path.trimEnd('/')
                    davParse(it.body?.string() ?: "").forEach { (href, dir, size) ->
                        val hp = URLDecoder.decode(try { URL(URL(s.url), href).path } catch (_: Exception) { href }, "UTF-8").trimEnd('/')
                        if (hp == URLDecoder.decode(self, "UTF-8") || hp.isEmpty()) return@forEach
                        val n = hp.substringAfterLast('/'); add(n, path.trimEnd('/') + "/" + n, dir, size)
                    }
                }
            }
            else -> throw IllegalArgumentException("Tipo de carpeta desconocido")
        }
        return out
    }
    private fun davParse(xml: String): List<Triple<String, Boolean, Long>> {
        val out = ArrayList<Triple<String, Boolean, Long>>()
        val p = Xml.newPullParser(); p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true); p.setInput(StringReader(xml))
        var href = ""; var dir = false; var size = 0L; var tag = ""
        while (p.next() != XmlPullParser.END_DOCUMENT) {
            when (p.eventType) {
                XmlPullParser.START_TAG -> { tag = p.name; if (tag == "response") { href = ""; dir = false; size = 0 }; if (tag == "collection") dir = true }
                XmlPullParser.TEXT -> { if (tag == "href" && href.isEmpty()) href = p.text.trim(); if (tag == "getcontentlength") size = p.text.trim().toLongOrNull() ?: 0 }
                XmlPullParser.END_TAG -> { if (p.name == "response" && href.isNotEmpty()) out.add(Triple(href, dir, size)); tag = "" }
            }
        }
        return out
    }

    /** Busca videos (o audio) en una carpeta y sus subcarpetas: [{file, path, url, size}] con url "net:RUTA" */
    fun scan(spec: JSONObject, root: String, audio: Boolean, tick: (Int) -> Unit): JSONArray {
        val out = JSONArray(); val rx = if (audio) AUDIO else VIDEO
        val q = ArrayDeque<Pair<String, List<String>>>(); q.add(root to emptyList()); var dirs = 0
        while (q.isNotEmpty() && out.length() < 6000 && dirs < 1500) {
            val (p, names) = q.removeFirst(); dirs++
            val items = try { list(spec, p) } catch (e: Exception) { if (dirs == 1) throw e; continue }
            for (i in 0 until items.length()) {
                val f = items.getJSONObject(i)
                if (f.getBoolean("dir")) { if (names.size < 7) q.add(f.getString("path") to names + f.getString("name")) }
                else if (rx.containsMatchIn(f.getString("name")) && !f.getString("name").contains("sample", true))
                    out.put(JSONObject().put("file", f.getString("name")).put("title", f.getString("name")).put("path", names.joinToString(" / ")).put("url", "net:" + f.getLong("size") + ":" + f.getString("path")).put("size", f.getLong("size")))
            }
            if (dirs % 5 == 0) tick(out.length())
        }
        return out
    }

    // ---------- DLNA / UPnP ----------
    /** Busca servidores multimedia en la red (Plex, Jellyfin, Emby, Kodi, el disco de red, el router…) */
    fun dlnaFind(ctx: Context): JSONArray {
        val wifi = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        val lock = wifi.createMulticastLock("mv-dlna").also { it.setReferenceCounted(false); it.acquire() }
        val locs = LinkedHashSet<String>()
        try {
            DatagramSocket().use { sock ->
                sock.soTimeout = 800
                val msg = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaServer:1\r\n\r\n".toByteArray()
                val grp = InetAddress.getByName("239.255.255.250")
                val end = System.currentTimeMillis() + 3500; var sent = 0L
                while (System.currentTimeMillis() < end) {
                    if (System.currentTimeMillis() - sent > 1200) { sock.send(DatagramPacket(msg, msg.size, grp, 1900)); sent = System.currentTimeMillis() }
                    val buf = ByteArray(2048); val pk = DatagramPacket(buf, buf.size)
                    try { sock.receive(pk) } catch (_: SocketTimeoutException) { continue }
                    Regex("(?im)^location:\\s*(\\S+)").find(String(buf, 0, pk.length))?.let { locs.add(it.groupValues[1]) }
                }
            }
        } finally { lock.release() }
        val out = JSONArray()
        for (loc in locs) try {
            val xml = http.newCall(Request.Builder().url(loc).build()).execute().use { it.body?.string() ?: "" }
            val name = Regex("<friendlyName>([^<]*)</friendlyName>").find(xml)?.groupValues?.get(1) ?: loc
            val svc = Regex("(?s)<service>(.*?)</service>").findAll(xml).map { it.groupValues[1] }.firstOrNull { it.contains("ContentDirectory") } ?: continue
            val ctl = Regex("<controlURL>([^<]*)</controlURL>").find(svc)?.groupValues?.get(1)?.trim() ?: continue
            val baseU = Regex("<URLBase>([^<]*)</URLBase>").find(xml)?.groupValues?.get(1)?.trim()?.ifBlank { null } ?: loc
            val icon = Regex("(?s)<icon>.*?<url>([^<]*)</url>").find(xml)?.groupValues?.get(1)?.let { URL(URL(baseU), it).toString() } ?: ""
            out.put(JSONObject().put("name", xmlUnesc(name)).put("control", URL(URL(baseU), ctl).toString()).put("icon", icon))
        } catch (_: Exception) {}
        return out
    }
    private fun xmlUnesc(s: String) = s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")

    /** Una carpeta del servidor DLNA: [{id, name, dir, url, size, art, kind}] */
    fun dlnaBrowse(control: String, objectId: String): JSONArray {
        val out = JSONArray(); var start = 0
        while (start < 5000) {
            val soap = """<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:Browse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><ObjectID>${objectId.replace("&", "&amp;").replace("<", "&lt;")}</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>$start</StartingIndex><RequestedCount>500</RequestedCount><SortCriteria></SortCriteria></u:Browse></s:Body></s:Envelope>"""
            val xml = http.newCall(Request.Builder().url(control).header("SOAPACTION", "\"urn:schemas-upnp-org:service:ContentDirectory:1#Browse\"")
                .post(soap.toRequestBody("text/xml; charset=\"utf-8\"".toMediaType())).build()).execute().use {
                if (!it.isSuccessful) throw IllegalStateException("El servidor DLNA respondió " + it.code); it.body?.string() ?: "" }
            val didl = xmlUnesc(Regex("(?s)<Result>(.*?)</Result>").find(xml)?.groupValues?.get(1) ?: "")
            val got = didlParse(didl, out)
            val total = Regex("<TotalMatches>(\\d+)</TotalMatches>").find(xml)?.groupValues?.get(1)?.toIntOrNull() ?: 0
            start += maxOf(got, 1)
            if (got == 0 || start >= total) break
        }
        return out
    }
    private fun didlParse(didl: String, out: JSONArray): Int {
        if (didl.isBlank()) return 0
        val p = Xml.newPullParser(); p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true); p.setInput(StringReader(didl))
        var cur: JSONObject? = null; var tag = ""; var n = 0
        while (p.next() != XmlPullParser.END_DOCUMENT) {
            when (p.eventType) {
                XmlPullParser.START_TAG -> {
                    tag = p.name
                    if (tag == "container" || tag == "item") cur = JSONObject().put("id", p.getAttributeValue(null, "id") ?: "").put("dir", tag == "container")
                    if (tag == "res" && cur != null && !cur.has("url")) { cur.put("size", p.getAttributeValue(null, "size")?.toLongOrNull() ?: 0); cur.put("dur", p.getAttributeValue(null, "duration") ?: ""); cur.put("_res", 1) }
                }
                XmlPullParser.TEXT -> cur?.let { c -> val t = p.text.trim(); if (t.isNotEmpty()) when (tag) {
                    "title" -> if (!c.has("name")) c.put("name", t)
                    "class" -> c.put("kind", if (t.contains("videoItem")) "video" else if (t.contains("audioItem")) "audio" else if (t.contains("imageItem")) "image" else if (c.optBoolean("dir")) "dir" else "other")
                    "res" -> if (!c.has("url")) c.put("url", t)
                    "albumArtURI" -> c.put("art", t)
                    "date" -> c.put("year", t.take(4))
                    "longDescription", "description" -> c.put("plot", t)
                } }
                XmlPullParser.END_TAG -> { if (p.name == "container" || p.name == "item") { cur?.let { it.remove("_res"); out.put(it); n++ }; cur = null }; tag = "" }
            }
        }
        return n
    }
    /** Todos los videos dentro de una carpeta DLNA y sus subcarpetas: [{file, title, path, url, size, art, year}] */
    fun dlnaScan(control: String, root: String, audio: Boolean, tick: (Int) -> Unit): JSONArray {
        val out = JSONArray(); val q = ArrayDeque<Pair<String, List<String>>>(); q.add(root to emptyList()); var dirs = 0
        val seen = HashSet<String>()
        while (q.isNotEmpty() && out.length() < 6000 && dirs < 1500) {
            val (id, names) = q.removeFirst(); dirs++
            val items = try { dlnaBrowse(control, id) } catch (e: Exception) { if (dirs == 1) throw e; continue }
            for (i in 0 until items.length()) {
                val f = items.getJSONObject(i)
                if (f.optBoolean("dir")) { if (names.size < 7 && seen.add(f.optString("id"))) q.add(f.optString("id") to names + f.optString("name")) }
                else if (f.optString("kind") == (if (audio) "audio" else "video") && f.has("url") && seen.add(f.optString("url")))
                    out.put(JSONObject().put("file", f.optString("name")).put("title", f.optString("name")).put("path", names.joinToString(" / ")).put("url", f.optString("url"))
                        .put("size", f.optLong("size")).put("art", f.optString("art")).put("year", f.optString("year")).put("plot", f.optString("plot")))
            }
            if (dirs % 5 == 0) tick(out.length())
        }
        return out
    }

    // ---------- Servidor local para el reproductor ----------
    private class Src(val spec: Spec?, val path: String, var size: Long, val mega: Mega.Info?)
    private val srcs = ConcurrentHashMap<String, Src>()
    private var server: Proxy? = null

    /** Dirección local (http://127.0.0.1:…) que el reproductor puede abrir y adelantar. */
    @Synchronized fun stream(specJson: String, path: String, size: Long): String {
        val o = try { JSONObject(specJson) } catch (_: Exception) { JSONObject() }
        val src = if (o.optString("kind") == "mega") { val m = Mega.info(path); Src(null, path, m.size, m) } else Src(Spec(o), path, size, null)
        if (src.size <= 0) src.size = sizeOf(src)
        val tok = Integer.toHexString((specJson + path).hashCode()) + java.lang.Long.toHexString(System.nanoTime() and 0xffffff)
        srcs[tok] = src
        if (srcs.size > 60) srcs.keys.take(srcs.size - 60).forEach { srcs.remove(it) }
        val sv = server ?: Proxy().also { it.start(NanoHTTPD.SOCKET_READ_TIMEOUT, true); server = it }
        val name = (src.mega?.name ?: path.substringAfterLast('/')).ifBlank { "video.mp4" }
        return "http://127.0.0.1:" + sv.listeningPort + "/s/" + tok + "/" + URLEncoder.encode(name, "UTF-8").replace("+", "%20")
    }
    private fun sizeOf(s: Src): Long = try { when (s.spec?.kind) {
        "smb" -> SmbFile(smbUrl(s.spec, s.path), smb(s.spec)).length()
        "ftp" -> { val c = ftp(s.spec); try { c.mlistFile(s.path)?.size ?: c.listFiles(s.path).firstOrNull()?.size ?: -1 } finally { try { c.disconnect() } catch (_: Exception) {} } }
        "dav" -> http.newCall(davReq(s.spec, dav(s.spec, s.path)).head().build()).execute().use { it.header("Content-Length")?.toLongOrNull() ?: -1 }
        else -> -1
    } } catch (_: Exception) { -1 }

    private fun open(s: Src, off: Long): InputStream {
        s.mega?.let { m ->
            val a = off / 16 * 16
            val c = (URL(m.url + "/" + a + "-" + (m.size - 1)).openConnection() as java.net.HttpURLConnection).also { it.connectTimeout = 20000; it.readTimeout = 60000 }
            if (c.responseCode == 509 || c.responseCode == 403) throw IllegalStateException("MEGA: se superó la cuota de transferencia")
            val ins = CipherInputStream(c.inputStream, Mega.cipherAt(m.key, a / 16))
            var skip = off - a; while (skip > 0) { val k = ins.skip(skip); if (k <= 0) { if (ins.read() < 0) break; skip-- } else skip -= k }
            return ins
        }
        val sp = s.spec!!
        return when (sp.kind) {
            "smb" -> { val raf = SmbRandomAccessFile(SmbFile(smbUrl(sp, s.path), smb(sp)), "r"); raf.seek(off)
                object : InputStream() {
                    override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) <= 0) -1 else b[0].toInt() and 0xff }
                    override fun read(b: ByteArray, o: Int, l: Int): Int = raf.read(b, o, minOf(l, 256 * 1024))
                    override fun close() { try { raf.close() } catch (_: Exception) {} }
                } }
            "ftp" -> { val c = ftp(sp); c.restartOffset = off
                val ins = c.retrieveFileStream(s.path) ?: run { c.disconnect(); throw IllegalStateException("El FTP no entregó el archivo") }
                object : FilterInputStream(ins) { override fun close() { try { super.close(); c.abort() } catch (_: Exception) {}; try { c.disconnect() } catch (_: Exception) {} } } }
            "dav" -> { val r = http.newCall(davReq(sp, dav(sp, s.path)).header("Range", "bytes=$off-").build()).execute()
                if (!r.isSuccessful) { r.close(); throw IllegalStateException("WebDAV respondió " + r.code) }
                val ins = r.body!!.byteStream(); if (r.code == 200 && off > 0) ins.skip(off); ins }
            else -> throw IllegalArgumentException("Fuente desconocida")
        }
    }
    private fun mime(n: String) = when (n.substringAfterLast('.').lowercase()) {
        "mkv" -> "video/x-matroska"; "webm" -> "video/webm"; "avi" -> "video/x-msvideo"; "ts", "m2ts" -> "video/mp2t"; "mov" -> "video/quicktime"
        "mp3" -> "audio/mpeg"; "m4a" -> "audio/mp4"; "flac" -> "audio/flac"; "ogg", "opus" -> "audio/ogg"; "wav" -> "audio/wav"; else -> "video/mp4"
    }

    private class Proxy : NanoHTTPD("127.0.0.1", 0) {
        override fun serve(session: IHTTPSession): Response {
            val parts = session.uri.split('/'); val s = (if (parts.size > 2 && parts[1] == "s") srcs[parts[2]] else null)
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "no")
            val mt = mime(session.uri)
            return try {
                val total = s.size
                val m = Regex("bytes=(\\d*)-(\\d*)").find(session.headers["range"] ?: "")
                var start = m?.groupValues?.get(1)?.toLongOrNull() ?: 0L
                var end = m?.groupValues?.get(2)?.toLongOrNull() ?: (total - 1)
                if (m != null && m.groupValues[1].isEmpty() && total > 0) { start = maxOf(0, total - (m.groupValues[2].toLongOrNull() ?: 0)); end = total - 1 }
                if (total > 0 && end >= total) end = total - 1
                if (total > 0 && start >= total) return newFixedLengthResponse(Response.Status.RANGE_NOT_SATISFIABLE, mt, "").also { it.addHeader("Content-Range", "bytes */$total") }
                if (session.method == Method.HEAD) return newFixedLengthResponse(Response.Status.OK, mt, "").also { r -> r.addHeader("Accept-Ranges", "bytes"); if (total > 0) r.addHeader("Content-Length", total.toString()) }
                val ins = open(s, start)
                if (total <= 0) return newChunkedResponse(Response.Status.OK, mt, ins)
                val len = end - start + 1
                val limited = object : FilterInputStream(ins) {
                    var left = len
                    override fun read(): Int { if (left <= 0) return -1; val r = super.read(); if (r >= 0) left--; return r }
                    override fun read(b: ByteArray, o: Int, l: Int): Int { if (left <= 0) return -1; val r = super.read(b, o, minOf(l.toLong(), left).toInt()); if (r > 0) left -= r; return r }
                }
                newFixedLengthResponse(if (m != null) Response.Status.PARTIAL_CONTENT else Response.Status.OK, mt, limited, len).also { r ->
                    r.addHeader("Accept-Ranges", "bytes"); if (m != null) r.addHeader("Content-Range", "bytes $start-$end/$total")
                }
            } catch (e: Exception) { newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "text/plain", e.message ?: "error") }
        }
    }
}
