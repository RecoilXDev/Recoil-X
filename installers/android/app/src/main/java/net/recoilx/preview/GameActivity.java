package net.recoilx.preview;
import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.net.Uri;
import android.view.View;
import android.webkit.*;
public final class GameActivity extends Activity {
 private WebView web; private Uri origin; private boolean errorShowing, compatibilityChecked;
 private static final int MICROPHONE = 41;
 private PermissionRequest pendingMic;
 private AlertDialog micDialog;
 private boolean systemPrompt, inForeground;

 private boolean gameMicrophone(PermissionRequest request) {
  String[] resources = request.getResources();
  return inForeground && !isFinishing() && web != null && web.getUrl() != null
    && "https".equals(origin.getScheme()) && allowed(request.getOrigin())
    && allowed(Uri.parse(web.getUrl())) && resources.length == 1
    && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]);
 }
 private void finishMic(boolean consent) {
  PermissionRequest request = pendingMic;
  pendingMic = null;
  if (micDialog != null) { micDialog.dismiss(); micDialog = null; }
  if (request == null) return;
  if (consent && gameMicrophone(request) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
   request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
  else request.deny();
 }
 private void requestMic(PermissionRequest request) {
  if (pendingMic != null || systemPrompt || !gameMicrophone(request)) { request.deny(); return; }
  pendingMic = request;
  if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
   systemPrompt = true;
   requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MICROPHONE);
  } else {
   micDialog = new AlertDialog.Builder(this).setMessage("Allow RECOIL X to use your microphone for this voice session?")
    .setNegativeButton(android.R.string.cancel,(d,w)->finishMic(false))
    .setPositiveButton(android.R.string.ok,(d,w)->finishMic(true)).setOnCancelListener(d->finishMic(false)).show();
  }
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
  super.onRequestPermissionsResult(code,permissions,results);
  if (code == MICROPHONE) {
   systemPrompt = false;
   finishMic(results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED);
  }
 }
 private void browserFallback(){try{startActivity(new Intent(Intent.ACTION_VIEW,origin));}catch(Exception e){new AlertDialog.Builder(this).setMessage("Install or update Chrome or another modern browser, then open RECOIL X.").setPositiveButton("OK",null).show();}}
 private void showError(String message){if(isFinishing()||errorShowing)return;errorShowing=true;AlertDialog dialog=new AlertDialog.Builder(this).setMessage(message).setPositiveButton("Retry",(d,w)->{compatibilityChecked=false;if(web!=null)web.loadUrl(origin.toString());}).setNeutralButton("Open browser",(d,w)->browserFallback()).setNegativeButton("Exit",(d,w)->finish()).create();dialog.setOnDismissListener(d->errorShowing=false);dialog.show();}
 private int port(Uri u){return u.getPort()!=-1?u.getPort():"https".equals(u.getScheme())?443:80;}
 private boolean allowed(Uri u){return u!=null&&origin.getScheme().equals(u.getScheme())&&origin.getHost().equalsIgnoreCase(u.getHost()==null?"":u.getHost())&&port(origin)==port(u);}
 @Override public void onCreate(Bundle state){super.onCreate(state);origin=Uri.parse(BuildConfig.GAME_URL);
  if(!"https".equals(origin.getScheme())&&!(BuildConfig.DEBUG&&"10.0.2.2".equals(origin.getHost()))){new AlertDialog.Builder(this).setMessage("A secure game server is required.").setPositiveButton("Close",(d,w)->finish()).show();return;}
  web=new WebView(this);setContentView(web);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setDefaultTextEncodingName("UTF-8");s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setSupportMultipleWindows(false);s.setSupportZoom(false);s.setBuiltInZoomControls(false);s.setDisplayZoomControls(false);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setMediaPlaybackRequiresUserGesture(true);
  CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);WebView.setWebContentsDebuggingEnabled(false);
  web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){return !allowed(request.getUrl());}@Override public boolean shouldOverrideUrlLoading(WebView v,String url){return !allowed(Uri.parse(url));}
   @Override public void onPageStarted(WebView v,String url,Bitmap icon){finishMic(false);}
   @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError error){if(req.isForMainFrame())showError("Could not reach RECOIL X. Check your internet connection or update Android System WebView.");}
   @Override public void onPageFinished(WebView v,String url){if(compatibilityChecked||!allowed(Uri.parse(url)))return;compatibilityChecked=true;v.evaluateJavascript("(function(){try{new Function('return ({a:1})?.a ?? 0');return !!(window.Promise&&window.fetch&&Element.prototype.replaceChildren&&document.createElement('canvas').getContext('webgl'));}catch(e){return false;}})()",result->{if(!"true".equals(result))showError("Your WebView lacks required browser features. Update Android System WebView or Chrome, or try the game in your browser.");});}
   @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){if(Build.VERSION.SDK_INT>=26){finishMic(false);setContentView(new View(GameActivity.this));v.destroy();web=null;new AlertDialog.Builder(GameActivity.this).setMessage("The Android WebView renderer stopped. Restart the game or open in your browser.").setPositiveButton("Restart",(d,w)->recreate()).setNeutralButton("Open browser",(d,w)->browserFallback()).setNegativeButton("Exit",(d,w)->finish()).show();return true;}return false;}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public void onPermissionRequest(PermissionRequest request){requestMic(request);}
   @Override public void onPermissionRequestCanceled(PermissionRequest request){
    if(pendingMic==request){pendingMic=null;finishMic(false);}
   }
  });hideBars();web.loadUrl(origin.toString());
 }
 private void hideBars(){getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);}
 @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)hideBars();}
 @Override protected void onStart(){super.onStart();inForeground=true;}
 @Override protected void onStop(){inForeground=false;finishMic(false);if(web!=null)web.evaluateJavascript("window.RXB2Voice?.stop()",null);super.onStop();}
 @Override protected void onPause(){super.onPause();if(web!=null)web.onPause();}
 @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();}
 @Override protected void onDestroy(){finishMic(false);if(web!=null){web.stopLoading();web.destroy();web=null;}super.onDestroy();}
 @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else new AlertDialog.Builder(this).setMessage("Exit RECOIL X?").setPositiveButton("Exit",(d,w)->finish()).setNegativeButton("Cancel",null).show();}
}
