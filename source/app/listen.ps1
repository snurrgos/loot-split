# Loot Split, the part that listens. It runs as administrator because Windows asks for that, and
# does one thing: it passes on the packets between this PC and Albion Online (UDP 5055, 5056, 5058)
# to Loot Split on this same PC. It sends nothing to the game or the internet, and stops together
# with Loot Split, which says so (a Q on the line). When Loot Split restarts (an R), or is suddenly
# gone, this waits up to 20 seconds for it to come back, so that Windows need not ask again.
param([int]$Port, [string]$Secret)
$ErrorActionPreference = 'Stop'
$rule = 'Loot Split listens to Albion Online'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Net; using System.Net.NetworkInformation; using System.Net.Sockets; using System.Text; using System.Threading;
public static class LootListen {
  static NetworkStream line; static readonly object one = new object(); static int into, outof; static volatile bool stop;
  static bool Game(int p) { return p == 5055 || p == 5056 || p == 5058; }
  public static bool OnlyOut { get { return outof > 50 && into == 0; } }
  public static bool Stopped { get { return stop; } }
  public static int Start(int port, string secret) {
    Join(port, secret);
    var w = new Thread(() => { Watch(port, secret); stop = true; }); w.IsBackground = true; w.Start();
    int n = 0;
    foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
      if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
      foreach (var a in ni.GetIPProperties().UnicastAddresses) {
        if (a.Address.AddressFamily != AddressFamily.InterNetwork) continue;
        try {
          var r = new Socket(AddressFamily.InterNetwork, SocketType.Raw, ProtocolType.IP); r.ReceiveBufferSize = 8 << 20;
          r.Bind(new IPEndPoint(a.Address, 0)); r.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.HeaderIncluded, true);
          r.IOControl(IOControlCode.ReceiveAll, BitConverter.GetBytes(1), null);
          var t = new Thread(() => Read(r)); t.IsBackground = true; t.Start(); n++;
        } catch (SocketException) { }
      }
    }
    return n;
  }
  static void Join(int port, string secret) {
    var c = new TcpClient(); c.Connect(IPAddress.Loopback, port); c.NoDelay = true; var l = c.GetStream();
    var s = Encoding.ASCII.GetBytes(secret + "\n"); l.Write(s, 0, s.Length); lock (one) { line = l; }
  }
  static void Watch(int port, string secret) {
    while (true) {
      int b = -1; try { b = line.ReadByte(); } catch { } if (b == 81) return;
      try { while (b >= 0 && line.ReadByte() >= 0) { } } catch { }
      bool back = false; for (int i = 0; !back; i++) { if (i == 40) return; Thread.Sleep(500); try { Join(port, secret); back = true; } catch { } }
    }
  }
  static void Read(Socket r) {
    var b = new byte[65537];
    while (!stop) {
      int n; try { n = r.Receive(b, 2, 65535, SocketFlags.None); } catch (SocketException) { Thread.Sleep(50); continue; }
      if (n < 28 || b[2] >> 4 != 4 || b[11] != 17) continue; int h = 2 + (b[2] & 15) * 4; if (h + 4 > n) continue;
      bool from = Game(b[h] << 8 | b[h + 1]), to = Game(b[h + 2] << 8 | b[h + 3]); if (!from && !to) continue;
      if (from) Interlocked.Increment(ref into); else Interlocked.Increment(ref outof);
      b[0] = (byte)(n >> 8); b[1] = (byte)n; lock (one) { try { line.Write(b, 0, n + 2); } catch { } }
    }
  }
}
'@
Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue
try {
  if ([LootListen]::Start($Port, $Secret) -eq 0) { exit 3 }
  $opened = $false
  while (-not [LootListen]::Stopped) {
    Start-Sleep -Milliseconds 500
    # Only what this PC sends is heard: the Windows firewall keeps the answers from this helper. Let in
    # the answers from Albion's own servers, for this helper only, for as long as it runs.
    if (-not $opened -and [LootListen]::OnlyOut) {
      $opened = $true
      New-NetFirewallRule -DisplayName $rule -Direction Inbound -Action Allow -Program (Get-Process -Id $PID).Path -RemoteAddress 5.188.125.0/24, 85.234.70.0/24, 5.45.187.0/24, 193.169.238.0/24 | Out-Null
    }
  }
} finally { Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue }
