using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.ServiceProcess;
using System.Threading;

namespace LootSplit
{
    /// <summary>
    /// The only part of Loot Split with administrator rights, because Windows gives nobody else the network to listen to. The
    /// installer puts it in as a Windows service that is off. Loot Split starts it with a port and a secret, and it does one thing:
    /// it passes on the packets between this PC and Albion Online's own servers to Loot Split on this same PC. It takes no other
    /// order, opens no port, writes no file, starts no program, sends nothing to the game or the internet, and stops with Loot Split.
    /// </summary>
    sealed class Listener : ServiceBase
    {
        /// <summary>Why it stopped, for "sc query LootSplitListener" (WIN32_EXIT_CODE).</summary>
        const int NotLootSplit = 20001, NoNetwork = 20002, Broken = 20003;

        readonly ManualResetEventSlim done = new ManualResetEventSlim();
        readonly Dictionary<IPAddress, Socket> sockets = new Dictionary<IPAddress, Socket>();
        volatile Line? line;
        volatile bool allowed = true;
        int into, outof, mode = 3;   // 3 = RCVALL_IPLEVEL: this PC's own packets, without putting the network card in promiscuous mode

        Listener() { ServiceName = "LootSplitListener"; AutoLog = false; CanStop = true; CanShutdown = true; }

        static int Main()
        {
            if (Environment.UserInteractive) return 1;   // it is no program to open
            Run(new Listener()); return 0;
        }

        protected override void OnStart(string[] args)
        {
            if (!ListenArguments.Read(args, 0, out int port, out string secret)) throw new ArgumentException("a port and a secret are needed");
            new Thread(() => Work(port, secret)) { IsBackground = true }.Start();
        }

        protected override void OnStop() { done.Set(); line?.Dispose(); }
        protected override void OnShutdown() => OnStop();

        void Work(int port, string secret)
        {
            try
            {
                using (var l = line = new Line(port, secret, Peer.IsLootSplit))
                {
                    if (!l.Open()) ExitCode = NotLootSplit;
                    else
                    {
                        new Thread(() => { try { l.Watch(); } finally { done.Set(); } }) { IsBackground = true }.Start();
                        Listen(); if (sockets.Count == 0) ExitCode = NoNetwork;
                        else for (int i = 1; !done.Wait(1000); i++)
                        {
                            allowed = Peer.StillThere();
                            if (i % 5 == 0) Listen();   // another network, a VPN that came up
                            // The game always sends too. If this Windows does not show that in the narrow way, use the usual one (1 = RCVALL_ON)
                            if (mode == 3 && Volatile.Read(ref into) > 200 && Volatile.Read(ref outof) == 0) { mode = 1; lock (sockets) foreach (var s in sockets.Values) try { Switch(s); } catch (SocketException) { } catch (ObjectDisposedException) { } }
                        }
                    }
                }
            }
            catch (Exception e) when (e is SocketException || e is NetworkInformationException || e is InvalidOperationException) { ExitCode = Broken; }
            finally
            {
                done.Set(); lock (sockets) { foreach (var s in sockets.Values) s.Dispose(); sockets.Clear(); }
                Thread.Sleep(300); Stop();   // never before Windows has written down that it started
            }
        }

        void Switch(Socket s) => s.IOControl(IOControlCode.ReceiveAll, BitConverter.GetBytes(mode), null);

        void Listen()
        {
            var now = new HashSet<IPAddress>();
            foreach (var card in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (card.OperationalStatus != OperationalStatus.Up || card.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                try { foreach (var a in card.GetIPProperties().UnicastAddresses) if (a.Address.AddressFamily == AddressFamily.InterNetwork) now.Add(a.Address); }
                catch (NetworkInformationException) { }   // it went away just now
            }
            lock (sockets)
            {
                foreach (var gone in new List<IPAddress>(sockets.Keys)) if (!now.Contains(gone)) { sockets[gone].Dispose(); sockets.Remove(gone); }
                foreach (var address in now)
                {
                    if (sockets.ContainsKey(address)) continue;
                    var s = new Socket(AddressFamily.InterNetwork, SocketType.Raw, ProtocolType.IP);
                    try
                    {
                        s.ReceiveBufferSize = 8 << 20; s.Bind(new IPEndPoint(address, 0));
                        s.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.HeaderIncluded, true); Switch(s);
                    }
                    catch (SocketException) { s.Dispose(); continue; }
                    sockets[address] = s; new Thread(() => Read(s)) { IsBackground = true }.Start();
                }
            }
        }

        /// <summary>Two bytes that say how long it is, then the packet as it came.</summary>
        void Read(Socket s)
        {
            var b = new byte[2 + 65535];
            while (!done.IsSet)
            {
                int n;
                try { n = s.Receive(b, 2, 65535, SocketFlags.None); }
                catch (ObjectDisposedException) { return; }
                catch (SocketException) { if (done.Wait(50)) return; continue; }
                var way = GamePacket.Of(b, 2, n);
                if (way == GamePacket.Way.None || !allowed) continue;
                if (way == GamePacket.Way.In) Interlocked.Increment(ref into); else Interlocked.Increment(ref outof);
                b[0] = (byte)(n >> 8); b[1] = (byte)n; line?.Send(b, n + 2);
            }
        }
    }
}
