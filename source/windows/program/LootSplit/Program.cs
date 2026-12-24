using System;
using System.ComponentModel;
using System.ServiceProcess;
using System.Threading;
using System.Windows.Forms;

namespace LootSplit
{
    static class Program
    {
        public static readonly string Folder = AppDomain.CurrentDomain.BaseDirectory;

        [STAThread]
        static int Main(string[] args)
        {
            if (args.Length > 0 && args[0] == "--listen") return Listen(args);
            using var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LootSplit.Show");
            using var close = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LootSplit.Close");
            using var only = new Mutex(true, @"Local\LootSplit.Window", out bool first);
            if (args.Length > 0 && args[0] == "--close")   // the installer asks this before it replaces files
            {
                if (first) return Server.Close().GetAwaiter().GetResult() ? 0 : 1;   // no window, but the program behind it may still be on
                close.Set();
                try { if (!only.WaitOne(20000)) return 1; } catch (AbandonedMutexException) { }
                return Server.Close().GetAwaiter().GetResult() ? 0 : 1;
            }
            if (!first) { show.Set(); return 0; }
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            using (var window = new MainWindow(show, close)) Application.Run(window);
            only.ReleaseMutex();
            return 0;
        }

        /// <summary>
        /// Starts the listener, the Windows service that the installer put in. Windows asks nothing: the installer allowed whoever
        /// uses this PC to start it, and nothing else. 5 = not allowed, 6 = it is not there, 7 = it stopped at once.
        /// </summary>
        static int Listen(string[] args)
        {
            if (!ListenArguments.Read(args, 1, out int port, out string secret)) return 2;
            using var service = new ServiceController("LootSplitListener");
            try
            {
                // one that still waits for a Loot Split that is gone stops by itself after 20 seconds
                if (service.Status != ServiceControllerStatus.Stopped) service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
                service.Start(new[] { port.ToString(System.Globalization.CultureInfo.InvariantCulture), secret });
                service.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(15));
                Thread.Sleep(3000); service.Refresh();
                return service.Status == ServiceControllerStatus.Running ? 0 : 7;
            }
            catch (InvalidOperationException e) { int why = (e.InnerException as Win32Exception)?.NativeErrorCode ?? 0; return why == 5 ? 5 : why == 1060 ? 6 : 7; }
            catch (System.ServiceProcess.TimeoutException) { return 7; }
        }
    }
}
