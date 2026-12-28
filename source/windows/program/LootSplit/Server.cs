using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace LootSplit
{
    /// <summary>The program behind the window: loot-split.js on Node.js. It keeps the split, also while the window is closed.</summary>
    static class Server
    {
        public const string Page = "http://127.0.0.1:4500/";
        static readonly HttpClient Http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(3) };
        static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "LootSplit");
        static string OldProgram => Path.Combine(Data, "app");

        public static async Task<bool> Answers()
        {
            try { return (await Http.GetStringAsync(Page + "status").ConfigureAwait(false)).Contains("\"app\":\"loot-split\""); }
            catch (HttpRequestException) { return false; }
            catch (TaskCanceledException) { return false; }
        }

        /// <summary>A split or a party page is open, so closing asks first.</summary>
        public static async Task<bool> Busy()
        {
            try { return (await Http.GetStringAsync(Page + "status").ConfigureAwait(false)).Contains("\"open\":true"); }
            catch (HttpRequestException) { return false; }
            catch (TaskCanceledException) { return false; }
        }

        /// <summary>For the installer. true: nothing of it runs any more.</summary>
        public static async Task<bool> Close()
        {
            if (!await Answers().ConfigureAwait(false)) return true;
            await Quit("update").ConfigureAwait(false);
            return !await Answers().ConfigureAwait(false);
        }

        /// <summary>false: it does not start.</summary>
        public static async Task<bool> Start()
        {
            if (Directory.Exists(OldProgram)) await MoveOver();
            if (await Answers()) return true;
            var how = new ProcessStartInfo(Path.Combine(Program.Folder, "node.exe"), "\"" + Path.Combine(Program.Folder, "loot-split.js") + "\" --no-window")
            { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Program.Folder };
            how.EnvironmentVariables["LOOT_SPLIT_SHELL"] = Path.Combine(Program.Folder, "LootSplit.exe");
            how.EnvironmentVariables.Remove("NODE_OPTIONS");   // nobody else's settings for Node.js count here
            using (Process.Start(how)) { }
            for (int i = 0; i < 60; i++) { if (await Answers()) return true; await Task.Delay(250); }
            return false;
        }

        /// <summary>by: what was pressed, for the log. "window" = its window was closed, "clock" = Quit beside the clock.</summary>
        public static async Task Quit(string why = "quit", string by = "")
        {
            string key = ""; try { key = File.ReadAllText(Path.Combine(Data, "key.txt")).Trim(); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            /* asked again while it still answers: one question can get lost, for example right after the PC slept */
            int missed = 0; for (int i = 0; i < 40; i++)
            {
                if (i % 8 == 0)
                {
                    using var ask = new HttpRequestMessage(HttpMethod.Post, Page + "quit") { Content = new StringContent("{\"why\":\"" + why + "\",\"by\":\"" + by + "\"}", Encoding.UTF8, "application/json") };
                    ask.Headers.TryAddWithoutValidation("X-Loot-Split-Key", key);
                    try { using (await Http.SendAsync(ask).ConfigureAwait(false)) { } } catch (HttpRequestException) { } catch (TaskCanceledException) { }
                }
                missed = await Answers().ConfigureAwait(false) ? 0 : missed + 1; if (missed == 3) return;   // one missing answer does not mean that it is gone
                await Task.Delay(250).ConfigureAwait(false);
            }
        }

        /// <summary>
        /// From version 22 and older, once. Splits, history and settings stay where they are. Only the old program, its icon and
        /// its line under Settings, Apps go. Its own uninstaller is never run: that one deletes the splits.
        /// </summary>
        static async Task MoveOver()
        {
            if (File.Exists(Path.Combine(OldProgram, "loot-split.js"))) { if (await Answers()) await Quit("update"); await Task.Delay(1000); }
            try
            {
                string icon = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Loot Split.lnk");
                if (File.Exists(icon)) File.Delete(icon);   // the new one is on the desktop of all users
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\LootSplit", false);
                foreach (string f in new[] { "loot-split.js", "loot-split-before.js", "loot-split-new.js", "start.vbs", "install.ps1", "loot-split.ico", "node.exe" }) File.Delete(Path.Combine(OldProgram, f));
                File.Delete(Path.Combine(Data, "listen.ps1"));
                if (Directory.GetFileSystemEntries(OldProgram).Length == 0) Directory.Delete(OldProgram);
            }
            catch (IOException) { } catch (UnauthorizedAccessException) { }   // tried again at the next start
        }
    }
}
