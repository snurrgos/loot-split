/* The listener without its rights: which packets the filter for macOS and the second look let through, and who may ask.
     listener-test              the packets, on this very machine's own BPF code (libpcap)
     listener-test serve FILE   the line itself on a socket file, once. Without rights it ends with "not-allowed" */
#define LOOT_TEST
#include "listener.c"
#include <pcap/pcap.h>
extern int bpf_validate(const struct bpf_insn *, int);
static int bad = 0, all = 0;
static void check(const char *what, bool ok) { all++; if (!ok) { bad++; printf("NO  %s\n", what); } }
static size_t packet(uint8_t *b, int at, int words, const char *from, const char *to, uint16_t sp, uint16_t dp, uint8_t proto, uint16_t piece) {
  memset(b, 0, 200); if (at == 14) { b[12] = 8; b[13] = 0; } else if (at == 4) b[0] = AF_INET;
  uint8_t *p = b + at; size_t h = (size_t)words * 4, n = h + 8 + 20; p[0] = (uint8_t)(0x40 | words); p[2] = (uint8_t)(n >> 8); p[3] = (uint8_t)n; p[6] = (uint8_t)(piece >> 8); p[7] = (uint8_t)piece; p[9] = proto;
  inet_pton(AF_INET, from, p + 12); inet_pton(AF_INET, to, p + 16); p[h] = (uint8_t)(sp >> 8); p[h + 1] = (uint8_t)sp; p[h + 2] = (uint8_t)(dp >> 8); p[h + 3] = (uint8_t)dp; return (size_t)at + n;
}
int main(int argc, char **argv) {
  if (argc == 3 && !strcmp(argv[1], "serve")) {
    struct sockaddr_un a = { .sun_family = AF_UNIX }; strlcpy(a.sun_path, argv[2], sizeof a.sun_path); int s = socket(AF_UNIX, SOCK_STREAM, 0); unlink(argv[2]);
    if (bind(s, (struct sockaddr *)&a, sizeof a) || listen(s, 1)) return 1; puts("ready"); fflush(stdout); int c = accept(s, NULL, NULL); serve(c); close(c); return 0;
  }
  const char *me = "10.0.0.2"; const int ats[] = { 14, 4, 0 };
  struct { const char *what, *from, *to; uint16_t sp, dp; uint8_t proto; uint16_t piece; bool want; } T[] = {
    { "Europe in", "193.169.238.9", me, 5056, 50000, 17, 0, true }, { "Europe out", me, "193.169.238.9", 50000, 5056, 17, 0, true },
    { "Americas, second range", "85.234.70.7", me, 5055, 50000, 17, 0, true },
    { "Americas in", "5.188.125.1", me, 5055, 50000, 17, 0, true }, { "Americas out", me, "5.188.125.255", 50000, 5058, 17, 0, true },
    { "Asia in", "5.45.187.30", me, 5058, 50000, 17, 0, true }, { "Asia out", me, "5.45.187.30", 50000, 5055, 17, 0, true },
    { "both ports, out", me, "5.45.187.30", 5055, 5056, 17, 0, true }, { "first piece of a cut one", "193.169.238.9", me, 5056, 50000, 17, 0x2000, true },
    { "a later piece", "193.169.238.9", me, 5056, 50000, 17, 0x00b9, false }, { "another server on the port", "1.2.3.4", me, 5056, 50000, 17, 0, false },
    { "another port of Albion", "193.169.238.9", me, 443, 50000, 17, 0, false }, { "TCP", "193.169.238.9", me, 5056, 50000, 6, 0, false },
    { "port on the wrong side, in", "193.169.238.9", me, 50000, 5056, 17, 0, false }, { "port on the wrong side, out", me, "193.169.238.9", 5056, 50000, 17, 0, false },
    { "next door", "193.169.239.9", me, 5056, 50000, 17, 0, false }, { "a name lookup", me, "1.1.1.1", 50000, 53, 17, 0, false } };
  for (size_t a = 0; a < COUNT(ats); a++) {
    struct bpf_insn f[ROOM]; struct bpf_program p = { filter(f, ats[a]), f }; check("the filter is one macOS takes", bpf_validate(f, (int)p.bf_len));
    for (int words = 5; words <= 15; words += 5) for (size_t i = 0; i < COUNT(T); i++) {
      uint8_t b[256]; size_t n = packet(b, ats[a], words, T[i].from, T[i].to, T[i].sp, T[i].dp, T[i].proto, T[i].piece); struct pcap_pkthdr h = { .caplen = (bpf_u_int32)n, .len = (bpf_u_int32)n };
      char w[100]; snprintf(w, sizeof w, "%s (network %d, header %d)", T[i].what, ats[a], words); check(w, (pcap_offline_filter(&p, &h, b) != 0) == T[i].want); check(w, is_game(b + ats[a], n - (size_t)ats[a]) == T[i].want);
      if (T[i].want) for (size_t cut = 0; cut < (size_t)ats[a] + (size_t)words * 4 + 8; cut++) if (cut > (size_t)ats[a]) check("a broken one", !is_game(b + ats[a], cut - (size_t)ats[a]));
    }
    if (ats[a] == 14) { uint8_t b[256]; size_t n = packet(b, 14, 5, "193.169.238.9", me, 5056, 50000, 17, 0); b[12] = 0x86; b[13] = 0xdd; struct pcap_pkthdr h = { .caplen = (bpf_u_int32)n, .len = (bpf_u_int32)n }; check("not IPv4", !pcap_offline_filter(&p, &h, b)); }
  }
  /* two packets in one read, as macOS hands them over, the first with filling behind it */
  int s[2]; uint8_t buf[600] = { 0 }, got[600]; struct ear e = { -1, 14, sizeof buf, buf }; size_t at = 0; socketpair(AF_UNIX, SOCK_STREAM, 0, s);
  for (int i = 0; i < 2; i++) { uint8_t b[256]; size_t n = packet(b, 14, 5, "193.169.238.9", me, 5056, (uint16_t)(50000 + i), 17, 0) + (i ? 0 : 5); struct bpf_hdr h = { .bh_caplen = (bpf_u_int32)n, .bh_datalen = (bpf_u_int32)n, .bh_hdrlen = BPF_WORDALIGN(sizeof(struct bpf_hdr)) }; memcpy(buf + at, &h, sizeof h); memcpy(buf + at + h.bh_hdrlen, b, n); at += BPF_WORDALIGN(h.bh_hdrlen + n); }
  check("passed on", pass_on(s[0], &e, at, true)); ssize_t n = recv(s[1], got, sizeof got, MSG_DONTWAIT); check("both, each with its length and without the filling", n == 100 && two(got) == 48 && got[2] == 0x45 && two(got + 50) == 48 && two(got + 52 + 22) == 50001);
  pass_on(s[0], &e, at, false); check("nothing while somebody else is at this Mac", recv(s[1], got, sizeof got, MSG_DONTWAIT) < 0);
  char names[MANY][IFNAMSIZ]; int k = networks(names); printf("%d checks, %d wrong. The network to Albion here: %s\n", all, bad, k ? names[0] : "none"); return bad ? 1 : 0;
}
