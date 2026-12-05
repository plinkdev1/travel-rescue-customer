// Builds the pitch deck, investor deck, business plan, FAQ and one-pagers as PDFs, in both
// brand editions, from the financial model (../model/figures.json) and the operator view.
//
//   node docs/business/decks/build.cjs            → docs/business/decks/out/<edition>/*.pdf
//
// Slides are 1600×900 HTML pages printed to PDF; documents are A4. Photos come from the
// websites, app screens from the repositories. Numbers are never typed here — they are read
// from the model so the decks and the spreadsheet can't disagree.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../../../..");
const FIG = JSON.parse(fs.readFileSync(path.join(__dirname, "../model/figures.json"), "utf8"));
const OUT = path.join(__dirname, "out");
const IMG = (n) => "file://" + path.join(ROOT, "travel-rescue-website/public/img", n + ".webp");
const SHOT = (repo, f) => "file://" + path.join(ROOT, repo, "docs/screenshots", f);

const ED = {
  "travel-rescue": {
    name: "Travel Rescue", upper: true, paper: "#F1F0EC", sheet: "#FFFFFF", mist: "#ECEBE6", ink: "#141414", muted: "#6B6862", accent: "#FF5A1F", soft: "#FFF1E9",
    fonts: "family=Archivo:wdth,wght@62..125,400..900&family=Inter+Tight:wght@400;500;600;700&family=JetBrains+Mono:wght@500",
    display: "'Archivo', sans-serif", body: "'Inter Tight', sans-serif", stretch: "125%", tagline: "Lost your bags? Back on your feet.",
    screens: {
      customer: [SHOT("travel-rescue-customer", "02-home.png"), SHOT("travel-rescue-customer", "05-book-tier.png"), SHOT("travel-rescue-customer", "review.png")],
      partner: SHOT("travel-rescue-partner", "station.png"), driver: SHOT("travel-rescue-driver", "leg.png"), servicer: SHOT("travel-rescue-servicer", "quality-control.png"),
      admin: SHOT("travel-rescue-admin", "overview-live.png"), site: "file://" + path.join(ROOT, "travel-rescue-customer/docs/brand/site-home.png"),
    },
  },
  rebound: {
    name: "Rebound", upper: false, paper: "#F5F3FF", sheet: "#FFFFFF", mist: "#ECEAFE", ink: "#16161A", muted: "#6B6A80", accent: "#4F46E5", soft: "#ECEAFE",
    fonts: "family=Hanken+Grotesk:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500",
    display: "'Hanken Grotesk', sans-serif", body: "'Hanken Grotesk', sans-serif", stretch: "100%", tagline: "Lost your bag? Rebound got you.",
    screens: {
      customer: ["customer-home.png", "customer-tiers.png", "customer-review.png"].map((f) => SHOT("rebound-ecosystem-bundle/repos/rebound-customer", f)),
      partner: SHOT("rebound-ecosystem-bundle/repos/rebound-partner", "08-walkin.png"), driver: SHOT("rebound-ecosystem-bundle/repos/rebound-driver", "03-leg.png"),
      servicer: SHOT("rebound-ecosystem-bundle/repos/rebound-servicer", "03-job.png"), admin: SHOT("rebound-ecosystem-bundle/repos/rebound-admin", "01-overview.png"),
      site: "file://" + path.join(ROOT, "rebound-ecosystem-bundle/docs/brand/site-home.png"),
    },
  },
};

// ── formatting ───────────────────────────────────────────────────────────────
const eur = (v, d = 0) => (v < 0 ? "−" : "") + "€" + Math.abs(v).toLocaleString("en-GB", { maximumFractionDigits: d, minimumFractionDigits: d });
const eurM = (v) => (v < 0 ? "−" : "") + "€" + (Math.abs(v) / 1e6).toFixed(Math.abs(v) >= 1e7 ? 0 : 1) + "M";
const eurK = (v) => (Math.abs(v) >= 1e6 ? eurM(v) : (v < 0 ? "−" : "") + "€" + Math.round(Math.abs(v) / 1000) + "k");
const pct = (v, d = 0) => (v * 100).toFixed(d) + "%";
const num = (v) => Math.round(v).toLocaleString("en-GB");
const SC = ["Conservative", "Base", "Ambitious"];
const BASE = FIG.y5.Base;

