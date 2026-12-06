// Cada hora: añade a productos.json ofertas nuevas y borra las caducadas.
// Renueva productos.json con ofertas de Amazon.es del 50 % o más (o posibles errores de precio).
// Fuente: RSS públicos de Chollometro. No se accede a Amazon: solo se lee el ASIN del enlace de la oferta.
import { readFileSync, writeFileSync } from "node:fs";

const TAG = "pelotaofertas-21", MIN_DTO = 50, DIAS = 1, MAX = 60;
const FEEDS = ["https://www.chollometro.com/rss/hot", "https://www.chollometro.com/rss/nuevos",
  "https://www.chollometro.com/rss/comercios/amazon-es", "https://www.chollometro.com/rss/grupos/amazon",
  "https://www.chollometro.com/rss/grupos/errores-de-precio", "https://www.chollometro.com/rss/destacados"];
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const ERROR = /error de precio|errores de precio|bug de precio|precio err[oó]neo|\bmistake\b/i;
const CATS = {
  "Tecnología": /electr[oó]nica|inform[aá]tica|tel[eé]fon|gaming|videojuego|auricular|m[oó]vil|tablet|port[aá]til|monitor|teclado|rat[oó]n|c[aá]mara|smartwatch|altavoz|cargador|usb|ssd|router|consola|bombilla|led\b/i,
  "Cocina": /cocina|freidora|sart[eé]n|olla|cafetera|caf[eé]|batidora|horno|microondas|vajilla|aceite|alimenta|supermercado|bebida/i,
  "Belleza": /belleza|salud|cuidado personal|crema|perfume|maquillaje|colorete|champ[uú]|secador|afeitad|depilad|cosm[eé]tic/i,
  "Deporte": /deporte|deportiv|moda|zapatilla|camiseta|sudadera|polo\b|ropa|bolso|fitness|running|bicicleta/i,
  "Juguetes": /juguete|juego|lego|funko|mu[ñn]ec|puzzle|peluche|beb[eé]|infantil|ni[ñn]o|play-doh|maqueta/i,
};
const EMOJI = { "Tecnología": "💻", "Hogar": "🏠", "Cocina": "🍳", "Belleza": "💄", "Deporte": "🏃", "Juguetes": "🧸" };

const get = async (u) => { const r = await fetch(u, { headers: { "user-agent": UA, "accept-language": "es-ES" } }); if (!r.ok) throw new Error(u + " " + r.status); return r.text(); };
const last = (s, re) => { let m, v = null; const r = new RegExp(re, "g"); while ((m = r.exec(s))) v = m[1]; return v; };
const isAmazon = (h) => /(^|\.)amazon\.es$/i.test(h);
const cleanTitle = (t) => t.replace(/^\s*-?\d+°\s*-\s*/, "").split(/\s*(\|\||\|)\s*/)[0].replace(/\(?\s*\d+(?:[.,]\d+)?\s*€\)?/g, "").replace(/\s+/g, " ").trim().slice(0, 110);

// Foto de Amazon enlazada (no copiada). Si Amazon da un 1x1 o falla, la oferta se descarta (sin el widget de anuncios: pondría cookies).
const IMG_P = (a) => `https://images-na.ssl-images-amazon.com/images/P/${a}.01._SCLZZZZZZZ_SX500_.jpg`;
async function imgOK(u) { try { const r = await fetch(u, { headers: { "user-agent": UA } }); return r.ok && (await r.arrayBuffer()).byteLength > 1500; } catch { return false; } }
async function fotoDe(a) { for (const u of [IMG_P(a), IMG_P(a).replace("images-na.ssl-images-amazon.com", "images-eu.ssl-images-amazon.com")]) if (await imgOK(u)) return u; return null; }

async function asinDe(id) {
  let u = `https://www.chollometro.com/visit/threadmain/${id}`;
  for (let i = 0; i < 8; i++) {
    const h = new URL(u);
    const m = h.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    if (m && isAmazon(h.hostname)) return m[1].toUpperCase();
    if (isAmazon(h.hostname)) return null; // nunca se descarga Amazon
    const r = await fetch(u, { redirect: "manual", headers: { "user-agent": UA } });
    const loc = r.headers.get("location");
    if (!loc) return null;
    u = new URL(loc, u).toString();
  }
  return null;
}

async function datosOferta(url, id) {
  const h = await get(url);
  const i = h.indexOf(`"threadId":"${id}"`);
  if (i < 0) return null;
  const antes = h.slice(Math.max(0, i - 2500), i), w = h.slice(Math.max(0, i - 2500), i + 1500);
  const price = parseFloat(last(antes, '"price":([\\d.]+)')), prev = parseFloat(last(antes, '"nextBestPrice":([\\d.]+)'));
  const pd = parseInt(last(antes, '"priceDiscount":(\\d+)'));
  const dto = pd || (price && prev > price ? Math.round((1 - price / prev) * 100) : 0);
  return { dto, expirada: /"isExpired":true/.test(w), host: last(w, '"linkHost":"([^"]+)"') || "" };
}

const ahora = Date.now(), limite = ahora - DIAS * 864e5;
let items = JSON.parse(readFileSync("productos.json", "utf8"));
items = items.map((x) => (x.fecha ? x : { ...x, fecha: new Date(ahora).toISOString() }));

