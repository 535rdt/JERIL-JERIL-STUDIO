package com.jeriljeril.studio

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream

class MainActivity : Activity() {

  private lateinit var webView: WebView
  private var filePathCallback: ValueCallback<Array<Uri>>? = null

  companion object {
    private const val VIRTUAL_HOST = "jeril.studio.local"
    private const val ENTRY_URL = "https://$VIRTUAL_HOST/index.html"
    private const val FILE_CHOOSER_REQUEST_CODE = 1001
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    @Suppress("DEPRECATION")
    window.statusBarColor = Color.WHITE
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.WHITE

    val container = FrameLayout(this).apply {
      setBackgroundColor(Color.WHITE)
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    }

    webView = WebView(this)
    container.addView(
      webView,
      FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
    )
    setContentView(container)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.setDecorFitsSystemWindows(true)
      window.insetsController?.setSystemBarsAppearance(
        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
          WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
          WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      )
      container.setOnApplyWindowInsetsListener { v: View, insets: WindowInsets ->
        val bars = insets.getInsets(
          WindowInsets.Type.systemBars() or
            WindowInsets.Type.displayCutout() or
            WindowInsets.Type.ime()
        )
        v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
        WindowInsets.CONSUMED
      }
    } else {
      @Suppress("DEPRECATION")
      container.setOnApplyWindowInsetsListener { v: View, insets: WindowInsets ->
        v.setPadding(
          insets.systemWindowInsetLeft,
          insets.systemWindowInsetTop,
          insets.systemWindowInsetRight,
          insets.systemWindowInsetBottom
        )
        insets.consumeSystemWindowInsets()
      }
    }
    container.requestApplyInsets()

    val settings = webView.settings
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.databaseEnabled = true
    settings.allowFileAccess = true
    settings.allowContentAccess = true
    settings.useWideViewPort = true
    settings.loadWithOverviewMode = false
    settings.setSupportZoom(false)
    settings.builtInZoomControls = false
    settings.displayZoomControls = false
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    settings.mediaPlaybackRequiresUserGesture = false

    webView.addJavascriptInterface(JerilAndroidBridge(this, webView), "JerilAndroidBridge")

    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?
      ): WebResourceResponse? {
        val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
        if ("https" == uri.scheme && VIRTUAL_HOST == uri.host) {
          return serveLocalAsset(uri.path)
        }
        return super.shouldInterceptRequest(view, request)
      }

      override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?
      ): Boolean {
        val uri = request?.url ?: return false
        if (uri.host == VIRTUAL_HOST) return false
        val scheme = uri.scheme ?: ""
        if (scheme == "http" || scheme == "https") {
          try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
          } catch (_: Exception) {
          }
          return true
        }
        return false
      }
    }

    webView.webChromeClient = object : WebChromeClient() {
      override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?
      ): Boolean {
        this@MainActivity.filePathCallback?.onReceiveValue(null)
        this@MainActivity.filePathCallback = filePathCallback

        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "image/*"
        }
        return try {
          startActivityForResult(
            Intent.createChooser(intent, "Select Product Photo"),
            FILE_CHOOSER_REQUEST_CODE
          )
          true
        } catch (_: Exception) {
          this@MainActivity.filePathCallback = null
          false
        }
      }
    }

    if (savedInstanceState != null) {
      webView.restoreState(savedInstanceState)
    } else {
      webView.loadUrl(ENTRY_URL)
    }
  }

  private fun serveLocalAsset(rawPath: String?): WebResourceResponse {
    var cleanPath = (rawPath ?: "/").trimStart('/')
    if (cleanPath.isEmpty()) {
      cleanPath = "index.html"
    }
    val assetPath = "www/$cleanPath"
    return try {
      val stream = assets.open(assetPath)
      val headers = mapOf("Access-Control-Allow-Origin" to "*")
      WebResourceResponse(guessMimeType(cleanPath), "UTF-8", 200, "OK", headers, stream)
    } catch (_: Exception) {
      val notFound = ByteArrayInputStream("Not found".toByteArray())
      WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), notFound)
    }
  }

  private fun guessMimeType(path: String): String {
    val lower = path.lowercase()
    return when {
      lower.endsWith(".html") -> "text/html"
      lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript"
      lower.endsWith(".css") -> "text/css"
      lower.endsWith(".svg") -> "image/svg+xml"
      lower.endsWith(".png") -> "image/png"
      lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
      lower.endsWith(".webp") -> "image/webp"
      lower.endsWith(".json") -> "application/json"
      lower.endsWith(".woff2") -> "font/woff2"
      else -> "application/octet-stream"
    }
  }

  @Deprecated("Handled via Activity onActivityResult for WebChromeClient compatibility")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
      val results = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
        ?: if (resultCode == RESULT_OK && data?.data != null) arrayOf(data.data!!) else null
      filePathCallback?.onReceiveValue(results)
      filePathCallback = null
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    webView.saveState(outState)
  }

  @Deprecated("Standard WebView back navigation")
  override fun onBackPressed() {
    if (::webView.isInitialized && webView.canGoBack()) {
      webView.goBack()
    } else {
      @Suppress("DEPRECATION")
      super.onBackPressed()
    }
  }

  private class JerilAndroidBridge(
    private val activity: Activity,
    private val webView: WebView
  ) {

    @JavascriptInterface
    fun saveBase64File(base64Data: String, fileName: String, mimeType: String): String {
      val cleanBase64 = if (base64Data.contains(",")) {
        base64Data.substringAfter(",")
      } else {
        base64Data
      }
      val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
      val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifEmpty {
        "jeril-studio-file"
      }

      val displayLocation: String = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, safeName)
          put(MediaStore.Downloads.MIME_TYPE, mimeType)
          put(
            MediaStore.Downloads.RELATIVE_PATH,
            Environment.DIRECTORY_DOWNLOADS + File.separator + "JERIL STUDIO"
          )
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val resolver = activity.contentResolver
        val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: throw IllegalStateException("Could not create Download entry")
        resolver.openOutputStream(itemUri)?.use { out ->
          out.write(bytes)
        } ?: throw IllegalStateException("Could not write file")
        values.clear()
        values.put(MediaStore.Downloads.IS_PENDING, 0)
        resolver.update(itemUri, values, null, null)
        "Downloads/JERIL STUDIO/$safeName"
      } else {
        @Suppress("DEPRECATION")
        val dir = File(
          Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
          "JERIL STUDIO"
        )
        if (!dir.exists()) dir.mkdirs()
        val outFile = File(dir, safeName)
        FileOutputStream(outFile).use { it.write(bytes) }
        outFile.absolutePath
      }

      activity.runOnUiThread {
        Toast.makeText(
          activity,
          "Saved to $displayLocation",
          Toast.LENGTH_LONG
        ).show()
      }
      return displayLocation
    }

    @JavascriptInterface
    fun printPage() {
      activity.runOnUiThread {
        val printManager = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
        if (printManager == null) {
          Toast.makeText(activity, "Print service unavailable", Toast.LENGTH_SHORT).show()
          return@runOnUiThread
        }
        val adapter = webView.createPrintDocumentAdapter("JERIL&JERIL STUDIO")
        printManager.print(
          "JERIL&JERIL STUDIO Label",
          adapter,
          PrintAttributes.Builder().build()
        )
      }
    }
  }
}
