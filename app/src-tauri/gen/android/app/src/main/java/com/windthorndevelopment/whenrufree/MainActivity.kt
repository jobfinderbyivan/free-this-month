package com.windthorndevelopment.whenrufree

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import homedock.HomeDock

class MainActivity : TauriActivity() {
  private var web: WebView? = null  // not there yet on the first onResume

  override fun onCreate(savedInstanceState: Bundle?) {
    // The page is always dark, so the clock, battery and navigation icons are always light, whatever the phone's theme.
    enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    web = webView
  }

  override fun onResume() {
    super.onResume()
    HomeDock.check(this)  // at home, fetches a newer build of this app from Home Dock on the owner's PC
    // Opened with no connection before any offline copy was kept, the WebView shows its own error page, which never tries
    // again. Coming back to the app tries again; a page still loading, or the site itself, is left alone.
    web?.evaluateJavascript("document.readyState == 'complete' && !document.getElementById('app')") { if (it == "true") web?.reload() }
  }

  override fun onStop() {
    super.onStop()
    HomeDock.away(this)  // installs a fetched build now the app is off screen
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }
}
