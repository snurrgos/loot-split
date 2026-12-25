/* LOOT SPLIT LISTENER, the only part of Loot Split on a Mac with administrator rights: macOS lets nobody else hear the network.

   macOS itself (launchd) keeps a local socket file for it and starts it when Loot Split asks there. It then does one thing: it
   passes on the packets between this Mac and Albion Online's own servers to Loot Split on this same Mac. It takes no order, opens
   no port, writes no file, starts no program, sends nothing to the game or the internet, and stops when Loot Split lets go.

   The rights are only used to open the network for listening. The filter below goes into macOS itself, so other traffic never even
   reaches this program. After that it gives its rights away and goes on as "nobody".

   What it says: one line, "loot-split 1 ok" or "loot-split 1 <why not>", then every packet with its length (two bytes) in front.
   When the network changes (Wi-Fi, cable, VPN) it stops, and Loot Split asks again. */
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <ifaddrs.h>
#include <launch.h>
#include <libproc.h>
#include <net/bpf.h>
#include <net/if.h>
#include <netinet/in.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/un.h>
#include <bsm/libbsm.h>
#include <unistd.h>

#ifndef LOOT_NODE   /* only an administrator can change this file, so nobody can put another program in its place */
#define LOOT_NODE "/Library/Application Support/Loot Split/node"
#endif
#define NOBODY ((uid_t)-2)

/* the same three ranges and ports as lib/region.js and windows/program/Shared/GamePacket.cs: Americas, Asia, Europe */
static const uint32_t SERVERS[] = { 0x05bc7d00, 0x55ea4600, 0x052dbb00, 0xc1a9ee00 };   /* 5.188.125.0/24, 85.234.70.0/24, 5.45.187.0/24, 193.169.238.0/24 */
static const uint16_t PORTS[] = { 5055, 5056, 5058 };
#define COUNT(a) (sizeof(a) / sizeof *(a))
enum { MANY = COUNT(SERVERS), ROOM = 64 };

/* ---------- which packets ---------- */
static uint16_t two(const uint8_t *b) { return (uint16_t)(b[0] << 8 | b[1]); }
static bool is_port(uint16_t p) { for (size_t i = 0; i < COUNT(PORTS); i++) if (PORTS[i] == p) return true; return false; }
static bool is_server(const uint8_t *b) { uint32_t a = (uint32_t)b[0] << 24 | b[1] << 16 | b[2] << 8; for (size_t i = 0; i < MANY; i++) if (SERVERS[i] == a) return true; return false; }

/* looked at once more here, whatever the filter in macOS let through */
static bool is_game(const uint8_t *b, size_t n) {
  if (n < 28 || b[0] >> 4 != 4 || b[9] != 17 || (two(b + 6) & 0x1fff)) return false;
  size_t h = (b[0] & 15) * 4u; if (h < 20 || n < h + 8) return false;
  return (is_port(two(b + h)) && is_server(b + 12)) || (is_port(two(b + h + 2)) && is_server(b + 16));
}

/* where the IP packet begins, for the kinds of network a Mac has. -1: not one we know */
static int offset_of(u_int kind) { return kind == DLT_EN10MB ? 14 : kind == DLT_NULL || kind == DLT_LOOP ? 4 : kind == DLT_RAW ? 0 : -1; }

/* the filter for macOS. YES and NO are filled in when the length is known */
enum { YES = 254, NO = 255 };
static u_int filter(struct bpf_insn *f, int at) {
  u_int n = 0;
#define DO(c, v) f[n++] = (struct bpf_insn)BPF_STMT(c, (bpf_u_int32)(v))
#define IF(c, v, t, e) f[n++] = (struct bpf_insn)BPF_JUMP(BPF_JMP | (c) | BPF_K, (bpf_u_int32)(v), t, e)
  if (at == 14) { DO(BPF_LD | BPF_H | BPF_ABS, 12); IF(BPF_JEQ, 0x0800, 0, NO); }
  DO(BPF_LD | BPF_B | BPF_ABS, at); DO(BPF_ALU | BPF_AND | BPF_K, 0xf0); IF(BPF_JEQ, 0x40, 0, NO);
  DO(BPF_LD | BPF_B | BPF_ABS, at + 9); IF(BPF_JEQ, 17, 0, NO);
  DO(BPF_LD | BPF_H | BPF_ABS, at + 6); IF(BPF_JSET, 0x1fff, NO, 0);
  DO(BPF_LDX | BPF_B | BPF_MSH, at);
  for (int way = 0; way < 2; way++) {   /* 0: from Albion, 1: to Albion */
    DO(BPF_LD | BPF_H | BPF_IND, at + way * 2);
    IF(BPF_JEQ, PORTS[0], 2, 0); IF(BPF_JEQ, PORTS[1], 1, 0); IF(BPF_JEQ, PORTS[2], 0, way ? NO : 5);
    DO(BPF_LD | BPF_W | BPF_ABS, at + 12 + way * 4); DO(BPF_ALU | BPF_AND | BPF_K, 0xffffff00);
    IF(BPF_JEQ, SERVERS[0], YES, 0); IF(BPF_JEQ, SERVERS[1], YES, 0); IF(BPF_JEQ, SERVERS[2], YES, 0); IF(BPF_JEQ, SERVERS[3], YES, way ? NO : 0);
  }
  DO(BPF_RET | BPF_K, 65535); DO(BPF_RET | BPF_K, 0);
#undef DO
#undef IF
  for (u_int i = 0; i < n; i++) if (BPF_CLASS(f[i].code) == BPF_JMP) {
    if (f[i].jt >= YES) f[i].jt = (u_char)(n - (f[i].jt == YES ? 2 : 1) - i - 1);
    if (f[i].jf >= YES) f[i].jf = (u_char)(n - (f[i].jf == YES ? 2 : 1) - i - 1);
  }
  return n;
}

