using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
namespace RecoilX;
internal static class Program {
 [STAThread] static void Main(){ApplicationConfiguration.Initialize();Application.Run(new GameWindow());}
}
sealed class GameWindow:Form {
 readonly WebView2 view=new(){Dock=DockStyle.Fill};
 readonly Uri origin=new("https://recoil-x.alwaysdata.net/");
 static bool Valid(Uri u)=>u.IsAbsoluteUri&&string.IsNullOrEmpty(u.UserInfo)&&string.IsNullOrEmpty(u.Query)&&string.IsNullOrEmpty(u.Fragment)&&u.AbsolutePath=="/"&&(u.Scheme=="https"||u.Scheme=="http"&&u.IsLoopback);
 bool SameOrigin(string url)=>Uri.TryCreate(url,UriKind.Absolute,out var u)&&u.Scheme==origin.Scheme&&u.IdnHost==origin.IdnHost&&u.Port==origin.Port;
 public GameWindow(){Icon=System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!);Text="RECOIL X";Width=1280;Height=800;MinimumSize=new Size(640,360);StartPosition=FormStartPosition.CenterScreen;Controls.Add(view);Shown+=async(_,_)=>await Initialize();KeyPreview=true;KeyDown+=(_,e)=>{if(e.KeyCode==Keys.F11){if(FormBorderStyle==FormBorderStyle.None){FormBorderStyle=FormBorderStyle.Sizable;WindowState=FormWindowState.Normal;}else{FormBorderStyle=FormBorderStyle.None;WindowState=FormWindowState.Maximized;}e.Handled=true;}};}
 async Task Initialize(){try{
  var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RecoilX","LiveWebView");
  var env=await CoreWebView2Environment.CreateAsync(userDataFolder:dir);await view.EnsureCoreWebView2Async(env);
  var web=view.CoreWebView2;web.Settings.AreDevToolsEnabled=false;web.Settings.AreHostObjectsAllowed=false;web.Settings.IsStatusBarEnabled=false;
  web.NavigationStarting+=(_,e)=>{if(!SameOrigin(e.Uri))e.Cancel=true;};web.NewWindowRequested+=(_,e)=>{e.Handled=true;};
  web.PermissionRequested+=(_,e)=>{e.State=CoreWebView2PermissionState.Deny;};web.DownloadStarting+=(_,e)=>{e.Cancel=true;};
  web.NavigationCompleted+=(_,e)=>{Text=e.IsSuccess?"RECOIL X":"RECOIL X — could not reach game server";};
  web.Navigate(origin.AbsoluteUri);
 }catch(Exception ex){MessageBox.Show("Install the Microsoft Edge WebView2 Runtime and check your internet connection.\n"+ex.Message,"RECOIL X",MessageBoxButtons.OK,MessageBoxIcon.Warning);Close();}}
}