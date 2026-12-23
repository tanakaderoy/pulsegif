package com.pulsegif.pulse_gif

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketAddress
import java.net.URL
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLSocketFactory

class MainActivity : FlutterActivity() {
    private val channelName = "com.pulsegif/native"
    private val prefsName = "pulsegif_prefs"
    private val keyServerUrl = "server_url"
    private val maxMp4Bytes = 30L * 1024L * 1024L
    private val maxRedirects = 3

    private val ioExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private var methodChannel: MethodChannel? = null
    private var pendingSharedText: String? = null
    private var dartReady: Boolean = false

    @Volatile
    private var isActivityDestroyed: Boolean = false

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        isActivityDestroyed = false
        dartReady = false
        pendingSharedText = extractSharedText(intent)

        methodChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        methodChannel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "getInitialSharedText" -> {
                    dartReady = true
                    val value = pendingSharedText
                    pendingSharedText = null
                    result.success(value)
                }

                "getServerUrl" -> {
                    val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE)
                    result.success(prefs.getString(keyServerUrl, null))
                }

                "setServerUrl" -> {
                    val raw = call.argument<String>("url")?.trim()?.trimEnd('/')
                    val prefs = getSharedPreferences(prefsName, Context.MODE_PRIVATE).edit()
                    if (raw.isNullOrEmpty()) {
                        prefs.remove(keyServerUrl)
                        prefs.apply()
                        result.success(true)
                    } else {
                        val normalized = validateServerUrl(raw)
                        if (normalized == null) {
                            result.error("INVALID_URL", "Please enter a valid web address starting with https://.", null)
                        } else {
                            prefs.putString(keyServerUrl, normalized)
                            prefs.apply()
                            result.success(true)
                        }
                    }
                }

                "saveGifToDownloads" -> {
                    val bytes = call.argument<ByteArray>("bytes")
                    val filename = sanitizeFilename(call.argument<String>("filename"), "pulsegif.gif")
                    if (bytes == null || bytes.isEmpty()) {
                        result.error("INVALID_ARGS", "Missing GIF data.", null)
                        return@setMethodCallHandler
                    }
                    ioExecutor.execute {
                        try {
                            val savedRef = saveBytesToDownloads(bytes, filename, "image/gif")
                            postResult { result.success(savedRef) }
                        } catch (e: Exception) {
                            postResult { result.error("SAVE_FAILED", e.message, null) }
                        }
                    }
                }

                "saveMp4ToDownloads" -> {
                    val urlStr = call.argument<String>("url") ?: ""
                    val filename = sanitizeFilename(call.argument<String>("filename"), "pulsegif.mp4")
                    val allowedServerHost = call.argument<String>("allowedServerHost") ?: ""
                    if (urlStr.isBlank()) {
                        result.error("INVALID_ARGS", "Missing video link.", null)
                        return@setMethodCallHandler
                    }
                    ioExecutor.execute {
                        try {
                            val savedRef = downloadMp4ToDownloads(urlStr, filename, allowedServerHost)
                            postResult { result.success(savedRef) }
                        } catch (e: Exception) {
                            postResult { result.error("SAVE_FAILED", e.message, null) }
                        }
                    }
                }

                "shareGif" -> {
                    val bytes = call.argument<ByteArray>("bytes")
                    val filename = sanitizeFilename(call.argument<String>("filename"), "pulsegif.gif")
                    if (bytes == null || bytes.isEmpty()) {
                        result.error("INVALID_ARGS", "Missing GIF data.", null)
                        return@setMethodCallHandler
                    }
                    ioExecutor.execute {
                        try {
                            val sharedDir = File(cacheDir, "shared")
                            if (!sharedDir.exists()) sharedDir.mkdirs()
                            purgeOldSharedFiles(sharedDir)

                            val outFile = File(sharedDir, filename)
                            val expectedPrefix = sharedDir.canonicalPath + File.separator
                            if (!outFile.canonicalPath.startsWith(expectedPrefix)) {
                                throw SecurityException("Invalid filename.")
                            }
                            FileOutputStream(outFile).use { it.write(bytes) }

                            val uri = FileProvider.getUriForFile(
                                this,
                                "$packageName.fileprovider",
                                outFile,
                            )

                            postResult {
                                try {
                                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                        type = "image/gif"
                                        putExtra(Intent.EXTRA_STREAM, uri)
                                        clipData = ClipData.newUri(contentResolver, filename, uri)
                                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                    }
                                    startActivity(Intent.createChooser(shareIntent, "Share GIF"))
                                    result.success(true)
                                } catch (e: ActivityNotFoundException) {
                                    result.error("SHARE_FAILED", "No app available to share GIF.", null)
                                } catch (e: Exception) {
                                    result.error("SHARE_FAILED", e.message, null)
                                }
                            }
                        } catch (e: Exception) {
                            postResult { result.error("SHARE_FAILED", e.message, null) }
                        }
                    }
                }

                else -> result.notImplemented()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val shared = extractSharedText(intent)
        if (!shared.isNullOrBlank()) {
            val channel = methodChannel
            if (dartReady && channel != null) {
                channel.invokeMethod("onSharedText", shared)
            } else {
                pendingSharedText = shared
            }
        }
    }

    override fun onDestroy() {
        isActivityDestroyed = true
        ioExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun postResult(action: () -> Unit) {
        if (isActivityDestroyed) return
        runOnUiThread {
            if (!isActivityDestroyed && !isFinishing && !isDestroyed) {
                action()
            }
        }
    }

    private fun extractSharedText(intent: Intent?): String? {
        if (intent == null) return null
        if (intent.action != Intent.ACTION_SEND) return null
        val type = intent.type?.lowercase(Locale.US) ?: return null
        if (!type.startsWith("text/plain")) return null
        return intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun sanitizeFilename(raw: String?, fallback: String): String {
        val cleaned = (raw ?: fallback)
            .replace(Regex("[^A-Za-z0-9._-]"), "")
            .replace(Regex("\\.{2,}"), ".")
            .trim('.')
        return if (cleaned.isEmpty()) fallback else cleaned.take(100)
    }

    private fun purgeOldSharedFiles(dir: File) {
        val cutoff = System.currentTimeMillis() - (24L * 60L * 60L * 1000L)
        dir.listFiles()?.forEach { file ->
            if (file.isFile && file.lastModified() < cutoff) {
                file.delete()
            }
        }
    }

    private fun isValidIpv4(host: String): Boolean {
        val parts = host.split(".")
        if (parts.size != 4) return false
        return parts.all { part ->
            part.isNotEmpty() && part.length <= 3 && part.all { it.isDigit() } && (part.toIntOrNull() ?: -1) in 0..255
        }
    }

    private fun validateServerUrl(raw: String): String? {
        return try {
            val uri = Uri.parse(raw)
            val scheme = uri.scheme?.lowercase(Locale.US) ?: return null
            val host = uri.host?.lowercase(Locale.US) ?: return null
            if (host.isEmpty() || !uri.userInfo.isNullOrEmpty()) return null
            if (!uri.query.isNullOrEmpty() || !uri.fragment.isNullOrEmpty()) return null
            if (raw.contains("?") || raw.contains("#")) return null
            if (scheme == "https") {
                raw
            } else if (scheme == "http") {
                val isLocal = host == "localhost" ||
                    host == "127.0.0.1" ||
                    host == "10.0.2.2" ||
                    (host.startsWith("192.168.") && isValidIpv4(host))
                if (isLocal) raw else null
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun saveBytesToDownloads(bytes: ByteArray, filename: String, mimeType: String): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, filename)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/PulseGIF")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Could not create download entry.")
            try {
                contentResolver.openOutputStream(uri)?.use { stream ->
                    stream.write(bytes)
                } ?: throw IllegalStateException("Could not open output stream.")
                val done = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                contentResolver.update(uri, done, null, null)
                return uri.toString()
            } catch (e: Exception) {
                contentResolver.delete(uri, null, null)
                throw e
            }
        } else {
            @Suppress("DEPRECATION")
            val downloadsDir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "PulseGIF",
            )
            if (!downloadsDir.exists()) downloadsDir.mkdirs()
            val outFile = File(downloadsDir, filename)
            try {
                FileOutputStream(outFile).use { it.write(bytes) }
                MediaScannerConnection.scanFile(
                    this,
                    arrayOf(outFile.absolutePath),
                    arrayOf(mimeType),
                    null,
                )
                return outFile.absolutePath
            } catch (e: Exception) {
                outFile.delete()
                throw e
            }
        }
    }

    private fun isPublicIpv4Bytes(b: ByteArray): Boolean {
        if (b.size != 4) return false
        val a = b[0].toInt() and 0xFF
        val c1 = b[1].toInt() and 0xFF
        val c2 = b[2].toInt() and 0xFF
        if (a == 0) return false // 0.0.0.0/8
        if (a == 10) return false // 10.0.0.0/8
        if (a == 100 && c1 in 64..127) return false // 100.64.0.0/10 (CGNAT)
        if (a == 127) return false // 127.0.0.0/8
        if (a == 169 && c1 == 254) return false // 169.254.0.0/16
        if (a == 172 && c1 in 16..31) return false // 172.16.0.0/12
        if (a == 192 && c1 == 0 && c2 == 0) return false // 192.0.0.0/24
        if (a == 192 && c1 == 0 && c2 == 2) return false // 192.0.2.0/24
        if (a == 192 && c1 == 168) return false // 192.168.0.0/16
        if (a == 198 && (c1 == 18 || c1 == 19)) return false // 198.18.0.0/15
        if (a == 198 && c1 == 51 && c2 == 100) return false // 198.51.100.0/24
        if (a == 203 && c1 == 0 && c2 == 113) return false // 203.0.113.0/24
        if (a >= 224) return false // multicast + reserved
        return true
    }

    private fun isPublicAddress(addr: InetAddress): Boolean {
        val raw = addr.address
        if (raw.size == 4) {
            return isPublicIpv4Bytes(raw)
        }
        if (raw.size == 16) {
            val h = IntArray(8) { i ->
                ((raw[i * 2].toInt() and 0xFF) shl 8) or (raw[i * 2 + 1].toInt() and 0xFF)
            }
            // ::, ::1, and deprecated IPv4-compatible ::/96
            if (h[0] == 0 && h[1] == 0 && h[2] == 0 && h[3] == 0 && h[4] == 0 && h[5] == 0) {
                return false
            }
            // IPv4-mapped ::ffff:0:0/96
            if (h[0] == 0 && h[1] == 0 && h[2] == 0 && h[3] == 0 && h[4] == 0 && h[5] == 0xFFFF) {
                return isPublicIpv4Bytes(byteArrayOf(raw[12], raw[13], raw[14], raw[15]))
            }
            if ((h[0] and 0xFE00) == 0xFC00) return false // fc00::/7 unique local
            if ((h[0] and 0xFFC0) == 0xFE80) return false // fe80::/10 link-local
            if ((h[0] and 0xFF00) == 0xFF00) return false // ff00::/8 multicast
            if (h[0] == 0x0064 && h[1] == 0xFF9B) return false // NAT64 64:ff9b::/96 & 64:ff9b:1::/48
            if (h[0] == 0x0100 && h[1] == 0 && h[2] == 0 && h[3] == 0) return false // discard 100::/64
            if (h[0] == 0x2001 && h[1] == 0x0000) return false // Teredo
            if (h[0] == 0x2001 && h[1] == 0x0DB8) return false // Documentation
            if (h[0] == 0x2002) return false // 6to4
            return true
        }
        return false
    }

    private fun isIpLiteral(host: String): Boolean {
        val bare = host.removePrefix("[").removeSuffix("]")
        return bare.contains(":") || isValidIpv4(bare)
    }

    private fun resolvePinnedPublicAddress(url: URL, allowedServerHost: String): InetAddress {
        val rawStr = url.toString()
        val schemeSep = rawStr.indexOf("://")
        if (schemeSep != -1) {
            val afterScheme = rawStr.substring(schemeSep + 3)
            val authorityEnd = afterScheme.indexOfAny(charArrayOf('/', '?', '#'))
            val authority = if (authorityEnd == -1) afterScheme else afterScheme.substring(0, authorityEnd)
            if (authority.contains('@')) {
                throw SecurityException("Unsupported video address.")
            }
        }
        if (url.protocol.lowercase(Locale.US) != "https") {
            throw SecurityException("Unsupported video address.")
        }
        if (!url.userInfo.isNullOrEmpty()) {
            throw SecurityException("Unsupported video address.")
        }
        val port = url.port
        if (port != -1 && port != 443) {
            throw SecurityException("Unsupported video address.")
        }
        val host = url.host.lowercase(Locale.US)
        if (host.isEmpty() || isIpLiteral(host)) {
            throw SecurityException("Unsupported video address.")
        }
        val isTwimg = host == "video.twimg.com" ||
            (host.endsWith(".twimg.com") && Regex("^[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.twimg\\.com$").matches(host))
        val isConfiguredServer = allowedServerHost.isNotBlank() && host == allowedServerHost.lowercase(Locale.US)
        if (!isTwimg && !isConfiguredServer) {
            throw SecurityException("Unsupported video address.")
        }

        val addrs = InetAddress.getAllByName(host)
        if (addrs.isEmpty()) {
            throw SecurityException("Could not resolve host.")
        }
        for (addr in addrs) {
            if (!isPublicAddress(addr)) {
                throw SecurityException("Unsupported video address.")
            }
        }
        return addrs[0]
    }

    private class PinnedSocketFactory(
        private val delegate: SSLSocketFactory,
        private val pinnedAddr: InetAddress,
        private val originalHost: String,
    ) : SSLSocketFactory() {
        override fun getDefaultCipherSuites(): Array<String> = delegate.defaultCipherSuites
        override fun getSupportedCipherSuites(): Array<String> = delegate.supportedCipherSuites

        override fun createSocket(): Socket {
            return object : Socket() {
                override fun connect(endpoint: SocketAddress?, timeout: Int) {
                    val port = if (endpoint is InetSocketAddress) endpoint.port else 443
                    super.connect(InetSocketAddress(pinnedAddr, port), timeout)
                }
            }
        }

        override fun createSocket(s: Socket?, host: String?, port: Int, autoClose: Boolean): Socket =
            delegate.createSocket(s, originalHost, port, autoClose)

        override fun createSocket(host: String?, port: Int): Socket {
            val raw = Socket()
            raw.connect(InetSocketAddress(pinnedAddr, port), 15_000)
            return delegate.createSocket(raw, originalHost, port, true)
        }

        override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket {
            val raw = Socket()
            raw.bind(InetSocketAddress(localHost, localPort))
            raw.connect(InetSocketAddress(pinnedAddr, port), 15_000)
            return delegate.createSocket(raw, originalHost, port, true)
        }

        override fun createSocket(host: InetAddress?, port: Int): Socket {
            val raw = Socket()
            raw.connect(InetSocketAddress(pinnedAddr, port), 15_000)
            return delegate.createSocket(raw, originalHost, port, true)
        }

        override fun createSocket(
            address: InetAddress?,
            port: Int,
            localAddress: InetAddress?,
            localPort: Int,
        ): Socket {
            val raw = Socket()
            raw.bind(InetSocketAddress(localAddress, localPort))
            raw.connect(InetSocketAddress(pinnedAddr, port), 15_000)
            return delegate.createSocket(raw, originalHost, port, true)
        }
    }

    private fun isAllowedContentType(rawHeader: String?): Boolean {
        if (rawHeader.isNullOrBlank()) return false
        val mime = rawHeader.substringBefore(";").trim().lowercase(Locale.US)
        return mime.startsWith("video/") || mime == "application/octet-stream"
    }

    private fun hasFtypSignature(header: ByteArray, length: Int): Boolean {
        return length >= 8 &&
            header[4] == 'f'.code.toByte() &&
            header[5] == 't'.code.toByte() &&
            header[6] == 'y'.code.toByte() &&
            header[7] == 'p'.code.toByte()
    }

    private fun downloadMp4ToDownloads(
        initialUrl: String,
        filename: String,
        allowedServerHost: String,
    ): String {
        var currentUrl = URL(initialUrl)
        var hops = 0
        var conn: HttpURLConnection? = null

        try {
            while (true) {
                val pinnedAddr = resolvePinnedPublicAddress(currentUrl, allowedServerHost)
                val baseFactory = HttpsURLConnection.getDefaultSSLSocketFactory()
                conn = (currentUrl.openConnection() as HttpsURLConnection).apply {
                    sslSocketFactory = PinnedSocketFactory(baseFactory, pinnedAddr, currentUrl.host)
                    hostnameVerifier = HttpsURLConnection.getDefaultHostnameVerifier()
                    instanceFollowRedirects = false
                    requestMethod = "GET"
                    connectTimeout = 15_000
                    readTimeout = 15_000
                    setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; PulseGif/1.0)")
                    setRequestProperty("Accept", "video/mp4,video/*,application/octet-stream")
                }
                val code = conn.responseCode
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    val location = conn.getHeaderField("Location")
                        ?: throw IllegalStateException("Redirect missing location.")
                    conn.disconnect()
                    if (hops >= maxRedirects) {
                        throw IllegalStateException("Too many redirects.")
                    }
                    currentUrl = URL(currentUrl, location)
                    hops += 1
                    continue
                }
                if (code != 200) {
                    throw IllegalStateException("Video unavailable.")
                }
                break
            }

            val contentLen = conn!!.contentLengthLong
            if (contentLen > maxMp4Bytes) {
                throw IllegalStateException("Video exceeds size limit.")
            }
            if (!isAllowedContentType(conn.contentType)) {
                throw IllegalStateException("Unsupported video format.")
            }

            // Read & verify first 8 bytes (MP4 ftyp signature) BEFORE creating MediaStore entry
            val buffered = BufferedInputStream(conn.inputStream, 16 * 1024)
            val prefix = ByteArray(8)
            var prefixRead = 0
            while (prefixRead < 8) {
                if (Thread.currentThread().isInterrupted) {
                    throw InterruptedException("Cancelled")
                }
                val n = buffered.read(prefix, prefixRead, 8 - prefixRead)
                if (n == -1) break
                prefixRead += n
            }
            if (!hasFtypSignature(prefix, prefixRead)) {
                throw IllegalStateException("Unsupported video format.")
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, filename)
                    put(MediaStore.Downloads.MIME_TYPE, "video/mp4")
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/PulseGIF")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create download entry.")
                try {
                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(prefix, 0, prefixRead)
                        copyBounded(buffered, out, prefixRead.toLong())
                    } ?: throw IllegalStateException("Could not open output stream.")
                    val done = ContentValues().apply {
                        put(MediaStore.Downloads.IS_PENDING, 0)
                    }
                    contentResolver.update(uri, done, null, null)
                    return uri.toString()
                } catch (e: Exception) {
                    contentResolver.delete(uri, null, null)
                    throw e
                }
            } else {
                @Suppress("DEPRECATION")
                val downloadsDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "PulseGIF",
                )
                if (!downloadsDir.exists()) downloadsDir.mkdirs()
                val outFile = File(downloadsDir, filename)
                try {
                    FileOutputStream(outFile).use { out ->
                        out.write(prefix, 0, prefixRead)
                        copyBounded(buffered, out, prefixRead.toLong())
                    }
                    MediaScannerConnection.scanFile(
                        this,
                        arrayOf(outFile.absolutePath),
                        arrayOf("video/mp4"),
                        null,
                    )
                    return outFile.absolutePath
                } catch (e: Exception) {
                    outFile.delete()
                    throw e
                }
            }
        } finally {
            conn?.disconnect()
        }
    }

    private fun copyBounded(input: InputStream, output: OutputStream, initialBytes: Long) {
        val buf = ByteArray(16 * 1024)
        var total = initialBytes
        input.use { stream ->
            while (true) {
                if (Thread.currentThread().isInterrupted) {
                    throw InterruptedException("Cancelled")
                }
                val read = stream.read(buf)
                if (read == -1) break
                total += read
                if (total > maxMp4Bytes) {
                    throw IllegalStateException("Video exceeds size limit.")
                }
                output.write(buf, 0, read)
            }
        }
    }
}