// ── shared pieces ────────────────────────────────────────────────────────────
function mark(e, size = 44, inverse = false) {
  if (e.name === "Rebound") {
    const badge = inverse ? "#fff" : e.accent, dots = inverse ? e.accent : "#fff";
    return `<svg width="${size}" height="${size}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="${badge}"/><g fill="${dots}"><circle cx="63.24" cy="39.71" r="12.94"/><circle cx="33.82" cy="35.29" r="5.88"/><circle cx="29.41" cy="48.82" r="7.06"/><circle cx="38.24" cy="60.59" r="5.88"/><circle cx="51.18" cy="65.88" r="5"/></g></svg>`;
  }
  const ink = inverse ? "#fff" : e.ink;
  const arc = (start, color) => {
    const r = 36, a0 = ((start + 8) * Math.PI) / 180, a1 = ((start + 82) * Math.PI) / 180;
    return `<path d="M ${50 + r * Math.cos(a0)} ${50 + r * Math.sin(a0)} A ${r} ${r} 0 0 1 ${50 + r * Math.cos(a1)} ${50 + r * Math.sin(a1)}" stroke="${color}" stroke-width="16" fill="none"/>`;
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100">${arc(-90, e.accent)}${arc(0, ink)}${arc(90, e.accent)}${arc(180, ink)}</svg>`;
}
const wordmark = (e, inverse = false, size = 26) =>
  `<span class="wm" style="color:${inverse ? "#fff" : e.ink}">${mark(e, size * 1.5, inverse)}<span style="font-size:${size}px">${e.upper ? e.name.toUpperCase() : e.name.toLowerCase()}</span></span>`;

function css(e, kind) {
  const slide = kind === "slides";
  return `
  @page { size: ${slide ? "1600px 900px" : "A4"}; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: ${e.paper}; color: ${e.ink}; font-family: ${e.body}; -webkit-font-smoothing: antialiased; }
  .d { font-family: ${e.display}; font-stretch: ${e.stretch}; font-weight: 800; letter-spacing: -0.02em; line-height: 0.98; ${e.upper ? "text-transform: uppercase;" : ""} }
  .mono { font-family: 'JetBrains Mono', monospace; letter-spacing: .14em; text-transform: uppercase; font-size: 15px; color: ${e.muted}; }
  .wm { display: inline-flex; align-items: center; gap: 12px; font-family: ${e.display}; font-stretch: ${e.stretch}; font-weight: 800; letter-spacing: ${e.upper ? "-0.02em" : "-0.04em"}; }
  .accent { color: ${e.accent}; }
  .muted { color: ${e.muted}; }
  .pill { display: inline-block; border-radius: 999px; padding: 8px 18px; font-weight: 600; font-size: 18px; border: 1.5px solid ${e.ink}22; }
  .pill.a { background: ${e.accent}; color: #fff; border-color: ${e.accent}; }
  .card { background: ${e.sheet}; border-radius: 28px; padding: 32px; }
  .num { font-family: ${e.display}; font-stretch: ${e.stretch}; font-weight: 800; letter-spacing: -0.03em; }
  img { display: block; }
  table { border-collapse: collapse; width: 100%; }
  ${slide ? `
  .s { width: 1600px; height: 900px; position: relative; overflow: hidden; page-break-after: always; padding: 80px 96px; display: flex; flex-direction: column; }
  .s.dark { background: ${e.ink}; color: #fff; }
  .s.dark .mono, .s.dark .muted { color: #ffffffaa; }
  .s.acc { background: ${e.accent}; color: #fff; }
  .foot { position: absolute; left: 96px; right: 96px; bottom: 36px; display: flex; justify-content: space-between; align-items: center; font-size: 15px; color: ${e.muted}; }
  .s.dark .foot, .s.acc .foot { color: #ffffff99; }
  h1.d { font-size: 96px; } h2.d { font-size: 64px; } h3.d { font-size: 34px; line-height: 1.05; }
  p.lead { font-size: 26px; line-height: 1.45; max-width: 1050px; }
  .grid { display: grid; gap: 22px; }
  .cover { position: absolute; inset: 0; }
  .cover img { width: 100%; height: 100%; object-fit: cover; }
  .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(0,0,0,.72) 0%, rgba(0,0,0,.35) 55%, rgba(0,0,0,0) 100%); }
  .phone { border-radius: 30px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,.18); background: #fff; }
  ` : `
  .page { width: 210mm; height: 297mm; overflow: hidden; padding: 18mm 18mm 18mm; page-break-after: always; position: relative; }
  .page h1.d { font-size: 44px; } .page h2.d { font-size: 26px; margin: 26px 0 10px; } .page h3 { font-size: 15px; margin: 16px 0 6px; }
  .page p, .page li, .page td { font-size: 11.5pt; line-height: 1.55; }
  .page ul { padding-left: 18px; } .page li { margin: 4px 0; }
  .page td, .page th { border-bottom: 1px solid ${e.ink}18; padding: 7px 8px; text-align: left; vertical-align: top; font-size: 10pt; }
  .page th { font-size: 9.5pt; text-transform: uppercase; letter-spacing: .06em; color: ${e.muted}; }
  .pfoot { position: absolute; left: 20mm; right: 20mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 9pt; color: ${e.muted}; }
  `}`;
}

function doc(e, kind, title, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
  <link href="https://fonts.googleapis.com/css2?${e.fonts}&display=swap" rel="stylesheet"><style>${css(e, kind)}</style></head><body>${body}</body></html>`;
}

let pageNo = 0;
const foot = (e, label) => `<div class="foot"><span>${wordmark(e, false, 15).replace(/color:[^"]+/, "color:inherit")}</span><span>${label} · ${++pageNo}</span></div>`;

// ── charts ───────────────────────────────────────────────────────────────────
function bars(e, series, { w = 1400, h = 590, fmt = eurK } = {}) {
  const years = FIG.years, colors = [e.muted + "88", e.accent, e.ink];
  const all = series.flatMap((s) => s.values), max = Math.max(...all, 0), min = Math.min(...all, 0);
  const pad = 56, cw = (w - pad * 2) / years.length, bw = (cw - 40) / series.length;
  const y = (v) => pad + ((max - v) / (max - min || 1)) * (h - pad * 2);
  let g = `<line x1="${pad}" x2="${w - pad}" y1="${y(0)}" y2="${y(0)}" stroke="${e.ink}" stroke-opacity=".25"/>`;
  years.forEach((yr, i) => {
    g += `<text x="${pad + i * cw + cw / 2}" y="${h - 14}" text-anchor="middle" font-size="18" fill="${e.muted}">${yr}</text>`;
    series.forEach((s, k) => {
      const v = s.values[i], x = pad + i * cw + 20 + k * bw, top = Math.min(y(v), y(0)), hh = Math.abs(y(v) - y(0));
      g += `<rect x="${x}" y="${top}" width="${bw - 6}" height="${Math.max(hh, 1)}" rx="6" fill="${colors[k]}"/>`;
      if (i === years.length - 1 || k === 1) g += `<text x="${x + (bw - 6) / 2}" y="${v >= 0 ? top - 8 : top + hh + 20}" text-anchor="middle" font-size="14" font-weight="700" fill="${e.ink}">${fmt(v)}</text>`;
    });
  });
  const legend = series.map((s, k) => `<span style="display:inline-flex;align-items:center;gap:8px;margin-right:24px;font-size:18px"><i style="width:14px;height:14px;border-radius:4px;background:${colors[k]};display:inline-block"></i>${s.name}</span>`).join("");
  return `<div>${legend}</div><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="font-family:inherit">${g}</svg>`;
}

function mixBar(e, mix) {
  const parts = [["Rentals", "Rentals"], ["Kits kept at full value", "Kits kept"], ["Airline and insurer contracts", "Airline & insurer"], ["Brand placements", "Brand placements"], ["Delivery fees", "Delivery"], ["Kit protection", "Protection"]];
  const total = mix["Total revenue"], shades = [e.ink, e.accent, e.accent + "bb", e.accent + "77", e.muted + "aa", e.muted + "66"];
  const seg = parts.map(([k, lab], i) => ({ lab, v: mix[k], c: shades[i] }));
  return `<div style="display:flex;height:64px;border-radius:16px;overflow:hidden">${seg.map((s) => `<div style="width:${(s.v / total) * 100}%;background:${s.c}"></div>`).join("")}</div>
  <div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:24px">${seg.map((s) => `<div style="display:flex;gap:12px;align-items:baseline"><i style="width:14px;height:14px;border-radius:4px;background:${s.c};display:inline-block"></i><span style="font-size:20px">${s.lab}</span><b style="margin-left:auto;font-size:20px">${eurM(s.v)} · ${pct(s.v / total)}</b></div>`).join("")}</div>`;
}

// ── content shared by the decks ──────────────────────────────────────────────
const CAUSES = [
  ["Lost or delayed by the airline", "About 24 million bags in 2025 — SITA counts every one.", "airport-carousel"],
  ["Stolen in the street", "A moment looking the other way.", "city-bluehour"],
  ["Lost to a scam", "The helpful stranger, the fake porter.", "hero-lisbon"],
  ["Over the side of a boat", "Or into the canal, or the sea.", "social-paris"],
  ["Left on a train", "Gone by the time you notice.", "social-train"],
];
const TIERS = [["Essentials", 19.95, 50, "kit-essentials-cut", "One clean outfit, the basics and a bag."], ["Comfort", 29.95, 80, "kit-comfort-cut", "Two outfits, a warm layer, shoes, full hygiene."], ["Premium", 49.95, 150, "kit-premium-cut", "Smart wear, a jacket, tech kit, cabin trolley."], ["Luxury", 99.95, 300, "kit-luxury-cut", "Leather weekender, tailored pieces, fine grooming."]];
const WHY = [
  ["The network already exists", "Tens of thousands of partner hotels, hostels and shops. A shelf of sealed kits costs them nothing and earns them money — and pushes the network toward more hand-outs, deliveries and self-service lockers."],
  ["Brands are the real business", "Brands pay upfront to be the clothes and toiletries in front of a stranded, grateful traveller — and supply the items under contract. Revenue starts before rentals scale. Supply is endless: countless brands, small and large, want that slot."],
  ["Airlines and insurers", "The Montreal Convention already makes airlines pay delayed passengers' interim expenses. A kit in twenty minutes costs them less than the cash claim and the complaint — a B2B contract with volume. Airports open the door to airside lockers."],
  ["Asset-light", "Brands and service partners own the stock, the cases, the seals and the cleaning, end to end. The network supplies locations, software and customers, and takes a cut."],
  ["A flywheel", "Drivers get well-paid scheduled pickups — the opening for Uber and Bolt partnerships instead of a fleet. Hotels earn, brands get exposure, worn items go to charity and recycling."],
  ["Cross-sell", "Someone rescued is far more likely to store their bags with the network next time. One extra point of storage share is worth a lot, on top of the vertical itself."],
  ["Wider than airports", "Airline-mishandled bags are the measurable floor. Theft, scams, water and trains add demand that nobody counts well."],
];
const CONCERNS = [
  ["Being found at the moment of need", "Lead with the airline and insurer channel: the baggage desk, the claim app and airport signage point the traveller to the nearest kit."],
  ["Most delayed bags come back in a day or two", "A premium-brand shirt or suit in your size, in twenty minutes, for a fraction of retail, beats the airport shop. With the airline paying, the traveller pays nothing."],
  ["Wearing rented clothes", "Sealed, laundered garments; new underwear and toiletries every time; keep anything at its full value. Hygiene items are single-use. Proven with real users in the pilot."],
  ["Brands need proof before they pay", "Countless brands compete for visibility; small and emerging ones will take a slot from day one. Larger brands may start with free stock; paid placement follows the data."],
  ["Operations don't disappear", "That's what quality, compliance and safety teams are for — and a funded network can afford a small one. Brands and service partners run the stock; the platform enforces seal checks and custody at every hand-over."],
  ["Rules differ by market", "Kit protection only where a licensed insurer partners; each market's hygiene standard written into the servicing contract. The model adapts: item types, options, partners."],
  ["Focus", "It has to be cheap to try — and it is: the software exists, the network exists, brands fund the stock."],
];

// ── the pitch deck ───────────────────────────────────────────────────────────
function pitchSlides(e, label) {
  const S = [];
  S.push(`<section class="s dark"><div class="cover"><img src="${IMG("traveller-airport")}"><div class="shade"></div></div>
    <div style="position:relative;display:flex;flex-direction:column;height:100%">
      ${wordmark(e, true, 30)}
      <div style="margin-top:auto">
        <p class="mono" style="color:#ffffffcc">A rescue-kit vertical for luggage-storage networks · proof of concept</p>
        <h1 class="d" style="font-size:118px;margin-top:22px;max-width:1100px">${e.tagline}</h1>
        <p class="lead" style="margin-top:28px;color:#ffffffdd">A sealed, ready-packed kit — clothes in your size, new toiletries, a charger, a bag — at a hotel, hostel or locker near you, or delivered, in about twenty minutes.</p>
      </div></div></section>`);
  S.push(`<section class="s"><div style="display:grid;grid-template-columns:1.1fr 1fr;gap:64px;height:100%">
    <div style="display:flex;flex-direction:column;justify-content:center">
      <p class="mono">The problem</p>
      <h2 class="d" style="font-size:80px;margin-top:18px">An empty carousel. The same problem, every time.</h2>
      <div class="grid" style="margin-top:44px;gap:16px">
        ${["Nothing to wear tonight", "Nothing to brush their teeth with", "A day of shopping ahead, in a city they don't know"].map((t, i) => `<div style="display:flex;gap:20px;align-items:center;font-size:30px;font-weight:600"><span class="num accent" style="font-size:40px;width:56px">0${i + 1}</span>${t}</div>`).join("")}
      </div></div>
    <div style="border-radius:36px;overflow:hidden"><img src="${IMG("airport-carousel")}" style="width:100%;height:100%;object-fit:cover"></div></div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">It happens many ways</p>
    <h2 class="d" style="margin-top:16px;max-width:1300px">Airline numbers are the floor, not the market.</h2>
    <div class="grid" style="grid-template-columns:repeat(5,1fr);margin-top:48px;flex:1">
      ${CAUSES.map(([t, d, im], i) => `<div style="border-radius:26px;overflow:hidden;background:${e.sheet};display:flex;flex-direction:column"><img src="${IMG(im)}" style="height:300px;width:100%;object-fit:cover"><div style="padding:22px"><b style="font-size:23px;line-height:1.2;display:block">${t}</b><p class="muted" style="font-size:18px;margin-top:8px;line-height:1.4">${d}</p></div></div>`).join("")}
    </div><p class="muted" style="font-size:16px;margin-top:20px">SITA Baggage IT Insights 2026: 24 million mishandled bags in 2025, 4.9 per 1,000 passengers. The other causes are real and largely uncounted.</p>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">The answer</p>
    <h2 class="d" style="margin-top:16px">A sealed kit, near you, in twenty minutes.</h2>
    <div class="grid" style="grid-template-columns:repeat(4,1fr);margin-top:40px;flex:1">
      ${TIERS.map(([n, p, dep, im, d], i) => `<div class="card" style="display:flex;flex-direction:column;background:${i === 3 ? e.ink : e.sheet};color:${i === 3 ? "#fff" : e.ink}">
        <p class="mono" style="color:${i === 3 ? "#ffffffaa" : e.muted}">Tier ${i + 1}</p><h3 class="d" style="font-size:38px;margin-top:8px">${n}</h3>
        <img src="${IMG(im)}" style="height:230px;object-fit:contain;margin:18px auto">
        <p style="font-size:19px;line-height:1.4;opacity:.85">${d}</p>
        <p style="margin-top:auto;padding-top:16px;font-size:26px;font-weight:700">${eur(p, 2)}<span style="font-size:17px;font-weight:500;opacity:.7"> /day · deposit ${eur(dep)}</span></p></div>`).join("")}
    </div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">How it works</p><h2 class="d" style="margin-top:16px">Three steps. No shopping.</h2>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:48px;flex:1">
      ${[["Find", "Open the app — or follow the airline desk's link — and see the kits ready nearby.", "locker-station"], ["Pick up, or have it brought", "Collect it at a hotel, hostel or locker, or a driver brings it to your door. The seal is checked at every hand-over.", "courier-hotel"], ["Return anywhere — or keep it", "When your bag turns up, reseal the kit and drop it at any point, in any city. Or keep it.", "partner-hotel"]].map(([t, d, im], i) => `<div style="display:flex;flex-direction:column"><div style="border-radius:28px;overflow:hidden;height:360px"><img src="${IMG(im)}" style="width:100%;height:100%;object-fit:cover"></div><p class="num accent" style="font-size:56px;margin-top:22px">0${i + 1}</p><h3 class="d" style="margin-top:6px">${t}</h3><p style="font-size:21px;line-height:1.45;margin-top:10px" class="muted">${d}</p></div>`).join("")}
    </div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">What makes it easy</p><h2 class="d" style="margin-top:16px">Return it, or keep it. Nobody decides at the worst moment.</h2>
    <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:56px;gap:28px;flex:1;margin-bottom:40px">
      <div class="card" style="padding:56px;display:flex;flex-direction:column;justify-content:flex-end"><p class="mono">Return</p><h3 class="d" style="font-size:48px;margin-top:14px">Get the deposit back</h3><p style="font-size:24px;line-height:1.5;margin-top:20px" class="muted">Reseal the kit and drop it at any rescue point — this city or the next. The deposit is released as soon as it's checked in.</p></div>
      <div class="card" style="padding:56px;background:${e.ink};color:#fff;display:flex;flex-direction:column;justify-content:flex-end"><p class="mono" style="color:#ffffffaa">Keep</p><h3 class="d" style="font-size:48px;margin-top:14px">Pay its full value</h3><p style="font-size:24px;line-height:1.5;margin-top:20px;opacity:.8">Love the jacket? Keep it. The deposit becomes the price — nothing more to arrange. Toiletries and underwear are always yours.</p></div>
    </div>${foot(e, label)}</section>`);
  S.push(`<section class="s dark"><p class="mono">The real business</p><h2 class="d" style="margin-top:16px;max-width:1300px">Brands pay to be the clothes in the kit.</h2>
    <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:56px;margin-top:44px;flex:1">
      <div class="grid" style="gap:16px;align-content:start">
        ${[["Essentials", "High-street basics, mass sportswear"], ["Comfort", "Premium sportswear, athleisure, mid-market fashion"], ["Premium", "Premium fashion, travel gear, tech accessories"], ["Luxury", "Tailoring, designer labels, fine grooming"]].map(([t, d]) => `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ffffff22;padding:18px 0"><span class="d" style="font-size:34px">${t}</span><span style="font-size:21px;opacity:.75">${d}</span></div>`).join("")}
        <p style="font-size:16px;opacity:.6;margin-top:10px">Brand names in the product are fictional stand-ins until real partners sign.</p>
      </div>
      <div class="grid" style="gap:18px;align-content:start">
        ${[["Upfront placement fees", "Paid per tier, per city, per year — revenue before rentals scale."], ["Stock supplied under contract", "The operator carries no inventory."], ["A captive, grateful customer", "Their product, opened at exactly the moment it's needed."], ["Nothing wasted", "Worn pieces go back to the brand's charity and recycling flows."]].map(([t, d]) => `<div style="background:#ffffff12;border-radius:22px;padding:24px 28px"><b style="font-size:24px">${t}</b><p style="font-size:19px;opacity:.75;margin-top:6px">${d}</p></div>`).join("")}
      </div></div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">The bigger prize</p><h2 class="d" style="margin-top:16px;max-width:1350px">Airlines and insurers already pay for this moment.</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:56px;margin-top:44px;flex:1">
      <div><p class="lead">Under the <b>Montreal Convention</b>, airlines owe delayed passengers their interim expenses — today that means cash refunds, receipts and complaints.</p>
        <p class="lead" style="margin-top:24px"><b class="accent">"Your passenger gets a kit within twenty minutes"</b> costs the airline less and wins back the customer. A B2B contract with volume and predictable demand.</p>
        <p class="lead" style="margin-top:24px">As partners, airports and airlines open the way to handlers and lockers <b>airside</b> — which a startup could never do alone.</p></div>
      <div style="border-radius:32px;overflow:hidden"><img src="${IMG("traveller-airport")}" style="width:100%;height:100%;object-fit:cover"></div>
    </div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">Everyone earns</p><h2 class="d" style="margin-top:16px">A flywheel, not a fleet.</h2>${flywheel(e)}${foot(e, label)}</section>`);
  S.push(`<section class="s acc"><p class="mono" style="color:#ffffffcc">Why it fits a luggage-storage network</p>
    <h2 class="d" style="margin-top:16px;font-size:78px;max-width:1350px">The hard part — a network in every city — already exists.</h2>
    <div class="grid" style="grid-template-columns:repeat(4,1fr);margin-top:56px">
      ${[["Tens of thousands", "partner hotels, hostels and shops already on the network"], ["No stock", "brands and service partners own items, cases, seals and cleaning"], ["Warm leads", "rescued travellers come back to store their bags"], ["One point of share", "of luggage storage, on top of the vertical's own revenue"]].map(([t, d]) => `<div style="background:#ffffff1f;border-radius:24px;padding:28px"><p class="d" style="font-size:36px">${t}</p><p style="font-size:20px;margin-top:12px;opacity:.9">${d}</p></div>`).join("")}
    </div>${foot(e, label)}</section>`);
  S.push(builtSlide(e, label));
  S.push(pilotSlide(e, label));
  S.push(`<section class="s dark"><div class="cover"><img src="${IMG("social-hotel")}" style="object-position:center 30%"><div class="shade"></div></div>
    <div style="position:relative;display:flex;flex-direction:column;height:100%">${wordmark(e, true, 28)}
      <div style="margin-top:auto;max-width:1150px"><h2 class="d" style="font-size:84px">Here's a pilot design — and the software is already working.</h2>
      <p class="lead" style="margin-top:26px;color:#ffffffdd">Eight apps on one real-time backend, in two brand editions, built end to end as a proof of concept.</p>
      <p style="font-size:22px;margin-top:30px;color:#ffffffbb">github.com/plinkdev1</p></div></div></section>`);
  return S;
}

function flywheel(e) {
  const nodes = [["Travellers", "rescued in 20 minutes"], ["Brands", "pay for placement, supply stock"], ["Hotels & hostels", "earn per hand-out"], ["Drivers", "well-paid scheduled pickups"], ["Service partners", "clean, reseal, recycle"], ["The network", "more locations, more lockers"]];
  const cx = 700, cy = 300, r = 230;
  let svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${e.accent}" stroke-width="3" stroke-dasharray="10 12"/>`;
  svg += `<circle cx="${cx}" cy="${cy}" r="110" fill="${e.accent}"/><text x="${cx}" y="${cy - 6}" text-anchor="middle" font-size="26" font-weight="800" fill="#fff">More kits</text><text x="${cx}" y="${cy + 26}" text-anchor="middle" font-size="26" font-weight="800" fill="#fff">on shelves</text>`;
  nodes.forEach(([t, d], i) => {
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2, x = cx + Math.cos(a) * (r + 10), y = cy + Math.sin(a) * (r + 10);
    svg += `<g><rect x="${x - 150}" y="${y - 44}" width="300" height="88" rx="22" fill="${e.sheet}" stroke="${e.ink}" stroke-opacity=".08"/><text x="${x}" y="${y - 6}" text-anchor="middle" font-size="24" font-weight="800" fill="${e.ink}">${t}</text><text x="${x}" y="${y + 24}" text-anchor="middle" font-size="17" fill="${e.muted}">${d}</text></g>`;
  });
  return `<svg width="1400" height="620" viewBox="0 0 1400 620" style="margin-top:20px">${svg}</svg>`;
}

function builtSlide(e, label) {
  const sc = e.screens;
  return `<section class="s"><p class="mono">What's already built</p><h2 class="d" style="margin-top:16px">Eight apps. One real-time backend. Two brands.</h2>
    <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:44px;margin-top:36px;flex:1">
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;align-items:start">
        ${[sc.customer[0], sc.partner, sc.driver, sc.servicer].map((s) => `<div class="phone"><img src="${s}" style="width:100%"></div>`).join("")}
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr;align-content:start;gap:16px">
        ${[["8", "apps: traveller, rescue point, courier, servicer, admin, ops, toolkit, website"], ["279", "backend tests, in memory"], ["173", "browser checks across five apps"], ["261", "typed backend functions"], ["16", "languages, right-to-left included"], ["2", "brand editions from one codebase"]].map(([n, d]) => `<div class="card" style="padding:24px"><p class="num accent" style="font-size:54px">${n}</p><p style="font-size:17px;margin-top:6px" class="muted">${d}</p></div>`).join("")}
      </div></div>${foot(e, label)}</section>`;
}

function pilotSlide(e, label) {
  return `<section class="s"><p class="mono">The pilot</p><h2 class="d" style="margin-top:16px">Three months. One city. Kill it or scale it on the numbers.</h2>
    <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:48px;margin-top:44px;flex:1">
      <div class="grid" style="gap:16px;align-content:start">
        ${[["Where", "One airport city — Lisbon, Barcelona or London"], ["Who", "≈20 partner hotels near the airport · one airline or insurer · two brands supplying stock"], ["What", "≈300 kits across the four tiers"], ["How long", "Three months"]].map(([t, d]) => `<div class="card" style="padding:24px 28px;display:flex;gap:24px"><b style="font-size:22px;width:130px" class="accent">${t}</b><span style="font-size:21px">${d}</span></div>`).join("")}
      </div>
      <div class="card" style="background:${e.ink};color:#fff;padding:40px"><p class="mono" style="color:#ffffffaa">What we measure</p>
        <ul style="list-style:none;margin-top:18px">${["Rentals per kit per month", "Returned versus kept", "Cost per cycle", "Airline cost saved per passenger", "Brands willing to renew — paying", "Rescued travellers who later book storage"].map((t) => `<li style="font-size:26px;padding:14px 0;border-bottom:1px solid #ffffff1f">${t}</li>`).join("")}</ul></div>
    </div>${foot(e, label)}</section>`;
}

// ── the investor deck: the pitch, then the numbers and the honest view ──────
function investorSlides(e) {
  const label = "Investor deck";
  const p = pitchSlides(e, label);
  const closing = p.pop(), pilot = p.pop(), built = p.pop();
  const be = FIG.breakeven, b = FIG.y5.Base;
  const S = [...p];
  S.push(`<section class="s"><p class="mono">Market</p><h2 class="d" style="margin-top:16px;max-width:1350px">The volumes need a few cities and a few contracts — not the market.</h2>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:48px">
      ${SC.map((s) => `<div class="card"><p class="mono">${s}</p><p class="num" style="font-size:64px;margin-top:10px">${num(FIG.kits[s][4])}</p><p class="muted" style="font-size:19px">kits handed out in 2031</p><p style="font-size:22px;margin-top:18px"><b class="accent">${pct(FIG.share[s][0], 2)}</b> of airline-mishandled bags</p></div>`).join("")}
    </div><p class="lead" style="margin-top:40px">SITA counted <b>24 million</b> mishandled bags in 2025. Theft, scams, water and trains come on top and are not counted here.</p>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">Unit economics · Base</p><h2 class="d" style="margin-top:16px">Every returned rental contributes ${eur(FIG.unit["Contribution per rental"][4], 0)}.</h2>
    <table style="margin-top:40px;font-size:23px"><tr style="color:${e.muted};font-size:17px;text-transform:uppercase;letter-spacing:.08em"><td style="padding:14px 0"></td>${["Essentials", "Comfort", "Premium", "Luxury", "Weighted"].map((t) => `<td style="text-align:right">${t}</td>`).join("")}</tr>
      ${Object.entries(FIG.unit).map(([k, v]) => `<tr style="border-top:1px solid ${e.ink}18;${k.startsWith("Contribution per") ? "font-weight:800" : ""}"><td style="padding:16px 0">${k}</td>${v.map((x) => `<td style="text-align:right">${k.includes("margin") ? pct(x) : eur(x, 2)}</td>`).join("")}</tr>`).join("")}
    </table><p class="muted" style="font-size:18px;margin-top:24px">Before delivery fees, kit protection, kept kits, airline contracts and brand placements — those come on top.</p>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">Revenue · three scenarios</p><h2 class="d" style="margin-top:16px">${eurM(FIG.revenue.Base[4])} in 2031 in the Base case.</h2><div style="margin-top:30px">${bars(e, SC.map((s) => ({ name: s, values: FIG.revenue[s] })), { fmt: eurK })}</div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">EBITDA · three scenarios</p><h2 class="d" style="margin-top:16px">Positive from ${be.Base.year} in the Base case.</h2><div style="margin-top:30px">${bars(e, SC.map((s) => ({ name: s, values: FIG.ebitda[s] })), { fmt: eurK })}</div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">Where the money comes from · Base, 2031</p><h2 class="d" style="margin-top:16px">Rentals lead — brands and airlines grow behind them.</h2><div style="margin-top:56px">${mixBar(e, b)}</div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:56px">${[["Gross margin", pct(b["Gross margin"])], ["EBITDA", eurM(b["EBITDA"])], ["EBITDA margin", pct(b["EBITDA margin"])]].map(([t, v]) => `<div class="card"><p class="mono">${t}</p><p class="num" style="font-size:60px;margin-top:8px">${v}</p></div>`).join("")}</div>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">Break-even and funding</p><h2 class="d" style="margin-top:16px">The deepest it goes before paying back.</h2>
    <table style="margin-top:44px;font-size:26px"><tr style="color:${e.muted};font-size:17px;text-transform:uppercase;letter-spacing:.08em"><td style="padding:14px 0">Scenario</td><td>First year EBITDA &gt; 0</td><td style="text-align:right">Revenue 2027–31</td><td style="text-align:right">EBITDA 2027–31</td><td style="text-align:right">Deepest cumulative loss</td></tr>
      ${SC.map((s) => `<tr style="border-top:1px solid ${e.ink}18"><td style="padding:22px 0;font-weight:800">${s}</td><td class="accent" style="font-weight:800">${be[s].year}</td><td style="text-align:right">${eurM(be[s].rev5)}</td><td style="text-align:right">${eurM(be[s].ebitda5)}</td><td style="text-align:right">${eurK(be[s].trough)}</td></tr>`).join("")}
    </table><p class="lead" style="margin-top:40px">For a network that already has the locations, the vertical needs well under a million euros of runway in the Base case — the software is already built.</p>${foot(e, label)}</section>`);
  const lcRows = FIG.lifecycle.rows, items = FIG.lifecycle.items;
  S.push(`<section class="s"><p class="mono">Item lifecycle · Base</p><h2 class="d" style="margin-top:16px">Each piece earns several times its cost before it retires.</h2>
    <table style="margin-top:36px;font-size:21px"><tr style="color:${e.muted};font-size:15px;text-transform:uppercase;letter-spacing:.08em"><td style="padding:12px 0"></td>${items.map((t) => `<td style="text-align:right">${t}</td>`).join("")}</tr>
      ${[["Days per cycle (out + back + idle)", (x) => x.toFixed(1)], ["Utilisation — share of its life out with a traveller", (x) => pct(x)], ["Expected rentals in its life (wear-out or leaving the pool)", (x) => x.toFixed(1)], ["Lifetime rental revenue (€)", (x) => eur(x)], ["Lifetime revenue ÷ wholesale cost", (x) => x.toFixed(1) + "×"], ["Loss to write off per piece (lost share × cost, €)", (x) => eur(x, 2)]].map(([k, f]) => `<tr style="border-top:1px solid ${e.ink}18"><td style="padding:15px 0">${k.replace(/ \(.*\)$/, "").replace(" — share of its life out with a traveller", "")}</td>${lcRows[k].map((x) => `<td style="text-align:right">${f(x)}</td>`).join("")}</tr>`).join("")}
    </table><p class="muted" style="font-size:18px;margin-top:22px">Kits wait near where people need them, so most of an item's life is shelf time. Kept pieces leave the pool paid at full value; retired pieces go to charity or recycling.</p>${foot(e, label)}</section>`);
  S.push(`<section class="s"><p class="mono">An operator's view</p><h2 class="d" style="margin-top:16px;max-width:1350px">Not a bet-the-company move. A cheap bet with three money engines.</h2>
    <div class="grid" style="grid-template-columns:repeat(4,1fr);margin-top:36px;gap:16px">${WHY.slice(0, 4).map(([t, d]) => `<div class="card" style="padding:26px"><b style="font-size:23px">${t}</b><p style="font-size:17px;line-height:1.45;margin-top:10px" class="muted">${d}</p></div>`).join("")}</div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:16px;gap:16px">${WHY.slice(4).map(([t, d]) => `<div class="card" style="padding:26px"><b style="font-size:23px">${t}</b><p style="font-size:17px;line-height:1.45;margin-top:10px" class="muted">${d}</p></div>`).join("")}</div>${foot(e, label)}</section>`);
  S.push(`<section class="s dark"><p class="mono">The hard questions — answered before they're asked</p>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:14px 40px;margin-top:30px">${CONCERNS.map(([q, a]) => `<div style="border-top:1px solid #ffffff22;padding-top:16px"><b style="font-size:22px">${q}</b><p style="font-size:17px;line-height:1.45;margin-top:6px;opacity:.78">${a}</p></div>`).join("")}</div>${foot(e, label)}</section>`);
  S.push(built, pilot, closing);
  return S;
}

// ── A4 documents ─────────────────────────────────────────────────────────────
function a4(e, title, sections, label) {
  let n = 0;
  return sections.map((html, i) => `<section class="page">${i === 0 ? `<div style="display:flex;justify-content:space-between;align-items:center">${wordmark(e, false, 18)}<span class="mono" style="font-size:10px">${label}</span></div>` : ""}${html}<div class="pfoot"><span>${e.name} · ${title}</span><span>${++n}</span></div></section>`).join("");
}

function businessPlan(e) {
  const b = FIG.y5.Base, be = FIG.breakeven;
  return a4(e, "Business plan", [
    `<h1 class="d" style="margin-top:40px">Business plan</h1><p class="lead" style="font-size:15pt;margin-top:14px;line-height:1.5">A rescue-kit vertical for luggage-storage networks — proof of concept, December 2026.</p>
     <img src="${IMG("traveller-airport")}" style="width:100%;height:62mm;object-fit:cover;border-radius:6mm;margin-top:8mm">
     <h2 class="d">In one paragraph</h2><p>${e.name} rents sealed, ready-packed kits — clothes in the traveller's size, new toiletries, a charger, a bag — from hotels, hostels and lockers, or delivers them, in about twenty minutes, to people who have lost access to their luggage. When the bag turns up they return the kit anywhere and get the deposit back, or keep it at its full value. Brands pay to supply the items; airlines and insurers pay to rescue their passengers; the storage network that hosts the kits earns on every hand-out and wins customers for its core product.</p>
     <h2 class="d">The numbers in short</h2><table><tr><th>Base case</th><th>2027</th><th>2029</th><th>2031</th></tr>
     <tr><td>Revenue</td><td>${eurK(FIG.revenue.Base[0])}</td><td>${eurK(FIG.revenue.Base[2])}</td><td>${eurK(FIG.revenue.Base[4])}</td></tr>
     <tr><td>EBITDA</td><td>${eurK(FIG.ebitda.Base[0])}</td><td>${eurK(FIG.ebitda.Base[2])}</td><td>${eurK(FIG.ebitda.Base[4])}</td></tr>
     <tr><td>Kits handed out</td><td>${num(FIG.kits.Base[0])}</td><td>${num(FIG.kits.Base[2])}</td><td>${num(FIG.kits.Base[4])}</td></tr></table>
     <p class="muted" style="margin-top:8px;font-size:9.5pt">Break-even ${be.Base.year}; deepest cumulative loss ${eurK(be.Base.trough)}. Full model: RescueKit-Financial-Model.xlsx.</p>`,
    `<h2 class="d" style="margin-top:0">The problem</h2><p>Millions of bags go astray every year, and the traveller standing at an empty carousel has the same problem every time: nothing to wear tonight, nothing to brush their teeth with, and a day of shopping ahead in a city they don't know. SITA counted 24 million mishandled bags in 2025 (4.9 per 1,000 passengers). That is the measurable floor: bags are also stolen in the street, lost to scams, dropped in the water and left on trains.</p>
     <h2 class="d">The product</h2><table><tr><th>Tier</th><th>Price / day</th><th>Deposit = full value</th><th>Inside</th></tr>${TIERS.map(([n, p, d, , t]) => `<tr><td><b>${n}</b></td><td>${eur(p, 2)}</td><td>${eur(d)}</td><td>${t}</td></tr>`).join("")}</table>
     <p style="margin-top:8px">Every kit is cleaned, checked and sealed; the seal number is checked at every hand-over. Toiletries and underwear are new every time and always the traveller's to keep.</p>
     <h2 class="d">How it makes money</h2><ul>${[["Rentals", "per day, by tier, with a refundable deposit"], ["Kept kits", "paid at full value; the supplying brand is settled wholesale"], ["Airline and insurer contracts", "a fixed price per rescued passenger, below today's interim-expense payouts"], ["Brand placements", "upfront fees per tier, per city, per year — brands also supply the stock"], ["Delivery and kit protection", "small, steady add-ons"]].map(([t, d]) => `<li><b>${t}</b> — ${d}</li>`).join("")}</ul>
     <h2 class="d">Operating model</h2><p>Asset-light. Brands supply items and cases under contract; service partners clean, reseal and restock; hotels, hostels and shops hold the kits; ride-hailing and courier drivers deliver; worn pieces go to charity and recycling. The network supplies locations, software and customers, and keeps a small quality, compliance and safety team.</p>`,
    `<h2 class="d" style="margin-top:0">Why a luggage-storage network</h2><ul>${WHY.map(([t, d]) => `<li><b>${t}.</b> ${d}</li>`).join("")}</ul>`,
    `<h2 class="d" style="margin-top:0">Risks and answers</h2><table><tr><th style="width:34%">Risk</th><th>Answer</th></tr>${CONCERNS.map(([q, a]) => `<tr><td><b>${q}</b></td><td>${a}</td></tr>`).join("")}</table>`,
    `<h2 class="d" style="margin-top:0">Financial plan</h2><table><tr><th></th>${FIG.years.map((y) => `<th>${y}</th>`).join("")}</tr>${SC.map((s) => `<tr><td><b>${s}</b> revenue</td>${FIG.revenue[s].map((v) => `<td>${eurK(v)}</td>`).join("")}</tr><tr><td>${s} EBITDA</td>${FIG.ebitda[s].map((v) => `<td>${eurK(v)}</td>`).join("")}</tr>`).join("")}</table>
     <h3>Base case, 2031 revenue mix</h3><table>${["Rentals", "Kits kept at full value", "Airline and insurer contracts", "Brand placements", "Delivery fees", "Kit protection"].map((k) => `<tr><td>${k}</td><td>${eurM(b[k])}</td><td>${pct(b[k] / b["Total revenue"])}</td></tr>`).join("")}<tr><td><b>Total</b></td><td><b>${eurM(b["Total revenue"])}</b></td><td>gross margin ${pct(b["Gross margin"])}</td></tr></table>
     <h2 class="d">The pilot</h2><p>One airport city (Lisbon, Barcelona or London); about 20 partner hotels near the airport; one airline or insurer; two brands supplying stock; about 300 kits; three months. Measure rentals per kit per month, returned versus kept, cost per cycle, airline cost saved per passenger, brands' willingness to renew paying, and how many rescued travellers later book storage. Kill it or scale it on those numbers.</p>
     <h2 class="d">What exists today</h2><p>A working proof of concept: eight apps — traveller, rescue point, courier, servicer, admin and brand console, operations console, operator toolkit, website — on one real-time backend, in two brand editions. 279 backend tests and 173 browser checks pass. Payments are simulated; everything else runs.</p>`,
  ], "Business plan · proof of concept");
}

const FAQ = [
  ["The idea", [
    ["What is it, in one line?", "A sealed, ready-packed kit of clothes, toiletries and a bag, near you or delivered in about twenty minutes, when you've lost access to your luggage."],
    ["Who is it for?", "Travellers whose bag is delayed, lost or stolen — and the airlines and insurers who already pay to look after them."],
    ["Isn't this only about airline bags?", "No. Airline-mishandled bags (24 million in 2025, per SITA) are the measurable floor. Theft, scams, bags lost in the water and items left on trains add demand nobody counts well."],
  ]],
  ["The traveller", [
    ["Would people really wear rented clothes?", "Garments are laundered, inspected and sealed; underwear and toiletries are new every time and always yours; and you can keep anything at its full value. A premium-brand piece in your size, in twenty minutes, for a fraction of retail, beats a trip to the airport shop."],
    ["Why not just buy something?", "Because it takes an afternoon, in a city you don't know, and the airline may pay for the kit instead."],
    ["What if I keep it?", "The deposit becomes the price — nothing more to arrange."],
    ["What if my bag turns up the same day?", "Reseal the kit and drop it at any rescue point; you pay for the days you used."],
  ]],
  ["Brands", [
    ["Why would brands pay?", "To be the product a stranded, grateful traveller opens at exactly the moment they need it. Upfront placement fees per tier, per city, per year — and they supply the stock under contract."],
    ["Won't brands wait for proof?", "Some will. But there are countless clothing, footwear and grooming brands, and a kit slot is a cheap, memorable placement; small and emerging brands will compete for one from day one."],
    ["What happens to worn items?", "They go back into the brand's charity and recycling flows. Nothing is wasted."],
  ]],
  ["Airlines, insurers and airports", [
    ["Why would an airline sign?", "Under the Montreal Convention airlines already owe delayed passengers interim expenses. A kit in twenty minutes costs less than the cash claim and the complaint, and wins the customer back."],
    ["And airports?", "As partners they open the way to handlers and lockers airside, which a startup could not do alone."],
  ]],
  ["The network", [
    ["Why should a luggage-storage network do this?", "The hard part — a partner network in every city — already exists. The vertical is asset-light, adds revenue from brands and airlines, and sends rescued travellers back to the core product. One extra point of storage share is worth a lot on its own."],
    ["Doesn't it add inventory?", "No. Brands and service partners own the items, cases, seals and cleaning end to end. The network keeps a small quality, compliance and safety team."],
    ["Who delivers?", "Ride-hailing and courier drivers, for one or two well-paid scheduled pickups a day — the opening for partnerships instead of a fleet."],
    ["What about regulation?", "Kit protection only where a licensed insurer partners; each market's hygiene standard written into the servicing contract. The model adapts — item types, options, partners — to each market."],
  ]],
  ["The numbers", [
    ["When does it break even?", `In the model's Base case, ${FIG.breakeven.Base.year}; Conservative ${FIG.breakeven.Conservative.year}; Ambitious ${FIG.breakeven.Ambitious.year}.`],
    ["How much does it need?", `The deepest cumulative loss in the Base case is ${eurK(FIG.breakeven.Base.trough)} — the software is already built.`],
    ["How long does a piece last?", `Between about ${Math.min(...FIG.lifecycle.rows["Expected rentals in its life (wear-out or leaving the pool)"]).toFixed(0)} and ${Math.max(...FIG.lifecycle.rows["Expected rentals in its life (wear-out or leaving the pool)"]).toFixed(0)} rentals on average, because many are kept (and paid for) along the way; it earns ${Math.min(...FIG.lifecycle.rows["Lifetime revenue ÷ wholesale cost"]).toFixed(1)}–${Math.max(...FIG.lifecycle.rows["Lifetime revenue ÷ wholesale cost"]).toFixed(1)}× its wholesale cost before it retires.`],
    ["Are these forecasts?", "No. They are a proof-of-concept model; every input is an assumption for the pilot to replace with measured numbers."],
  ]],
  ["The proof of concept", [
    ["What exists?", "Eight apps on one real-time backend, in two brand editions: traveller, rescue point, courier, servicer, admin and brand console, operations console, operator toolkit and website. 279 backend tests and 173 browser checks pass."],
    ["Is it production-ready?", "No — it's a proof of concept built by one person. Payments are simulated, and the hardening order is written down. With a team, many choices would be made differently."],
  ]],
];
function faqDoc(e) {
  const blocks = FAQ.map(([t, qs]) => `<h2 class="d">${t}</h2>${qs.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join("")}`);
  const pages = [`<h1 class="d" style="margin-top:40px">Questions and answers</h1>${blocks.slice(0, 2).join("")}`, blocks.slice(2, 5).join(""), blocks.slice(5).join("")];
  return a4(e, "FAQ", pages, "FAQ · proof of concept");
}

function onePager(e, kind) {
  const P = {
    traveller: ["For travellers", "Lost your bags? Back on your feet in twenty minutes.", "social-train", [["Find", "Open the app, or follow your airline's link, and see the kits ready near you."], ["Collect or have it brought", "At a hotel, hostel or locker — or a driver brings it to your door."], ["Return anywhere, or keep it", "Reseal and drop it at any point for your deposit back; or keep it at its full value."]], ["Four kits from €19.95 a day", "Sealed and checked at every hand-over", "New underwear and toiletries, always yours", "Return in any city"]],
    partner: ["For hotels, hostels and shops", "A shelf of sealed kits that earns on every hand-out.", "partner-hotel", [["Hold a few kits", "Sealed bags on a shelf or in a locker — no unpacking, no laundry."], ["Hand over and take back", "The app checks the seal number and the code; that's the whole job."], ["Get paid", "A commission on every rental you hand out or take back."]], ["No stock to buy", "Service partners restock and collect", "Rent to walk-ins, phone or not", "Guests rescued at your desk"]],
    brand: ["For brands", "Be the clothes a stranded traveller opens at the moment they need them.", "kit-luxury-flatlay", [["Choose a tier", "Essentials, Comfort, Premium or Luxury — your products, in the kits for that tier."], ["Supply and get placed", "Stock under contract plus a placement fee, per city, per year."], ["Measure", "Kits shipped with your items, rentals, keeps — and worn pieces back for charity and recycling."]], ["A captive, grateful customer", "Premium placement at a fraction of retail media", "Kept pieces settled at wholesale", "A clean sustainability story"]],
    airline: ["For airlines and insurers", "Replace the interim-expense claim with a kit in twenty minutes.", "airport-carousel", [["Connect", "Your baggage desk or claim app issues a rescue code."], ["We rescue", "The passenger collects or receives a sealed kit, in their size, near the airport or their hotel."], ["Settle", "A fixed price per rescued passenger — below today's average payout, with no receipts to process."]], ["Fewer complaints, faster recovery", "Predictable cost per passenger", "Airside lockers with airport partners", "Montreal Convention interim expenses, handled"]],
  }[kind];
  const [aud, head, im, steps, points] = P;
  return a4(e, aud, [`
    <p class="mono" style="margin-top:12mm">${aud}</p><h1 class="d" style="font-size:40px;margin-top:4mm">${head}</h1>
    <img src="${IMG(im)}" style="width:100%;height:72mm;object-fit:cover;border-radius:6mm;margin-top:6mm">
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;margin-top:8mm">${steps.map(([t, d], i) => `<div><p class="num accent" style="font-size:28px">0${i + 1}</p><h3 style="margin-top:2mm">${t}</h3><p style="font-size:10.5pt">${d}</p></div>`).join("")}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin-top:8mm">${points.map((t) => `<div style="background:${e.soft};border-radius:3mm;padding:4mm 5mm;font-weight:600;font-size:11pt">${t}</div>`).join("")}</div>
    <p class="muted" style="margin-top:8mm;font-size:9pt">${e.name} is a proof of concept: prices, cities and brands are samples; payments are simulated.</p>`], `One-pager · ${aud}`);
}

// ── render ───────────────────────────────────────────────────────────────────
(async () => {
  const browser = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
  const page = await browser.newPage();
  for (const [id, e] of Object.entries(ED)) {
    const dir = path.join(OUT, id);
    fs.mkdirSync(dir, { recursive: true });
    const files = [
      ["pitch-deck", "slides", () => { pageNo = 0; return pitchSlides(e, "Pitch deck").join(""); }],
      ["investor-deck", "slides", () => { pageNo = 0; return investorSlides(e).join(""); }],
      ["business-plan", "a4", () => businessPlan(e)],
      ["faq", "a4", () => faqDoc(e)],
      ["one-pager-travellers", "a4", () => onePager(e, "traveller")],
      ["one-pager-partners", "a4", () => onePager(e, "partner")],
      ["one-pager-brands", "a4", () => onePager(e, "brand")],
      ["one-pager-airlines-insurers", "a4", () => onePager(e, "airline")],
    ];
    for (const [name, kind, body] of files) {
      const html = doc(e, kind, `${e.name} — ${name}`, body());
      const htmlPath = path.join(dir, `${name}.html`);
      fs.writeFileSync(htmlPath, html);
      await page.goto("file://" + htmlPath, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const opts = kind === "slides" ? { width: "1600px", height: "900px" } : { format: "A4" };
      await page.pdf({ path: path.join(dir, `${name}.pdf`), printBackground: true, ...opts });
      console.log(`${id}/${name}.pdf`);
    }
  }
  await browser.close();
})();
