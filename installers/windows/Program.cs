using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
namespace RecoilX;
internal static class Program {
 [STAThread] static void Main(){ApplicationConfiguration.Initialize();Application.Run(new GameWindow());}
}
sealed class GameWindow:Form {
 readonly WebView2 view=new(){Dock=DockStyle.Fill};
 readonly Uri origin=new("https://recoil-x.alwaysdata.net/");
 int navigation;
 bool SameOrigin(string url)=>Uri.TryCreate(url,UriKind.Absolute,out var u)&&u.Scheme==origin.Scheme&&u.IdnHost==origin.IdnHost&&u.Port==origin.Port;
 static string MicrophoneQuestion()=>System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName switch {
  "ar"=>"هل تسمح للعبة RECOIL X باستخدام الميكروفون لهذه المحادثة؟",
  "es"=>"¿Permitir que RECOIL X use el micrófono durante esta sesión de voz?",
  "fr"=>"Autoriser RECOIL X à utiliser votre micro pour cette session vocale ?",
  "tr"=>"RECOIL X bu sesli sohbet için mikrofonu kullanabilsin mi?",
  _=>"Allow RECOIL X to use your microphone for this voice session?"
 };
 public GameWindow(){Icon=System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!);Text="RECOIL X";Width=1280;Height=800;MinimumSize=new Size(640,360);StartPosition=FormStartPosition.CenterScreen;Controls.Add(view);Shown+=async(_,_)=>await Initialize();KeyPreview=true;KeyDown+=(_,e)=>{if(e.KeyCode==Keys.F11){if(FormBorderStyle==FormBorderStyle.None){FormBorderStyle=FormBorderStyle.Sizable;WindowState=FormWindowState.Normal;}else{FormBorderStyle=FormBorderStyle.None;WindowState=FormWindowState.Maximized;}e.Handled=true;}};}
 async Task Initialize(){try{
  var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RecoilX","LiveWebView");
  var env=await CoreWebView2Environment.CreateAsync(userDataFolder:dir);await view.EnsureCoreWebView2Async(env);
  var web=view.CoreWebView2;web.Settings.AreDevToolsEnabled=false;web.Settings.AreHostObjectsAllowed=false;web.Settings.IsStatusBarEnabled=false;
  web.NavigationStarting+=(_,e)=>{if(!SameOrigin(e.Uri))e.Cancel=true;else navigation++;};web.NewWindowRequested+=(_,e)=>{e.Handled=true;};
  web.PermissionRequested+=(_,e)=>{
   e.SavesInProfile=false;
   e.State=CoreWebView2PermissionState.Deny;
   if(e.PermissionKind!=CoreWebView2PermissionKind.Microphone||!SameOrigin(e.Uri)||!SameOrigin(web.Source))return;
   var page=navigation;
   var deferral=e.GetDeferral();
   // Show the modal prompt after returning from the WebView2 event handler.
   BeginInvoke(new Action(()=>{
    try{
     if(!IsDisposed && page==navigation && MessageBox.Show(this,MicrophoneQuestion(),
        "RECOIL X",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes
        && page==navigation && SameOrigin(web.Source))e.State=CoreWebView2PermissionState.Allow;
    }finally{deferral.Complete();}
   }));
  };
  web.DownloadStarting+=(_,e)=>{e.Cancel=true;};
  web.NavigationCompleted+=(_,e)=>{Text=e.IsSuccess?"RECOIL X":"RECOIL X — could not reach game server";};
  web.Navigate(origin.AbsoluteUri);
 }catch(Exception ex){MessageBox.Show("Install the Microsoft Edge WebView2 Runtime and check your internet connection.\n"+ex.Message,"RECOIL X",MessageBoxButtons.OK,MessageBoxIcon.Warning);Close();}}
}