// Quitar las que han caducado, son antiguas o no tienen foto
const vivos = [], sinFoto = [];
let revisadasFoto = 0;
// Las que salen por antiguas no vuelven a entrar en 7 días (evita que la misma oferta se quede "para siempre")
const RECIENTES = ".github/caducadas.json";
let caducadas = {}; try { caducadas = JSON.parse(readFileSync(RECIENTES, "utf8")); } catch {}
for (const [a, t] of Object.entries(caducadas)) if (Date.parse(t) < ahora - 7 * 864e5) delete caducadas[a];
const asinDeItem = (x) => (x.enlace.match(/\/dp\/([A-Z0-9]{10})/) || (x.imagen || "").match(/\/P\/([A-Z0-9]{10})/) || [])[1];
for (const x of items) {
  if (Date.parse(x.fecha) < limite) { const a = asinDeItem(x); if (a) caducadas[a] = new Date(ahora).toISOString(); console.log("Más de 1 día, quitada:", x.titulo); continue; }
  if (x.auto) { try { const d = await datosOferta(x.fuente, x.auto); if (d && (d.expirada || (d.dto && d.dto < MIN_DTO && !x.error))) { console.log("Terminada, quitada:", x.titulo); continue; } } catch {} }
  if (x.imagen && !/m\.media-amazon\.com/.test(x.imagen)) {
    revisadasFoto++;
    if (!(await imgOK(x.imagen))) {
      const a = (x.enlace.match(/[A-Z0-9]{10}/) || [])[0], f = a && (await fotoDe(a));
      if (f) x.imagen = f; else if (x.auto) sinFoto.push(x);
    }
  }
  vivos.push(x);
}
// Si fallan casi todas, Amazon está bloqueando al robot: no se quita nada ni se comprueban fotos esta vez.
const bloqueado = revisadasFoto >= 5 && sinFoto.length > revisadasFoto * 0.7;
if (bloqueado) console.log("Las fotos no responden desde GitHub: no quito ninguna esta vez.");
else for (const x of sinFoto) { console.log("Sin foto, quitada:", x.titulo); vivos.splice(vivos.indexOf(x), 1); }
items = vivos;

// Productos que JAVI ha pedido quitar: no vuelven a entrar
let bloqueados = []; try { bloqueados = readFileSync(".github/bloqueados.txt", "utf8").match(/[A-Z0-9]{10}/g) || []; } catch {}
items = items.filter((x) => !bloqueados.some((a) => x.enlace.includes(a)));
const vistos = new Set([...bloqueados, ...Object.keys(caducadas), ...items.map((x) => (x.enlace.match(/[A-Z0-9]{10}/) || [])[0]).filter(Boolean)]);
let nuevos = 0, revisadas = 0;
for (const feed of FEEDS) {
  let xml; try { xml = await get(feed); } catch (e) { console.log("Feed falló:", e.message); continue; }
  for (const it of xml.split("<item>").slice(1)) {
    if (!/<pepper:merchant name="Amazon"/.test(it)) continue;
    const link = (it.match(/<link>([^<]+)/) || [])[1] || "", id = (link.match(/-(\d+)$/) || [])[1];
    const titulo0 = (it.match(/<title><!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || "";
    const cat0 = (it.match(/<category><!\[CDATA\[([\s\S]*?)\]\]>/) || [])[1] || "";
    if (!id || items.some((x) => x.auto === id)) continue;
    revisadas++;
    try {
      const d = await datosOferta(link, id);
      if (!d || d.expirada || (d.host && !/amazon\.es|amzn\./.test(d.host))) continue;
      const esError = ERROR.test(titulo0);
      if (d.dto < MIN_DTO && !esError) continue;
      const asin = await asinDe(id);
      if (!asin || vistos.has(asin)) continue;
      vistos.add(asin);
      const foto = bloqueado ? IMG_P(asin) : await fotoDe(asin);
      if (!foto) { console.log("Sin foto, no la añado:", asin); continue; }
      const titulo = cleanTitle(titulo0) || "Oferta en Amazon";
      const categoria = Object.keys(CATS).find((c) => CATS[c].test(cat0 + " " + titulo)) || "Hogar";
      items.unshift({ titulo, categoria, enlace: `https://www.amazon.es/dp/${asin}?tag=${TAG}`,
        imagen: foto, // enlazada, no copiada (opción A de JAVI)
        emoji: EMOJI[categoria], fecha: new Date(ahora).toISOString(), auto: id, fuente: link, ...(esError ? { error: true } : {}) });
      nuevos++;
      console.log(`+ ${d.dto}%${esError ? " (error de precio)" : ""} ${asin} ${titulo}`);
    } catch (e) { console.log("Saltada", id, e.message); }
    await new Promise((r) => setTimeout(r, 400));
  }
}
items.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
items = items.slice(0, MAX);
writeFileSync(RECIENTES, JSON.stringify(caducadas, null, 1) + "\n");
writeFileSync("productos.json", JSON.stringify(items, null, 1) + "\n");
console.log(`Revisadas ${revisadas}, nuevas ${nuevos}, total en la web ${items.length}`);