/* ---------- which network ---------- */
/* The one that leads to Albion's servers, a VPN too. Asking macOS for the way sends nothing. */
static int networks(char names[MANY][IFNAMSIZ]) {
  int n = 0; struct ifaddrs *all = NULL; memset(names, 0, MANY * IFNAMSIZ); if (getifaddrs(&all)) return 0;
  for (size_t i = 0; i < MANY; i++) {
    int s = socket(AF_INET, SOCK_DGRAM, 0); if (s < 0) continue;
    struct sockaddr_in to = { .sin_len = sizeof to, .sin_family = AF_INET, .sin_port = htons(5056), .sin_addr.s_addr = htonl(SERVERS[i] | 1) }, me; socklen_t len = sizeof me;
    if (!connect(s, (struct sockaddr *)&to, sizeof to) && !getsockname(s, (struct sockaddr *)&me, &len))
      for (struct ifaddrs *a = all; a; a = a->ifa_next) {
        if (!a->ifa_addr || a->ifa_addr->sa_family != AF_INET || (a->ifa_flags & IFF_LOOPBACK) || ((struct sockaddr_in *)(void *)a->ifa_addr)->sin_addr.s_addr != me.sin_addr.s_addr) continue;
        bool had = false; for (int k = 0; k < n; k++) had |= !strcmp(names[k], a->ifa_name);
        if (!had) strlcpy(names[n++], a->ifa_name, IFNAMSIZ); break;
      }
    close(s);
  }
  freeifaddrs(all); return n;
}

struct ear { int fd, at; u_int size; uint8_t *buf; };
/* 0: listening. Read only, and without promiscuous mode: only what this Mac itself sends and gets */
static int open_ear(const char *name, struct ear *e) {
  char dev[32]; int fd = -1;
  for (int i = 0; i < 256; i++) { snprintf(dev, sizeof dev, "/dev/bpf%d", i); fd = open(dev, O_RDONLY | O_CLOEXEC | O_NONBLOCK); if (fd >= 0 || errno != EBUSY) break; }
  if (fd < 0) return errno ? errno : EIO;
  struct ifreq r; memset(&r, 0, sizeof r); strlcpy(r.ifr_name, name, sizeof r.ifr_name);
  struct bpf_insn f[ROOM]; struct bpf_program p = { 0, f }; u_int on = 1, kind = 0; e->size = 512 * 1024; e->buf = NULL;
  if (ioctl(fd, BIOCSBLEN, &e->size) || ioctl(fd, BIOCSETIF, &r) || ioctl(fd, BIOCGDLT, &kind) || (e->at = offset_of(kind)) < 0) goto no;
  p.bf_len = filter(f, e->at);
  if (ioctl(fd, BIOCSETF, &p) || ioctl(fd, BIOCIMMEDIATE, &on) || ioctl(fd, BIOCSSEESENT, &on) || ioctl(fd, BIOCGBLEN, &e->size) || !(e->buf = malloc(e->size))) goto no;
  e->fd = fd; return 0;
no: { int why = errno ? errno : EIO; close(fd); return why; }
}

/* ---------- who asks ---------- */
static uid_t console_user(void) { struct stat s; return stat("/dev/console", &s) ? NOBODY : s.st_uid; }
/* Only the Node.js that was installed with Loot Split, and only for the person who is using this Mac right now */
static bool is_loot_split(int c, uid_t *who) {
  audit_token_t t; socklen_t n = sizeof t; char file[PROC_PIDPATHINFO_MAXSIZE] = "";
  if (getsockopt(c, SOL_LOCAL, LOCAL_PEERTOKEN, &t, &n) || n != sizeof t) return false;
  if (proc_pidpath_audittoken(&t, file, sizeof file) <= 0 || strcmp(file, LOOT_NODE)) return false;
  *who = audit_token_to_euid(t); return *who != 0 && *who == console_user();
}

