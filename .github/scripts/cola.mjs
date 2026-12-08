// Lee .github/cola.txt (enlaces de Amazon que pega JAVI), los añade arriba en productos.json y vacía la cola.
// Formato de cada línea: <enlace> [| título opcional]
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const TAG = "pelotaofertas-21";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const CATS = {
  "Tecnología": /auricular|m[oó]vil|smartphone|tablet|port[aá]til|ordenador|monitor|teclado|rat[oó]n|c[aá]mara|gafas|reloj|smartwatch|altavoz|\btv\b|televis|cargador|usb|ssd|router|consola|echo|alexa|kindle|arrancador|bater[ií]a|power ?bank/i,
  "Cocina": /cocina|freidora|sart[eé]n|olla|cacerola|cazo|cafetera|batidora|horno|microondas|tostador|cuchill|vaso|nevera|termo/i,
  "Belleza": /belleza|m[aá]scara|pesta[ñn]|labial|rimmel|maybelline|crema|perfume|maquillaje|champ[uú]|secador|plancha de pelo|afeitad|depilad|cepillo|tensi[oó]metro|salud|masaje/i,
  "Deporte": /deporte|deportiv|fitness|yoga|pesas|mancuerna|bicicleta|running|zapatilla|bota|camiseta|pantal[oó]n|sudadera|chaqueta|gimnasio|bal[oó]n/i,
  "Juguetes": /juguete|lego|mu[ñn]ec|puzzle|juego de mesa|peluche|ni[ñn]o|ni[ñn]a|infantil|beb[eé]/i,
};
const EMOJI = { "Tecnología": "💻", "Hogar": "🏠", "Cocina": "🍳", "Belleza": "💄", "Deporte": "🏃", "Juguetes": "🧸" };
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

async function abrir(url) {
  let u = url;
  for (let i = 0; i < 8; i++) {
    const r = await fetch(u, { redirect: "manual", headers: { "user-agent": UA, "accept-language": "es-ES" } });
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u).toString(); continue; }
    const html = await r.text().catch(() => "");
    // Algunas webs intermedias redirigen con JavaScript o meta refresh
    const sig = (html.match(/(?:location(?:\.href)?\s*=\s*|url=|href=)["']?(https?:\/\/[^"'\s>]*amazon\.[a-z.]+\/[^"'\s>]*)/i) || [])[1];
    if (sig && i < 7) { u = sig.replace(/&amp;/g, "&"); continue; }
    if (!/amazon\./.test(new URL(u).hostname)) console.log("Página", r.status, u, html.slice(0, 600).replace(/\s+/g, " "));
    return { url: u, html: r.ok ? html : "" };
  }
  return { url: u, html: "" };
}

const lineas = readFileSync(".github/cola.txt", "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
let items = JSON.parse(readFileSync("productos.json", "utf8"));
// Reparar títulos que quedaron genéricos
for (const x of items.filter((x) => x.manual && x.titulo === "Oferta en Amazon")) {
  const asin = (x.enlace.match(/\/dp\/([A-Z0-9]{10})/) || [])[1];
  try {
    // Widget oficial de Amazon Afiliados (devuelve el nombre del producto)
    const w = await fetch(`https://ws-eu.amazon-adsystem.com/widgets/q?ServiceVersion=20070822&OneJS=1&Operation=GetAdHtml&MarketPlace=ES&source=ss&ref=as_ss_li_til&ad_type=product_link&tracking_id=${TAG}&language=es_ES&marketplace=amazon&region=ES&placement=${asin}&asins=${asin}&show_border=true&link_opens_in_new_window=true`, { headers: { "user-agent": UA } }).then((r) => r.text()).catch(() => "");
    const html = w;
    const t = decode((w.match(/id="title"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/) || w.match(/class="[^"]*title[^"]*"[^>]*>([^<]{8,})</) || w.match(/alt="([^"]{8,})"/) || [])[1] || "");
    console.log("Título", asin, t ? t : "(no sale: " + html.slice(0, 120).replace(/\s+/g, " ") + ")");
    if (t) { x.titulo = (t.split(/\s*[|(]\s*|,\s+|\s+-\s+/)[0]).slice(0, 110); x.categoria = Object.keys(CATS).find((c) => CATS[c].test(x.titulo)) || "Hogar"; x.emoji = EMOJI[x.categoria]; }
  } catch (e) { console.log("Título falló", asin, e.message); }
  await new Promise((r) => setTimeout(r, 1500));
}
if (!lineas.length) { writeFileSync("productos.json", JSON.stringify(items, null, 1) + "\n"); console.log("Cola vacía."); process.exit(0); }
const pendientes = [];
for (const linea of lineas) {
  const [enlace0, tit0 = ""] = linea.split("|").map((s) => s.trim());
  let final = enlace0, html = "";
  try { ({ url: final, html } = await abrir(enlace0)); } catch (e) { console.log("No abre", enlace0, e.message); }
  const asin = ((final.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i) || html.match(/\/(?:dp|gp\/product)\/(B0[A-Z0-9]{8})/) || [])[1] || "").toUpperCase();
  if (!asin) { console.log("Sin ASIN, lo dejo en cola:", enlace0, "→", final); pendientes.push(linea); continue; }
  const enlace = /^https:\/\/link\.amazon\//.test(enlace0) ? enlace0 : `https://www.amazon.es/dp/${asin}?tag=${TAG}`; // JAVI prefiere su enlace link.amazon
  if (items.some((x) => (x.enlace || "").includes(asin))) { console.log("Ya estaba:", asin); appendFileSync(".github/cola-hecho.txt", `${enlace0} → ${asin} (ya estaba)\n`); continue; }
  let titulo = tit0 || decode((html.match(/id="productTitle"[^>]*>([\s\S]*?)</) || [])[1] || "") || decode((html.match(/<title>([^<]*)/) || [])[1] || "").replace(/^Amazon\.es\s*:\s*/i, "");
  if (!tit0 && (!titulo || /robot|captcha|^amazon\.es$/i.test(titulo))) { const p = new URL(final).pathname.split("/").filter(Boolean), i = p.indexOf("dp"); titulo = i > 0 ? decodeURIComponent(p[i - 1]).replace(/-/g, " ") : ""; }
  titulo = (titulo.split(/\s*[|(]\s*|,\s+|\s+-\s+/)[0] || "").slice(0, 110);
  if (!titulo) { console.log("Sin nombre, no lo añado:", enlace0, asin); appendFileSync(".github/cola-hecho.txt", `${enlace0} → ${asin} · SIN NOMBRE (no añadido)\n`); continue; }
  const categoria = Object.keys(CATS).find((c) => CATS[c].test(titulo)) || "Hogar";
  items.unshift({ titulo, categoria, enlace, imagen: `https://images-na.ssl-images-amazon.com/images/P/${asin}.01._SCLZZZZZZZ_SX500_.jpg`,
    emoji: EMOJI[categoria], fecha: new Date().toISOString(), manual: true });
  appendFileSync(".github/cola-hecho.txt", `${enlace0} → ${asin} · ${titulo}\n`);
  console.log("+", asin, titulo);
}
writeFileSync("productos.json", JSON.stringify(items, null, 1) + "\n");
writeFileSync(".github/cola.txt", pendientes.join("\n") + (pendientes.length ? "\n" : ""));
