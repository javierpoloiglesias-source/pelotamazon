// Publica en Telegram los productos nuevos de productos.json (los que no estaban en el commit anterior).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

const TOKEN = process.env.TELEGRAM_TOKEN;
if (!TOKEN) { console.log("Falta el secreto TELEGRAM_TOKEN: no publico nada."); process.exit(0); }
const api = (m, body) => fetch(`https://api.telegram.org/bot${TOKEN}/${m}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
}).then(r => r.json());

// 1) Canal: guardado en el repo, o detectado al añadir el bot como administrador.
const FILE = ".github/telegram-canal.txt";
let chat = existsSync(FILE) ? readFileSync(FILE, "utf8").trim() : "";
if (!chat) {
  const up = await api("getUpdates", { allowed_updates: ["my_chat_member", "channel_post"] });
  for (const u of (up.result || []).reverse()) {
    const c = (u.my_chat_member || u.channel_post || {}).chat;
    if (c && c.type === "channel") { chat = String(c.id); break; }
  }
  if (!chat) { console.log("No encuentro el canal: añade el bot como administrador del canal y vuelve a lanzar."); process.exit(0); }
  writeFileSync(FILE, chat + "\n");
  console.log("Canal detectado:", chat);
}

// 2) Productos nuevos respecto al commit anterior.
const ahora = JSON.parse(readFileSync("productos.json", "utf8"));
let antes = [];
const before = process.argv[2];
if (before && !/^0+$/.test(before)) {
  try { antes = JSON.parse(execSync(`git show ${before}:productos.json`, { encoding: "utf8" })); } catch {}
}
const vistos = new Set(antes.map(p => p.enlace));
const asin = (u) => (u.match(/[A-Z0-9]{10}/) || [u])[0];
const vistosAsin = new Set(antes.map(p => asin(p.enlace || "")));
let nuevos = ahora.filter(p => p.enlace && !vistos.has(p.enlace) && !vistosAsin.has(asin(p.enlace)) && !p.ejemplo);
if (nuevos.length > 5) { console.log(`${nuevos.length} nuevos: publico solo los 5 más recientes (evito spam).`); nuevos = nuevos.slice(0, 5); }

// 3) Publicar (sin fotos propias de Amazon: Telegram muestra la vista previa del enlace).
for (const p of nuevos) {
  const texto = `${p.emoji || "🔥"} ${p.titulo}\n💶 Mira el precio de hoy 👉 ${p.enlace}\n\n🌐 Más chollos: https://pelotaofertas.netlify.app\nEn calidad de Afiliado de Amazon, obtengo ingresos por las compras adscritas que cumplen los requisitos aplicables.\n#publi #chollo`;
  const r = await api("sendMessage", { chat_id: chat, text: texto });
  console.log(r.ok ? `Publicado: ${p.titulo}` : `Error: ${JSON.stringify(r)}`);
}
if (!nuevos.length) console.log("Nada nuevo que publicar.");
