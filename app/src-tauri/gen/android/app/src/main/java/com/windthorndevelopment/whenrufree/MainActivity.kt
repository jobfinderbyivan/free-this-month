package com.windthorndevelopment.whenrufree

import android.content.Intent
import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import homedock.HomeDock

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onResume() {
    super.onResume()
    HomeDock.check(this)  // at home, fetches a newer build of this app from Home Dock on the owner's PC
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
