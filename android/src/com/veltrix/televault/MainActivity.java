package com.veltrix.televault;
import android.app.Activity;import android.content.*;import android.net.Uri;import android.os.*;
import android.util.Base64;import android.webkit.*;import android.widget.Toast;
import java.io.*;
public class MainActivity extends Activity{
  WebView web;ValueCallback<Uri[]> chooser;
  public class Bridge{ @JavascriptInterface public void saveBase64(String name,String b64){
    try{byte[] data=Base64.decode(b64,Base64.DEFAULT);
      File dir=Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
      File out=new File(dir,name.replaceAll("[^A-Za-z0-9._-]","_"));
      try(FileOutputStream fos=new FileOutputStream(out)){fos.write(data);}
      runOnUiThread(()->Toast.makeText(MainActivity.this,"Saved to Downloads: "+out.getName(),Toast.LENGTH_LONG).show());
    }catch(Exception e){runOnUiThread(()->Toast.makeText(MainActivity.this,"Save failed: "+e.getMessage(),Toast.LENGTH_LONG).show());}
  }}
  @Override protected void onCreate(Bundle b){super.onCreate(b);
    web=new WebView(this);setContentView(web);
    WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);s.setAllowFileAccess(true);s.setMediaPlaybackRequiresUserGesture(false);
    web.addJavascriptInterface(new Bridge(),"TeleVaultAndroid");
    web.setWebChromeClient(new WebChromeClient(){
      @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
        chooser=cb;Intent i=p.createIntent();i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        try{startActivityForResult(i,42);}catch(Exception e){chooser=null;return false;}return true;}
    });
    web.setDownloadListener((url,ua,cd,mime,len)->{
      String js="(async()=>{try{const r=await fetch('"+url+"');const bl=await r.blob();const rd=new FileReader();"+
        "rd.onload=()=>TeleVaultAndroid.saveBase64(document.title||'televault-file',rd.result.split(',')[1]);rd.readAsDataURL(bl);}catch(e){}})()";
      // filename: page sets window.__tdvName before click when possible
      web.evaluateJavascript("window.__tdvName||''",name->{
        String n=name==null?"":name.replace("\"","");
        String js2=js.replace("document.title||'televault-file'","'"+(n.isEmpty()?"televault-file":n)+"'");
        web.evaluateJavascript(js2,null);});
    });
    web.setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
        String u=r.getUrl().toString();
        if(u.startsWith("file:///android_asset"))return false;
        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(u)));}catch(Exception e){}
        return true;}
    });
    if(b!=null)web.restoreState(b);else web.loadUrl("file:///android_asset/index.html");
  }
  @Override protected void onActivityResult(int req,int res,Intent data){super.onActivityResult(req,res,data);
    if(req==42&&chooser!=null){Uri[] uris=null;
      if(res==RESULT_OK&&data!=null){if(data.getClipData()!=null){int n=data.getClipData().getItemCount();uris=new Uri[n];
        for(int i=0;i<n;i++)uris[i]=data.getClipData().getItemAt(i).getUri();}
        else if(data.getData()!=null)uris=new Uri[]{data.getData()};}
      chooser.onReceiveValue(uris);chooser=null;}}
  @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
  @Override protected void onSaveInstanceState(Bundle o){super.onSaveInstanceState(o);web.saveState(o);}
}
