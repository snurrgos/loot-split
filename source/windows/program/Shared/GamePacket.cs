namespace LootSplit
{
    /// <summary>Is this IPv4 packet between this PC and one of Albion Online's own servers? Everything else is dropped unread.</summary>
    public static class GamePacket
    {
        /// <summary>The same three ranges as lib/region.js: Americas, Asia, Europe.</summary>
        public const string Ranges = "5.188.125.0/24,85.234.70.0/24,5.45.187.0/24,193.169.238.0/24";
        public const string Ports = "5055,5056,5058";

        public enum Way { None, In, Out }

        public static Way Of(byte[] b, int at, int length)
        {
            if (length < 28 || b[at] >> 4 != 4 || b[at + 9] != 17) return Way.None;
            int header = (b[at] & 15) * 4;
            if (header < 20 || length < header + 8) return Way.None;
            if (((b[at + 6] & 0x1f) << 8 | b[at + 7]) != 0) return Way.None;   // a later piece of a cut packet has no ports
            int udp = at + header;
            if (IsPort(b[udp] << 8 | b[udp + 1]) && IsServer(b, at + 12)) return Way.In;
            if (IsPort(b[udp + 2] << 8 | b[udp + 3]) && IsServer(b, at + 16)) return Way.Out;
            return Way.None;
        }

        static bool IsPort(int p) => p == 5055 || p == 5056 || p == 5058;

        static bool IsServer(byte[] b, int i) =>
            b[i] == 5 && b[i + 1] == 188 && b[i + 2] == 125 ||
            b[i] == 85 && b[i + 1] == 234 && b[i + 2] == 70 ||
            b[i] == 5 && b[i + 1] == 45 && b[i + 2] == 187 ||
            b[i] == 193 && b[i + 1] == 169 && b[i + 2] == 238;
    }

    /// <summary>What the program hands to the listener: a port on this PC and a secret made for this one time.</summary>
    public static class ListenArguments
    {
        public static bool Read(string[] args, int from, out int port, out string secret)
        {
            port = 0; secret = "";
            if (args.Length != from + 2 || !int.TryParse(args[from], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out port) || port < 1024 || port > 65535) return false;
            string s = args[from + 1]; if (s.Length != 48) return false;
            foreach (char c in s) if (!(c >= '0' && c <= '9' || c >= 'a' && c <= 'f')) return false;
            secret = s; return true;
        }
    }
}
