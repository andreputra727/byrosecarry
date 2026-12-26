// Server produksi Jastip China: `next start` ditambah dua hal.
//
// 1. IP klien yang bisa dipercaya. `next start` mengisi X-Forwarded-For hanya bila header itu belum ada, jadi
//    siapa pun bisa mengirim X-Forwarded-For palsu dan lolos dari batas percobaan login dan batas invoice per IP.
//    Aplikasi ini dibuka langsung (localhost atau IP Tailscale), tanpa reverse proxy, jadi semua header penerusan
//    dari klien dibuang dan X-Forwarded-For diisi alamat soket yang sebenarnya, sama dengan REMOTE_ADDR di Laravel.
// 2. Beberapa alamat sekaligus. jalankan.bat memakai localhost + IP Tailscale saja, tidak pernah 0.0.0.0,
//    jadi aplikasi tidak terbuka ke Wi-Fi/LAN (SPEC § 7.6).
//
// Pemakaian: node server.mjs [-p PORT] [-H HOST[,HOST...]] [--buka URL]
//   bawaan: port PORT atau 3000, host localhost. --buka membuka browser setelah server siap.
import { spawn } from "node:child_process";
import { createServer } from "node:http";

process.env.NODE_ENV = "production";

const args = process.argv.slice(2);
const option = (short, long, fallback) => {
  const index = args.findIndex((arg) => arg === short || arg === long);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const port = Number(option("-p", "--port", process.env.PORT ?? "3000"));
const hostnames = option("-H", "--hostname", "localhost")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);
const openUrl = option(null, "--buka", null);

const FORWARDING_HEADERS = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-port", "x-real-ip", "forwarded"];

const { default: next } = await import("next");
const app = next({ dev: false, hostname: hostnames[0], port });
const handle = app.getRequestHandler();
await app.prepare();

const listening = await Promise.all(
  hostnames.map(
    (hostname) =>
      new Promise((resolve) => {
        const server = createServer((req, res) => {
          for (const name of FORWARDING_HEADERS) delete req.headers[name];
          req.headers["x-forwarded-for"] = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
          handle(req, res);
        });
        server.once("error", (error) => {
          console.error(`> Tidak bisa mendengarkan di ${hostname}:${port} (${error.code ?? error.message})`);
          resolve(false);
        });
        server.listen(port, hostname, () => {
          const shown = hostname.includes(":") ? `[${hostname}]` : hostname;
          console.log(`> Jastip China siap di http://${shown}:${port}`);
          resolve(true);
        });
      }),
  ),
);

if (!listening.some(Boolean)) {
  console.error("> Server tidak berjalan di alamat mana pun. Port mungkin sedang dipakai program lain.");
  process.exit(1);
}

if (openUrl) {
  const opener =
    process.platform === "win32"
      ? spawn("cmd", ["/c", "start", "", openUrl], { detached: true, stdio: "ignore" })
      : spawn(process.platform === "darwin" ? "open" : "xdg-open", [openUrl], { detached: true, stdio: "ignore" });
  opener.unref();
}
