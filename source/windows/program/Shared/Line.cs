using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace LootSplit
{
    /// <summary>
    /// The line from the listener to Loot Split on this PC. The listener always calls, and is never called: it opens no port.
    /// Before a single byte goes out, `mine` looks at who is at the other end. Loot Split can say two things back: Q (stop) and
    /// R (it restarts). After an R, or when it is suddenly gone, the listener waits 20 seconds for it and then stops.
    /// </summary>
    public sealed class Line : IDisposable
    {
        readonly object one = new object();
        readonly int port, every, tries;
        readonly byte[] secret;
        readonly Func<TcpClient, bool> mine;
        TcpClient? client;
        volatile bool over;

        public Line(int port, string secret, Func<TcpClient, bool> mine, int every = 500, int tries = 40)
        {
            this.port = port; this.secret = Encoding.ASCII.GetBytes(secret + "\n"); this.mine = mine; this.every = every; this.tries = tries;
        }

        /// <summary>false: nobody is there, or it is not Loot Split.</summary>
        public bool Open()
        {
            var c = new TcpClient(AddressFamily.InterNetwork) { NoDelay = true, SendTimeout = 5000 };
            try
            {
                c.Connect(IPAddress.Loopback, port);
                if (mine(c))
                {
                    c.GetStream().Write(secret, 0, secret.Length);
                    lock (one) { if (!over) { client?.Dispose(); client = c; return true; } }
                }
            }
            catch (SocketException) { }
            catch (IOException) { }
            c.Dispose(); return false;
        }

        public void Send(byte[] b, int count)
        {
            lock (one)
            {
                if (client == null) return;
                try { client.GetStream().Write(b, 0, count); }
                catch (Exception e) when (e is IOException || e is InvalidOperationException) { client.Dispose(); client = null; }   // half a packet may have gone out: this line is of no use any more
            }
        }

        /// <summary>Comes back when the listener has to stop.</summary>
        public void Watch()
        {
            while (!over)
            {
                int b = Next(); if (b == 'Q') return;
                while (b >= 0) b = Next();
                lock (one) { client?.Dispose(); client = null; }
                bool back = false;
                for (int i = 0; !back && !over && i < tries; i++) { Thread.Sleep(every); back = Open(); }
                if (!back) return;
            }
        }

        int Next()
        {
            TcpClient? c; lock (one) c = client;
            try { return c == null ? -1 : c.GetStream().ReadByte(); }
            catch (Exception e) when (e is IOException || e is InvalidOperationException) { return -1; }
        }

        public void Dispose() { over = true; lock (one) { client?.Dispose(); client = null; } }
    }
}
