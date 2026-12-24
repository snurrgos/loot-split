using System.Net;
using System.Net.Sockets;
using System.Text;
using LootSplit;
using Xunit;

public class LineTests
{
    const string Secret = "0123456789abcdef0123456789abcdef0123456789abcdef";
    static TcpListener Server(int port = 0) { var s = new TcpListener(IPAddress.Loopback, port); s.Server.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true); s.Start(); return s; }
    static int PortOf(TcpListener s) => ((IPEndPoint)s.LocalEndpoint).Port;
    static string Get(TcpClient c, int n) { c.ReceiveTimeout = 5000; var b = new byte[n]; c.GetStream().ReadExactly(b); return Encoding.ASCII.GetString(b); }

    [Fact]
    public void AStrangerGetsNotOneByte()
    {
        using var s = Server(); using var line = new Line(PortOf(s), Secret, _ => false);
        Assert.False(line.Open()); using var c = s.AcceptTcpClient(); c.ReceiveTimeout = 5000; Assert.Equal(0, c.GetStream().Read(new byte[10]));
        line.Send(new byte[] { 1, 2 }, 2);   // and does no harm
    }

    [Fact]
    public void NobodyThere() { int port; using (var s = Server()) port = PortOf(s); using var line = new Line(port, Secret, _ => true); Assert.False(line.Open()); }

    [Fact]
    public async Task SecretThenPacketsAndQStopsIt()
    {
        using var s = Server(); using var line = new Line(PortOf(s), Secret, _ => true, 20, 5); Assert.True(line.Open());
        using var c = s.AcceptTcpClient(); var w = Task.Run(line.Watch); line.Send(Encoding.ASCII.GetBytes("abXX"), 2);
        Assert.Equal(Secret + "\nab", Get(c, 51)); await Task.Delay(200); Assert.False(w.IsCompleted); c.GetStream().WriteByte((byte)'Q'); await w.WaitAsync(TimeSpan.FromSeconds(5));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ItComesBackAfterARestartAndAfterAFall(bool says)
    {
        var s = Server(); int port = PortOf(s), asked = 0; using var line = new Line(port, Secret, _ => { asked++; return true; }, 50, 100); Assert.True(line.Open());
        var w = Task.Run(line.Watch); using (var c = s.AcceptTcpClient()) { Get(c, 49); if (says) c.GetStream().WriteByte((byte)'R'); s.Stop(); }
        await Task.Delay(150); using var s2 = Server(port); using var c2 = s2.AcceptTcpClient(); Assert.Equal(Secret + "\n", Get(c2, 49)); Assert.Equal(2, asked);
        c2.GetStream().WriteByte((byte)'Q'); await w.WaitAsync(TimeSpan.FromSeconds(5));
    }

    [Fact]
    public async Task ItStopsByItselfWhenNobodyComesBack()
    {
        var s = Server(); using var line = new Line(PortOf(s), Secret, _ => true, 20, 5); Assert.True(line.Open()); var w = Task.Run(line.Watch);
        s.AcceptTcpClient().Dispose(); s.Stop(); await w.WaitAsync(TimeSpan.FromSeconds(5));
    }

    [Fact]
    public async Task WindowsCanStopIt() { using var s = Server(); var line = new Line(PortOf(s), Secret, _ => true, 20, 5); Assert.True(line.Open()); using var c = s.AcceptTcpClient(); var w = Task.Run(line.Watch); await Task.Delay(50); line.Dispose(); await w.WaitAsync(TimeSpan.FromSeconds(5)); }
}
