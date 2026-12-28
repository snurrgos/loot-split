using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LootSplit
{
    /// <summary>A window around Loot Split's own page. Closing it closes the program and its service. While a split is open it asks first, and can go on beside the clock.</summary>
    sealed class MainWindow : Form
    {
        readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
        readonly NotifyIcon tray;
        readonly System.Windows.Forms.Timer look = new System.Windows.Forms.Timer { Interval = 2000 };
        readonly RegisteredWaitHandle showWait, closeWait;
        bool ending, asking, ready, browser; int silent;

        public MainWindow(WaitHandle show, WaitHandle close)
        {
            Text = "Loot Split"; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); ClientSize = new Size(1280, 900); MinimumSize = new Size(420, 500); StartPosition = FormStartPosition.CenterScreen;
            Controls.Add(view);
            var menu = new ContextMenuStrip(); menu.Items.Add("Open Loot Split", null, async (s, e) => await Open()); menu.Items.Add("Quit", null, async (s, e) => await End(by: "clock"));
            tray = new NotifyIcon { Icon = Icon, Text = "Loot Split", ContextMenuStrip = menu, Visible = true }; tray.DoubleClick += async (s, e) => await Open();
            _ = Handle;   // so that the two signals can reach this window from the first moment
            showWait = ThreadPool.RegisterWaitForSingleObject(show, (s, t) => Post(async () => await Open()), null, -1, false);
            closeWait = ThreadPool.RegisterWaitForSingleObject(close, (s, t) => Post(async () => await End("update")), null, -1, false);
            look.Tick += async (s, e) => { silent = await Server.Answers() ? 0 : silent + 1; if (silent >= 8 && !Visible && ready) Finish(); };
            Load += async (s, e) => await Begin();
        }

        void Post(Action a) { try { BeginInvoke(a); } catch (InvalidOperationException) { } }

        async Task Begin()
        {
            if (!await Server.Start()) { MessageBox.Show(this, "Loot Split could not start. Another program may use the same port (4500), or a part of it is missing.\n\nWhat happened is in log.txt, in the folder LootSplit in your user folder.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); Finish(); return; }
            try
            {
                string own = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LootSplit", "Window");
                await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, own, new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required")));   // so "your turn" is heard before the first press in this window too
            }
            catch (WebView2RuntimeNotFoundException) { browser = true; ready = true; look.Start(); Hide(); Outside(Server.Page); return; }   // then it is an ordinary page in the browser, as before
            var web = view.CoreWebView2; var s = web.Settings;
            s.AreDevToolsEnabled = false; s.AreHostObjectsAllowed = false; s.IsWebMessageEnabled = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.IsStatusBarEnabled = false;
            /* this window shows Loot Split and nothing else. Links go to the normal browser */
            web.NavigationStarting += (x, e) => { if (!Own(e.Uri)) { e.Cancel = true; Outside(e.Uri); } };
            web.NewWindowRequested += (x, e) => { e.Handled = true; Outside(e.Uri); };
            web.DownloadStarting += (x, e) => e.Cancel = true;
            web.PermissionRequested += (x, e) => { if (e.PermissionKind != CoreWebView2PermissionKind.ClipboardRead) e.State = CoreWebView2PermissionState.Deny; };
            /* Quit in the menu of the page: the program behind it is gone, so no window stays that says so. The words are OVER in app/pages/app.js */
            web.DocumentTitleChanged += (x, e) => { Text = web.DocumentTitle; if (Text == "Loot Split is closed" || Text == "Loot Split is uninstalled") Post(Finish); };
            web.Navigate(Server.Page); ready = true; look.Start();
        }

        static bool Own(string address) => address.StartsWith(Server.Page, StringComparison.Ordinal);
        static void Outside(string address)
        {
            if (!Uri.TryCreate(address, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps && !Own(address)) return;
            try { using (Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true })) { } } catch (System.ComponentModel.Win32Exception) { MessageBox.Show("Your browser could not be opened. Type this address in it yourself:\n\n" + u.AbsoluteUri, "Loot Split", MessageBoxButtons.OK, MessageBoxIcon.Information); }
        }

        async Task Open()
        {
            if (ready && silent > 0 && !await Server.Answers()) { await Server.Start(); silent = 0; if (!browser) view.CoreWebView2.Navigate(Server.Page); }
            if (browser) { Outside(Server.Page); return; }
            Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate();
        }

        /// <summary>The cross. Nothing open: it closes, and the service with it. Something open: asked first. The split is kept either way.</summary>
        async Task AskToClose()
        {
            if (asking || ending) return; asking = true;
            try
            {
                if (!await Server.Busy()) { await End(by: "window"); return; }
                using var ask = new CloseWindow(Icon); var said = ask.ShowDialog(this);
                if (said == DialogResult.Yes) await End(by: "window");
                else if (said == DialogResult.No) { Hide(); tray.ShowBalloonTip(5000, "Loot Split is still on", "Your split goes on. Open it or quit it with the icon beside the clock.", ToolTipIcon.Info); }
            }
            finally { asking = false; }
        }

        async Task End(string why = "quit", string by = "") { if (ending) return; ending = true; Hide(); await Server.Quit(why, by); Finish(); }
        void Finish() { ending = true; tray.Visible = false; Close(); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!ending && e.CloseReason == CloseReason.UserClosing)
            {
                /* silent: the service did not answer lately. It can still be running, so it is told to stop too. Until 2.7 only the window went then */
                bool quiet = silent >= 2; e.Cancel = true; Post(async () => { if (quiet) await End(by: "window"); else await AskToClose(); });
            }
            base.OnFormClosing(e);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { look.Dispose(); showWait.Unregister(null); closeWait.Unregister(null); tray.Dispose(); view.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
