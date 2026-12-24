using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace LootSplit
{
    /// <summary>
    /// Who is at the other end of the line? Only the node.exe that was installed beside this file counts (only an administrator can
    /// change it), and only for the person who is using the PC right now, not for somebody else who is signed in too.
    /// </summary>
    static class Peer
    {
        static readonly string Own = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "node.exe");
        static int session = -1;

        public static bool IsLootSplit(TcpClient c)
        {
            int here = ((IPEndPoint)c.Client.LocalEndPoint).Port, there = ((IPEndPoint)c.Client.RemoteEndPoint).Port;
            for (int i = 0; i < 20; i++)
            {
                int pid = OwnerOf(there, here);
                if (pid > 0)
                {
                    if (!string.Equals(FileOf(pid), Own, StringComparison.OrdinalIgnoreCase) || !ProcessIdToSessionId(pid, out int s) || !IsActive(s)) return false;
                    session = s; return true;
                }
                Thread.Sleep(100);
            }
            return false;
        }

        /// <summary>Is that person still the one at the PC? While somebody else is, nothing is passed on.</summary>
        public static bool StillThere() => session >= 0 && IsActive(session);

        /// <summary>The process that has this end of a connection on this PC, 0 when it is not found.</summary>
        static int OwnerOf(int local, int remote)
        {
            int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, 2, 4, 0);   // IPv4, connections with their process
            for (int again = 0; again < 5; again++)
            {
                size += 4096; IntPtr t = Marshal.AllocHGlobal(size);
                try
                {
                    int e = GetExtendedTcpTable(t, ref size, false, 2, 4, 0);
                    if (e == 122) continue;   // it has grown meanwhile
                    if (e != 0) return 0;
                    int rows = Marshal.ReadInt32(t);
                    for (int i = 0; i < rows; i++)
                    {
                        int at = 4 + i * 24;   // state, own address, own port, other address, other port, process
                        if (Marshal.ReadInt32(t, at + 4) == Loopback && Port(t, at + 8) == local && Marshal.ReadInt32(t, at + 12) == Loopback && Port(t, at + 16) == remote) return Marshal.ReadInt32(t, at + 20);
                    }
                    return 0;
                }
                finally { Marshal.FreeHGlobal(t); }
            }
            return 0;
        }

        const int Loopback = 0x0100007f;   // 127.0.0.1 as it lies in memory
        static int Port(IntPtr t, int at) => Marshal.ReadByte(t, at) << 8 | Marshal.ReadByte(t, at + 1);

        static string FileOf(int pid)
        {
            IntPtr p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return "";   // no more than asking its name
            try { var b = new StringBuilder(1024); int n = b.Capacity; return QueryFullProcessImageName(p, 0, b, ref n) ? b.ToString() : ""; }
            finally { CloseHandle(p); }
        }

        static bool IsActive(int s)
        {
            if (!WTSQuerySessionInformation(IntPtr.Zero, s, 8, out IntPtr m, out int n)) return false;
            try { return n >= 4 && Marshal.ReadInt32(m) == 0; } finally { WTSFreeMemory(m); }
        }

        [DllImport("iphlpapi.dll")] static extern int GetExtendedTcpTable(IntPtr table, ref int size, bool sorted, int family, int kind, int reserved);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "QueryFullProcessImageNameW")] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder name, ref int size);
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid, out int session);
        [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "WTSQuerySessionInformationW")] static extern bool WTSQuerySessionInformation(IntPtr server, int session, int what, out IntPtr data, out int size);
        [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr m);
    }
}
