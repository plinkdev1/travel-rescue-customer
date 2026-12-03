// Renders the README banner for every repository in both editions.
//   node scripts/readmes/banner.cjs            (from travel-rescue-customer)
// Reads repos.cjs for the text, the website's public/img for photos, writes
// <repo>/docs/brand/readme-banner.jpg. Needs the sibling repos checked out next to this one.
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");
const { REPOS, ROOT, EDITIONS } = require("./repos.cjs");

const IMG = path.join(ROOT, "travel-rescue-website/public/img");
const url = (name) => "file://" + path.join(IMG, `${name}.webp`);

function mark(edition) {
  if (edition === "rebound") {
    return `<svg width="46" height="46" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#4F46E5"/><g fill="#fff"><circle cx="63.24" cy="39.71" r="12.94"/><circle cx="33.82" cy="35.29" r="5.88"/><circle cx="29.41" cy="48.82" r="7.06"/><circle cx="38.24" cy="60.59" r="5.88"/><circle cx="51.18" cy="65.88" r="5"/></g></svg>`;
  }
  const arc = (start, color) => {
    const r = 36, a0 = ((start + 8) * Math.PI) / 180, a1 = ((start + 82) * Math.PI) / 180;
    return `<path d="M ${50 + r * Math.cos(a0)} ${50 + r * Math.sin(a0)} A ${r} ${r} 0 0 1 ${50 + r * Math.cos(a1)} ${50 + r * Math.sin(a1)}" stroke="${color}" stroke-width="16" fill="none"/>`;
  };
  return `<svg width="46" height="46" viewBox="0 0 100 100">${arc(-90, "#FF5A1F")}${arc(0, "#141414")}${arc(90, "#FF5A1F")}${arc(180, "#141414")}</svg>`;
}

function html(repo) {
  const e = EDITIONS[repo.edition];
  const [a, b, c] = repo.images;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?${e.fonts}&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0}
  body{width:1280px;height:520px;background:${e.paper};font-family:${e.body};color:${e.ink};overflow:hidden}
  .wrap{position:relative;height:100%;display:grid;grid-template-columns:600px 1fr;gap:28px;padding:44px 48px}
  .brand{display:flex;align-items:center;gap:12px}
  .word{font-family:${e.display};font-weight:800;font-size:26px;letter-spacing:${e.wordSpacing};${e.wordStretch}${e.upper ? "text-transform:uppercase;" : ""}}
  .eyebrow{margin-top:44px;font-family:"JetBrains Mono",monospace;font-size:14px;letter-spacing:.16em;text-transform:uppercase;color:${e.muted}}
  h1{margin-top:12px;font-family:${e.display};font-weight:800;font-size:${e.upper ? (repo.title.length > 24 ? 40 : 46) : (repo.title.length > 26 ? 54 : 62)}px;line-height:.98;letter-spacing:-.02em;${e.wordStretch}${e.upper ? "text-transform:uppercase;" : ""}}
  .line{margin-top:18px;font-size:19px;line-height:1.45;color:${e.ink}cc;max-width:520px}
  .chips{margin-top:auto;display:flex;gap:8px;flex-wrap:wrap;max-width:560px}
  .left{display:flex;flex-direction:column;height:100%}
  .chip{border:1px solid ${e.ink}26;border-radius:999px;padding:7px 14px;font-size:14px;font-weight:600;background:#ffffff80}
  .chip.accent{background:${e.accent};color:#fff;border-color:${e.accent}}
  .photos{position:relative}
  .p{position:absolute;border-radius:26px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.14)}
  .p img{width:100%;height:100%;object-fit:cover;display:block}
  .p1{left:0;top:0;width:300px;height:432px}
  .p2{left:316px;top:0;width:256px;height:208px;background:${e.mist}}
  .p3{left:316px;top:224px;width:256px;height:208px}
  .p2 img{object-fit:${repo.cutout ? "contain" : "cover"};padding:${repo.cutout ? "14px" : "0"}}
  .badge{position:absolute;left:250px;top:330px;width:112px;height:112px;border-radius:50%;background:${e.paper};display:flex;align-items:center;justify-content:center}
  .badge span{width:64px;height:64px;border-radius:50%;background:${e.accent};color:#fff;display:flex;align-items:center;justify-content:center;font-family:${e.display};font-weight:800;font-size:15px;text-align:center;line-height:1}
</style></head><body><div class="wrap">
  <div class="left">
    <div class="brand">${mark(repo.edition)}<span class="word">${e.name}</span></div>
    <p class="eyebrow">${repo.eyebrow}</p>
    <h1>${repo.title}</h1>
    <p class="line">${repo.line}</p>
    <div class="chips">${repo.chips.map((t, i) => `<span class="chip${i === 0 ? " accent" : ""}">${t}</span>`).join("")}</div>
  </div>
  <div class="photos">
    <div class="p p1"><img src="${url(a)}"></div>
    <div class="p p2"><img src="${url(b)}"></div>
    <div class="p p3"><img src="${url(c)}"></div>
    <div class="badge"><span>POC</span></div>
  </div>
</div></body></html>`;
}

(async () => {
  const only = process.argv[2];
  const browser = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
  const page = await browser.newPage({ viewport: { width: 1280, height: 520 }, deviceScaleFactor: 2 });
  for (const repo of REPOS.filter((r) => !only || r.dir === only)) {
    const dir = path.join(ROOT, repo.dir, "docs/brand");
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, ".banner.html");
    fs.writeFileSync(tmp, html(repo));
    await page.goto("file://" + tmp, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(dir, "readme-banner.jpg"), type: "jpeg", quality: 86 });
    fs.unlinkSync(tmp);
    console.log("banner", repo.dir);
  }
  await browser.close();
})();
