using LootSplit;
using Xunit;

public class GamePacketTests
{
    static byte[] Udp(string from, string to, int fromPort, int toPort)
    {
        var b = new byte[2 + 40]; b[2] = 0x45; b[2 + 9] = 17;
        var f = from.Split('.'); var t = to.Split('.');
        for (int i = 0; i < 4; i++) { b[2 + 12 + i] = byte.Parse(f[i]); b[2 + 16 + i] = byte.Parse(t[i]); }
        b[22] = (byte)(fromPort >> 8); b[23] = (byte)fromPort; b[24] = (byte)(toPort >> 8); b[25] = (byte)toPort; return b;
    }

    [Theory]
    [InlineData("193.169.238.9", "10.0.0.2", 5056, 50000, GamePacket.Way.In)]
    [InlineData("10.0.0.2", "5.45.187.3", 50000, 5055, GamePacket.Way.Out)]
    [InlineData("10.0.0.2", "5.188.125.3", 50000, 5058, GamePacket.Way.Out)]
    [InlineData("10.0.0.2", "85.234.70.3", 50000, 5058, GamePacket.Way.Out)]
    [InlineData("1.2.3.4", "10.0.0.2", 5056, 50000, GamePacket.Way.None)]        // the game's port, a stranger's address
    [InlineData("193.169.238.9", "10.0.0.2", 443, 50000, GamePacket.Way.None)]
    [InlineData("193.169.238.9", "10.0.0.2", 443, 5056, GamePacket.Way.None)]    // address and port do not belong together
    [InlineData("193.169.239.9", "10.0.0.2", 5056, 50000, GamePacket.Way.None)]
    public void OnlyAlbionsOwnPackets(string from, string to, int fromPort, int toPort, GamePacket.Way way) => Assert.Equal(way, GamePacket.Of(Udp(from, to, fromPort, toPort), 2, 40));

    [Fact]
    public void BrokenOnesAreDropped()
    {
        var b = Udp("193.169.238.9", "10.0.0.2", 5056, 50000);
        for (int n = 0; n < 28; n++) Assert.Equal(GamePacket.Way.None, GamePacket.Of(b, 2, n));
        b[2] = 0x4f; Assert.Equal(GamePacket.Way.None, GamePacket.Of(b, 2, 40)); b[2] = 0x41; Assert.Equal(GamePacket.Way.None, GamePacket.Of(b, 2, 40));
        b[2] = 0x65; Assert.Equal(GamePacket.Way.None, GamePacket.Of(b, 2, 40)); b[2] = 0x45; b[9] = 5; Assert.Equal(GamePacket.Way.None, GamePacket.Of(b, 2, 40));
    }

    [Fact]
    public void OnlyAPortAndASecretAreTaken()
    {
        string ok = new string('a', 48);
        Assert.True(ListenArguments.Read(new[] { "50000", ok }, 0, out int port, out _)); Assert.Equal(50000, port);
        foreach (var bad in new[] { new[] { "80", ok }, new[] { "70000", ok }, new[] { "-1", ok }, new[] { "50000", ok + "a" }, new[] { "50000", new string('"', 48) }, new[] { "50000" }, new[] { "50000", ok, "x" } }) Assert.False(ListenArguments.Read(bad, 0, out _, out _));
    }
}
