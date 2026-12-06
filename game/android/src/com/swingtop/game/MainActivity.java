package com.swingtop.game;
import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
 private WebView game;
 @Override public void onCreate(Bundle saved) {
  super.onCreate(saved);
  setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
  // draw under the notch too; the page keeps its UI clear of it with env(safe-area-inset-*)
  if (Build.VERSION.SDK_INT >= 28) {
   WindowManager.LayoutParams lp = getWindow().getAttributes();
   lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
   getWindow().setAttributes(lp);
  }
  game = new WebView(this);
  game.setBackgroundColor(Color.rgb(29, 35, 64));
  WebSettings s = game.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setMediaPlaybackRequiresUserGesture(false);
  game.setWebChromeClient(new WebChromeClient());
  game.setWebViewClient(new WebViewClient() {
   @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
  });
  setContentView(game);
  hideBars();
  game.loadUrl("file:///android_asset/game.html");
 }
 private void hideBars() {
  game.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
   | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
   | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
 }
 @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) hideBars(); }
 @Override protected void onPause() { super.onPause(); game.evaluateJavascript("window.onBack&&window.__game&&(window.__game.state==='play'||window.__game.state==='countdown')&&window.onBack()", null); game.onPause(); }
 @Override protected void onResume() { super.onResume(); if (game != null) { game.onResume(); hideBars(); } }
 @Override public void onBackPressed() {
  game.evaluateJavascript("window.onBack?String(window.onBack()):'false'", new ValueCallback<String>() {
   @Override public void onReceiveValue(String v) { if (v == null || !v.contains("true")) moveTaskToBack(true); }
  });
 }
}