static bool put(int c, const void *b, size_t n) { const uint8_t *p = b; while (n) { ssize_t w = send(c, p, n, 0); if (w < 0 && errno == EINTR) continue; if (w <= 0) return false; p += w; n -= (size_t)w; } return true; }
static int say(int c, const char *what) { char l[64]; int n = snprintf(l, sizeof l, "loot-split 1 %s\n", what); put(c, l, (size_t)n); return 0; }
/* waits, and is false as soon as Loot Split has let go */
static bool still(int c, int seconds) {
  fd_set r; FD_ZERO(&r); FD_SET(c, &r); struct timeval t = { seconds, 0 }; if (select(c + 1, &r, NULL, NULL, &t) <= 0) return true;
  char b[16]; return recv(c, b, sizeof b, 0) > 0;   /* nothing it says means anything here */
}

/* everything one read gave. false: Loot Split is gone */
static bool pass_on(int c, const struct ear *e, size_t got, bool may) {
  for (size_t i = 0; i + sizeof(struct bpf_hdr) <= got;) {
    struct bpf_hdr h; memcpy(&h, e->buf + i, sizeof h); size_t from = i + h.bh_hdrlen, len = h.bh_caplen;
    if (!h.bh_hdrlen || from > got || len > got - from) break;
    if (may && len > (size_t)e->at && len == h.bh_datalen) {
      const uint8_t *b = e->buf + from + e->at; size_t n = len - (size_t)e->at, whole = n >= 4 ? two(b + 2) : 0; if (whole >= 28 && whole < n) n = whole;   /* short packets have filling behind them */
      if (n <= 65535 && is_game(b, n)) { uint8_t l[2] = { (uint8_t)(n >> 8), (uint8_t)n }; if (!put(c, l, 2) || !put(c, b, n)) return false; }
    }
    i += BPF_WORDALIGN((size_t)h.bh_hdrlen + len);
  }
  return true;
}

static int serve(int c) {
  struct timeval slow = { 5, 0 }; int on = 1; uid_t who = NOBODY; char names[MANY][IFNAMSIZ], now[MANY][IFNAMSIZ]; struct ear ears[MANY]; int n = 0, open_ = 0, why = 0;
  setsockopt(c, SOL_SOCKET, SO_SNDTIMEO, &slow, sizeof slow); setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on);
  if (!is_loot_split(c, &who)) return say(c, "not-loot-split");
  while (!(n = networks(names))) if (!still(c, 2)) return 0;   /* no network yet: wait for one */
  for (int i = 0; i < n; i++) { int e = open_ear(names[i], &ears[open_]); if (e) why = e; else open_++; }
  if (!open_) return say(c, why == EACCES || why == EPERM ? "not-allowed" : "no-network");
  if (geteuid() == 0 && (setgroups(0, NULL) || setgid((gid_t)NOBODY) || setuid(NOBODY) || setuid(0) == 0)) return say(c, "not-allowed");   /* from here on without any rights */
  say(c, "ok"); time_t looked = time(NULL); bool may = true;
  for (;;) {
    fd_set r; FD_ZERO(&r); FD_SET(c, &r); int top = c; for (int i = 0; i < open_; i++) { FD_SET(ears[i].fd, &r); if (ears[i].fd > top) top = ears[i].fd; }
    struct timeval t = { 1, 0 }; int s = select(top + 1, &r, NULL, NULL, &t); if (s < 0 && errno != EINTR) return 0;
    if (s > 0 && FD_ISSET(c, &r) && !still(c, 0)) return 0;
    if (time(NULL) != looked) { looked = time(NULL); may = who == console_user(); if (looked % 3 == 0 && (networks(now) != n || memcmp(now, names, sizeof now))) return 0; }   /* somebody else at this Mac: nothing is passed on */
    for (int i = 0; i < open_; i++) {
      ssize_t got = read(ears[i].fd, ears[i].buf, ears[i].size);
      if (got < 0 && errno != EAGAIN && errno != EINTR) return 0;   /* that network is gone */
      if (got > 0 && !pass_on(c, &ears[i], (size_t)got, may)) return 0;
    }
  }
}

#ifndef LOOT_TEST
int main(void) {
  int *fds = NULL; size_t n = 0; if (launch_activate_socket("Line", &fds, &n) || !n) { fputs("It is no program to open: macOS starts it for Loot Split.\n", stderr); return 1; }
  fd_set r; FD_ZERO(&r); FD_SET(fds[0], &r); struct timeval t = { 10, 0 }; if (select(fds[0] + 1, &r, NULL, NULL, &t) <= 0) return 0;
  int c = accept(fds[0], NULL, NULL); if (c < 0) return 0; for (size_t i = 0; i < n; i++) close(fds[i]);
  serve(c); close(c); return 0;   /* one Loot Split at a time. macOS starts it anew for the next */
}
#endif
