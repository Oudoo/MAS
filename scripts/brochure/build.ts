/**
 * Builds the bilingual client brochure (A4 PDF) from the captured screenshots.
 *
 *   BROCHURE_BASE_URL=http://localhost:3200 npx tsx scripts/brochure/capture.ts
 *   npx tsx scripts/brochure/build.ts
 *
 * Output: docs/brochure/build/Sheko-Studio-Management-System.pdf (git-ignored).
 *
 * Private inputs are never committed. Put them in docs/brochure/private/
 * (git-ignored), or point BROCHURE_PRIVATE at another folder:
 *   - portfolio photos cover, look, closing and bride (.jpg or .png); missing
 *     photos are replaced by quiet placeholders so the layout still renders;
 *   - contact.json — {"name": "…", "phone": "+20 …"} for the last page;
 *     without it the contact band shows only the preparer.
 *
 * Type: Roboto for English and Cairo for Arabic; the "Sheko" wordmark keeps
 * the app's Instrument Serif italic. All fonts are embedded in the PDF.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = process.cwd();
const BUILD = path.join(ROOT, "docs/brochure/build");
const SHOTS = path.join(BUILD, "shots");
const SITE = path.join(BUILD, "site");
const PRIVATE = process.env.BROCHURE_PRIVATE ?? path.join(ROOT, "docs/brochure/private");
const PDF = path.join(BUILD, "Sheko-Studio-Management-System.pdf");
const PAGES = 10;

// ───────────── Images ─────────────

type Box = { x: number; y: number; w: number; h: number };
type Img = { src: string; aspect: number; points: Record<string, Box>; alt: string };

const anchors: Record<string, { width: number; height: number; points: Record<string, Box> }> = JSON.parse(
  readFileSync(path.join(SHOTS, "anchors.json"), "utf8"),
);

/** Optimises a screenshot for print (optionally cropped, in CSS pixels) and remaps its anchors. */
async function shot(name: string, alt: string, widthPx: number, crop?: { left: number; top: number; width: number; height: number }): Promise<Img> {
  const meta = anchors[name];
  if (!meta) throw new Error(`Missing screenshot "${name}". Run scripts/brochure/capture.ts first.`);
  const file = path.join(SHOTS, `${name}.png`);
  const { width: pxWidth = meta.width } = await sharp(file).metadata();
  const scale = pxWidth / meta.width;
  let image = sharp(file);
  let size = { width: meta.width, height: meta.height };
  let points = meta.points;
  if (crop) {
    image = image.extract({
      left: Math.round(crop.left * scale),
      top: Math.round(crop.top * scale),
      width: Math.round(crop.width * scale),
      height: Math.round(crop.height * scale),
    });
    points = Object.fromEntries(
      Object.entries(meta.points).map(([key, p]) => [
        key,
        {
          x: (((p.x / 100) * meta.width - crop.left) / crop.width) * 100,
          y: (((p.y / 100) * meta.height - crop.top) / crop.height) * 100,
          w: ((p.w / 100) * meta.width * 100) / crop.width,
          h: ((p.h / 100) * meta.height * 100) / crop.height,
        },
      ]),
    );
    size = { width: crop.width, height: crop.height };
  }
  const out = `img/${name}.jpg`;
  await image
    .resize({ width: Math.min(widthPx, Math.round(size.width * scale)) })
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toFile(path.join(SITE, out));
  return { src: out, aspect: size.width / size.height, points, alt };
}

/** Optimises a private portfolio photo, or returns null when it was not supplied. */
async function portfolio(name: string, widthPx: number): Promise<string | null> {
  const file = [".jpg", ".jpeg", ".png", ".webp"].map((ext) => path.join(PRIVATE, name + ext)).find((f) => existsSync(f));
  if (!file) {
    console.warn(`  · photo "${name}" not found in ${PRIVATE} — using a placeholder`);
    return null;
  }
  const out = `img/photo-${name}.jpg`;
  await sharp(file).rotate().resize({ width: widthPx, withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(SITE, out));
  return out;
}

/** Contact details for the last page, kept with the private inputs rather than in the repository. */
function contactDetails(): { name: string; phone: string } | null {
  const file = path.join(PRIVATE, "contact.json");
  if (!existsSync(file)) {
    console.warn(`  · no contact.json in ${PRIVATE} — the contact band shows only the preparer`);
    return null;
  }
  const data = JSON.parse(readFileSync(file, "utf8")) as { name?: unknown; phone?: unknown };
  if (typeof data.name !== "string" || typeof data.phone !== "string") throw new Error(`${file} needs "name" and "phone" strings.`);
  return { name: data.name, phone: data.phone };
}

// ───────────── Fonts ─────────────

/** Copies the Arabic and Latin subsets from @fontsource and returns their @font-face rules. */
function fontFaces(): string {
  const wanted: Array<[pkg: string, css: string, subsets: string[]]> = [
    ["roboto", "300.css", ["latin"]],
    ["roboto", "400.css", ["latin"]],
    ["roboto", "500.css", ["latin"]],
    ["cairo", "400.css", ["arabic", "latin"]],
    ["cairo", "600.css", ["arabic", "latin"]],
    ["cairo", "700.css", ["arabic", "latin"]],
    ["instrument-serif", "400-italic.css", ["latin"]],
  ];
  let css = "";
  for (const [pkg, file, subsets] of wanted) {
    const dir = path.join(ROOT, "node_modules/@fontsource", pkg);
    for (const block of readFileSync(path.join(dir, file), "utf8").match(/@font-face\s*{[^}]*}/g) ?? []) {
      const font = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block)?.[1];
      if (!font || !subsets.some((s) => new RegExp(`^${pkg}-${s}-\\d`).test(font))) continue;
      copyFileSync(path.join(dir, "files", font), path.join(SITE, "fonts", font));
      css += block.replace(/src:[^;]+;/, `src: url(fonts/${font}) format("woff2");`).replace(/font-display:[^;]+;/, "font-display: block;") + "\n";
    }
  }
  return css;
}

// ───────────── Building blocks ─────────────

const mm = (n: number) => `${Math.round(n * 100) / 100}mm`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const ICON = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.4 7.5 9.5 4.4-1.1 7.5-4.9 7.5-9.5V6L12 3Z"/><path d="m8.8 12.2 2.2 2.2 4.4-4.6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 4v4.5H8M12 7.5V12l3 2"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5c.6 3.9 2.2 5.6 6 6.3-3.8.7-5.4 2.4-6 6.2-.6-3.8-2.2-5.5-6-6.2 3.8-.7 5.4-2.4 6-6.3Z"/><path d="M18.5 16.5c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 7 7l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 3.5 5.5a2 2 0 0 1 2-2Z"/></svg>',
};

type Lang = "en" | "ar";
type Chip = { lang: Lang; theme: "day" | "night"; side?: "left" | "right" };
/** A numbered marker on a screenshot: at an anchor (optionally one of its corners or edges), or at x/y percent. */
type Pin = { n: number; at?: string; x?: number; y?: number; corner?: "c" | "tl" | "tr" | "bl" | "br" | "l" | "r" | "t" | "b"; dx?: number; dy?: number };

function chip(c?: Chip): string {
  if (!c) return "";
  const text = c.lang === "en" ? (c.theme === "day" ? "English · Day" : "English · Night") : c.theme === "day" ? "عربي · نهاري" : "عربي · ليلي";
  return `<span class="chip chip-${c.side ?? "right"}" lang="${c.lang}">${c.theme === "day" ? ICON.sun : ICON.moon}<span>${text}</span></span>`;
}

function pins(img: Img, list: Pin[] = []): string {
  return list
    .map((p) => {
      const b = p.at ? img.points[p.at] : { x: p.x ?? 50, y: p.y ?? 50, w: 0, h: 0 };
      if (!b) throw new Error(`No anchor "${p.at}" in ${img.src}`);
      const corner = p.corner ?? "c";
      const x = corner.includes("l") ? b.x - b.w / 2 : corner.includes("r") ? b.x + b.w / 2 : b.x;
      const y = corner.startsWith("t") ? b.y - b.h / 2 : corner.startsWith("b") ? b.y + b.h / 2 : b.y;
      return `<span class="pin" aria-hidden="true" style="left:calc(${x.toFixed(2)}% - 2.6mm + ${p.dx ?? 0}mm);top:calc(${y.toFixed(2)}% - 2.6mm + ${p.dy ?? 0}mm)">${p.n}</span>`;
    })
    .join("");
}

type Frame = { html: string; h: number };
type Place = { x: number; y: number; w: number; z?: number; pins?: Pin[]; chip?: Chip };

const BAR = 4.4;
const BEZEL = 1.5;

/** A desktop browser window. */
function win(img: Img, o: Place & { dark?: boolean }): Frame {
  const h = BAR + o.w / img.aspect;
  return {
    h,
    html: `<figure class="frame win${o.dark ? " dark" : ""}" style="left:${mm(o.x)};top:${mm(o.y)};width:${mm(o.w)};z-index:${o.z ?? 1}">
      <div class="bar"><i></i><i></i><i></i></div>
      <div class="screen" style="aspect-ratio:${img.aspect}"><div class="clip"><img src="${img.src}" alt="${esc(img.alt)}"></div>${pins(img, o.pins)}</div>
      ${chip(o.chip && { ...o.chip, side: "right" })}
    </figure>`,
  };
}

/** A phone. */
function phone(img: Img, o: Place): Frame {
  const h = (o.w - 2 * BEZEL) / img.aspect + 2 * BEZEL;
  return {
    h,
    html: `<figure class="frame phone" style="left:${mm(o.x)};top:${mm(o.y)};width:${mm(o.w)};z-index:${o.z ?? 2}">
      <div class="screen" style="aspect-ratio:${img.aspect}"><div class="clip"><img src="${img.src}" alt="${esc(img.alt)}"></div>${pins(img, o.pins)}</div>
      ${chip(o.chip)}
    </figure>`,
  };
}

/** A detail crop presented as a floating card. */
function card(img: Img, o: Place & { dark?: boolean }): Frame {
  const h = o.w / img.aspect;
  return {
    h,
    html: `<figure class="frame card${o.dark ? " dark" : ""}" style="left:${mm(o.x)};top:${mm(o.y)};width:${mm(o.w)};z-index:${o.z ?? 2}">
      <div class="screen" style="aspect-ratio:${img.aspect}"><div class="clip"><img src="${img.src}" alt="${esc(img.alt)}"></div>${pins(img, o.pins)}</div>
      ${chip(o.chip)}
    </figure>`,
  };
}

/** A portfolio photo with its caption. */
function photo(src: string | null, o: { x: number; y: number; w: number; h: number; pos?: string; cls?: string; caption?: boolean }): string {
  const inner = src
    ? `<img src="${src}" alt="" style="object-position:${o.pos ?? "50% 50%"}">`
    : `<div class="placeholder"><span class="wm">Sheko</span></div>`;
  return `<figure class="photo ${o.cls ?? ""}" style="left:${mm(o.x)};top:${mm(o.y)};width:${mm(o.w)};height:${mm(o.h)}">
    <div class="photo-clip">${inner}</div>
    ${o.caption === false ? "" : `<figcaption><span lang="en">From Sheko’s portfolio</span><span lang="ar">من أعمال شيكو</span></figcaption>`}
  </figure>`;
}

type Duo = { en: string; ar: string };

function intro(kicker: Duo, headline: Duo, lead: Duo, cls = ""): string {
  return `<header class="intro ${cls}">
    <div class="kickers"><h2 lang="en">${kicker.en}</h2><p lang="ar">${kicker.ar}</p></div>
    <div class="duo">
      <div lang="en"><p class="hl">${headline.en}</p><p class="lead">${lead.en}</p></div>
      <div lang="ar"><p class="hl">${headline.ar}</p><p class="lead">${lead.ar}</p></div>
    </div>
  </header>`;
}

function points(list: Duo[]): string {
  return `<ol class="points">${list
    .map(
      (p, i) =>
        `<li><span class="pin">${i + 1}</span><p lang="en">${p.en}</p><p lang="ar">${p.ar}</p><span class="pin">${i + 1}</span></li>`,
    )
    .join("")}</ol>`;
}

/** A short statement placed in a free area of the stage. */
function note(o: { x: number; y: number; w: number; icon: string; en: string; ar: string; small?: Duo }): string {
  return `<div class="note" style="left:${mm(o.x)};top:${mm(o.y)};width:${mm(o.w)}">
    <span class="note-icon">${o.icon}</span>
    <p lang="en">${o.en}</p>
    <p lang="ar">${o.ar}</p>
    ${o.small ? `<p class="note-small" lang="en">${o.small.en}</p><p class="note-small" lang="ar">${o.small.ar}</p>` : ""}
  </div>`;
}

function stage(height: number, items: string[]): string {
  return `<div class="stage" style="height:${mm(height)}">${items.join("")}</div>`;
}

function page(n: number, body: string, cls = ""): string {
  const foot =
    n === 1
      ? ""
      : `<footer class="foot"><span lang="en"><span class="wm">Sheko</span> · Studio management system</span><span class="num">${String(n).padStart(2, "0")}</span><span lang="ar">شيكو · نظام إدارة الاستوديو</span></footer>`;
  return `<section class="page ${cls}" id="p${n}">${body}${foot}</section>`;
}

// ───────────── Pages ─────────────

async function buildPages(): Promise<string> {
  // Screenshots (target widths in pixels, about 230–330 dpi at their printed size).
  const home = await shot("home-en-light-desktop", "Public home page with next openings, in English", 1600, { left: 120, top: 0, width: 1200, height: anchors["home-en-light-desktop"]!.height });
  const book = await shot("book-ar-light-phone", "Booking form on a phone, in Arabic, with the best-fit time starred", 760);
  const review = await shot("review-ar-light-card", "Booking review with the timing strip and estimate, in Arabic", 760);
  const calendar = await shot("calendar-en-dark-desktop", "Calendar day view in night mode, in English", 2000);
  const conflict = await shot("conflict-ar-light-detail", "Slot check explaining a clash, with alternatives, in Arabic", 1219);
  const bridal = await shot("bridal-en-light-desktop", "Bridal party checks and run-of-show timeline, in English", 1700);
  const bridalAr = await shot("bridal-ar-dark-phone", "Bridal party plan on a phone, in Arabic night mode", 700);
  const look = await shot("look-en-light-detail", "A client's saved look with products and shades, in English", 1100);
  const client = await shot("client-ar-dark-phone", "A client's look on a phone, in Arabic night mode", 700);
  const money = await shot("money-ar-light-detail", "Booking money summary, in Arabic", 973);
  const finances = await shot("finances-en-dark-desktop", "Finances overview in night mode, in English", 2000);
  const assistant = await shot("assistant-en-light-desktop", "Reply assistant with a drafted reply and its sources, in English", 1900, { left: 249, top: 0, width: 1191, height: 900 });
  const assistantAr = await shot("assistant-ar-dark-phone", "Reply assistant on a phone, in Arabic night mode", 700);
  const today = await shot("today-en-light-desktop", "Today dashboard, in English", 1900);
  const todayEn = await shot("today-en-light-phone", "Today on a phone, in English", 620);
  const todayAr = await shot("today-ar-dark-phone", "Today on a phone, in Arabic night mode", 620);
  const todayArDay = await shot("today-ar-light-phone", "Today on a phone, in Arabic", 620);
  const todayEnNight = await shot("today-en-dark-phone", "Today on a phone, in English night mode", 620);

  const cover = await portfolio("cover", 1300);
  const lookPhoto = await portfolio("look", 1100);
  const closing = await portfolio("closing", 1100);
  const bride = await portfolio("bride", 720);

  const who = contactDetails();
  const pages: string[] = [];

  // 1 — Cover
  pages.push(
    page(
      1,
      `<div class="cover-top"><span lang="en">Make-up artist · Maadi, Cairo</span><span lang="ar">ميك أب آرتست · المعادي، القاهرة</span></div>
      <div class="arch-wrap">${photo(cover, { x: 0, y: 0, w: 112, h: 150, pos: "46% 24%", cls: "arch", caption: false })}</div>
      <p class="arch-caption"><span lang="en">From Sheko’s portfolio</span><span class="sep">·</span><span lang="ar">من أعمال شيكو</span></p>
      <div class="cover-title"><h1 class="wm">Sheko</h1><p class="cover-sub"><span lang="en">Studio management system</span><span class="sep">·</span><span lang="ar">نظام إدارة الاستوديو</span></p></div>
      <div class="duo cover-duo">
        <p class="hl" lang="en">Your studio, run as beautifully as your work.</p>
        <p class="hl" lang="ar">استوديوك… بإدارة تليق بجمال فنّك.</p>
      </div>
      <div class="cover-foot"><span lang="en">Prepared by Oudo · PDX — November 2026</span><span lang="ar">إعداد <bdi dir="ltr">Oudo · PDX</bdi> — نوفمبر 2026</span></div>`,
      "cover",
    ),
  );

  // 2 — Welcome and contents
  const contents: Array<Duo & { page: number }> = [
    { page: 3, en: "Online booking, only when you’re free", ar: "حجز أونلاين… في مواعيدك المتاحة فقط" },
    { page: 4, en: "Never double-booked", ar: "لا تعارض في المواعيد أبداً" },
    { page: 5, en: "The wedding day, orchestrated", ar: "يوم الزفاف… منظّم بالدقيقة" },
    { page: 6, en: "Every look remembered", ar: "كل لوك محفوظ بتفاصيله" },
    { page: 7, en: "Money, crystal clear", ar: "حسابات واضحة تماماً" },
    { page: 8, en: "Replies in your voice", ar: "ردود بأسلوبك أنت" },
    { page: 9, en: "Any language, any hour, any screen", ar: "أي لغة، أي وقت، أي شاشة" },
    { page: 10, en: "Make it yours", ar: "اجعله نظامك" },
  ];
  const todayWin = win(today, { x: 21, y: 0, w: 138, chip: { lang: "en", theme: "day" } });
  pages.push(
    page(
      2,
      intro(
        { en: "Welcome", ar: "أهلاً بك" },
        { en: "Everything your studio runs on — in one calm place.", ar: "كل ما يحتاجه استوديوك… في مكان واحد هادئ." },
        {
          en: "Bookings, the calendar, bridal parties, client looks, payments and replies — connected, in Arabic and English, on your phone and your laptop, by day or by night.",
          ar: "الحجوزات والتقويم ومجموعات العرائس ولوكات العميلات والمدفوعات والردود — كلها مترابطة، بالعربية والإنجليزية، على الموبايل واللابتوب، نهاراً وليلاً.",
        },
      ) +
        stage(todayWin.h + 2, [todayWin.html]) +
        `<nav class="contents" aria-label="Contents">${contents
          .map(
            (c, i) =>
              `<a href="#p${c.page}"><span class="c-n">${String(i + 1).padStart(2, "0")}</span><span lang="en">${c.en}</span><span class="c-page">${c.page}</span><span lang="ar">${c.ar}</span><span class="c-n">${String(i + 1).padStart(2, "0")}</span></a>`,
          )
          .join("")}</nav>
        <div class="sample">
          <p lang="en"><b>A note on the data.</b> All names, bookings and prices shown are sample data. Every screenshot is taken from the working system.</p>
          <p lang="ar"><b>ملاحظة عن البيانات:</b> جميع الأسماء والحجوزات والأسعار المعروضة بيانات توضيحية، وكل لقطات الشاشة مأخوذة من النظام الفعلي أثناء التشغيل.</p>
        </div>`,
    ),
  );

  // 3 — Booking
  {
    const w = win(home, { x: 0, y: 0, w: 120, chip: { lang: "en", theme: "day", side: "left" }, pins: [{ n: 1, at: "openings", corner: "tl" }] });
    const p = phone(book, { x: 126, y: 6, w: 54, chip: { lang: "ar", theme: "day" }, pins: [{ n: 2, at: "best", corner: "tl" }] });
    const c = card(review, { x: 64, y: w.h + 7, w: 56, chip: { lang: "ar", theme: "day", side: "left" }, pins: [{ n: 3, at: "strip", corner: "tr", dx: -1, dy: 1 }] });
    const steps = `<div class="steps" style="left:0;top:${mm(w.h + 9)};width:58mm">
      <p class="steps-title"><span lang="en">Five steps</span><span lang="ar">خمس خطوات</span></p>
      <ol>${[
        ["Service", "الخدمة"],
        ["Place", "المكان"],
        ["Date &amp; time", "التاريخ والوقت"],
        ["Contact details", "بيانات التواصل"],
        ["Review &amp; send", "المراجعة والإرسال"],
      ]
        .map(([en, ar], i) => `<li><span class="s-n">${i + 1}</span><span lang="en">${en}</span><span lang="ar">${ar}</span></li>`)
        .join("")}</ol>
    </div>`;
    pages.push(
      page(
        3,
        intro(
          { en: "01 · Online booking", ar: "01 · الحجز أونلاين" },
          { en: "Clients book themselves —<br>only when you’re truly free.", ar: "العميلة تحجز بنفسها…<br>في مواعيدك المتاحة فعلاً." },
          {
            en: "Your booking page shows real openings, straight from your calendar. Clients choose the service, the place and the time they must be ready by; the system suggests the best start and shows the full timing and estimate before they send.",
            ar: "صفحة الحجز تعرض المواعيد المتاحة مباشرة من تقويمك. تختار العميلة الخدمة والمكان وميعاد جاهزيتها، فيقترح النظام أنسب وقت للبدء ويعرض التوقيت والتكلفة كاملة قبل إرسال الطلب.",
          },
        ) +
          stage(150, [w.html, p.html, c.html, steps]) +
          points([
            { en: "<b>Next openings</b> come live from your appointment book.", ar: "<b>أقرب المواعيد</b> تظهر مباشرة من دفتر مواعيدك." },
            { en: "<b>The best start</b> for her ready-by time is starred.", ar: "<b>أنسب ميعاد بدء</b> حسب ميعاد جاهزيتها عليه نجمة." },
            {
              en: "<b>Timing and estimate</b>, with the 25% deposit, before she sends. Nothing is booked until you confirm.",
              ar: "<b>التوقيت والتكلفة</b> مع عربون 25% قبل الإرسال، ولا يُثبَّت أي حجز قبل تأكيدك.",
            },
          ]),
      ),
    );
  }

  // 4 — Calendar
  {
    const w = win(calendar, {
      x: 0,
      y: 0,
      w: 180,
      dark: true,
      chip: { lang: "en", theme: "night", side: "left" },
      pins: [
        { n: 1, at: "travel", corner: "tr", dx: -1, dy: 1 },
        { n: 2, at: "pending", corner: "tr", dx: -1, dy: 1 },
      ],
    });
    const c = card(conflict, { x: 76, y: w.h - 14, w: 104, chip: { lang: "ar", theme: "day" }, pins: [{ n: 3, at: "conflict", corner: "r", dx: 3.2 }] });
    pages.push(
      page(
        4,
        intro(
          { en: "02 · Calendar", ar: "02 · التقويم" },
          { en: "Never double-booked —<br>travel and setup included.", ar: "لا تعارض في المواعيد أبداً…<br>والمشوار والتجهيز محسوبان." },
          {
            en: "Every appointment holds its true time: the drive there, setup, the makeup, pack-down and the drive back. When a request clashes, you see exactly why — with the nearest free alternatives, ready to confirm.",
            ar: "كل ميعاد يأخذ وقته الحقيقي: المشوار، والتجهيز، والمكياج، وتجميع الأدوات، والعودة. وإذا تعارض طلب مع ميعاد آخر ترى السبب بالضبط، مع أقرب البدائل المتاحة جاهزة للتأكيد.",
          },
        ) +
          stage(w.h + c.h - 14, [
            w.html,
            c.html,
            note({
              x: 0,
              y: w.h + 6,
              w: 68,
              icon: ICON.shield,
              en: "Overlaps are refused by the database itself — not just hidden on screen.",
              ar: "قاعدة البيانات نفسها ترفض أي تداخل، ولا تكتفي بإخفائه من الشاشة.",
            }),
          ]) +
          points([
            { en: "<b>Travel and setup</b> are reserved on the calendar, never forgotten.", ar: "<b>المشوار والتجهيز</b> محجوزان على التقويم، ولا يُنسيان." },
            { en: "<b>Pending requests</b> are visible but never hold your time.", ar: "<b>الطلبات المعلّقة</b> ظاهرة، لكنها لا تحجز وقتك." },
            {
              en: "<b>Clashes are explained</b> in Arabic or English, with alternatives to choose from.",
              ar: "<b>التعارض يُشرح</b> بالعربية أو الإنجليزية، مع بدائل للاختيار منها.",
            },
          ]),
      ),
    );
  }

  // 5 — Bridal parties
  {
    const c = card(bridal, {
      x: 0,
      y: 0,
      w: 172,
      chip: { lang: "en", theme: "day", side: "left" },
      pins: [
        { n: 1, at: "issue", corner: "l", dx: -1 },
        { n: 2, at: "fix", corner: "r", dx: 3.4 },
        { n: 3, at: "deadline", corner: "t", dy: -3.4 },
      ],
    });
    const p = phone(bridalAr, { x: 136, y: 160 - ((42 - 2 * BEZEL) / bridalAr.aspect + 2 * BEZEL), w: 42, z: 3, chip: { lang: "ar", theme: "night", side: "left" } });
    const stats = `<div class="stats" style="left:58mm;top:${mm(c.h + 8)};width:72mm">
      ${[
        ["4", "people in the bridal party", "أشخاص في مجموعة العروس"],
        ["2", "artists working in parallel", "خبيرا مكياج بالتوازي"],
        ["30", "minutes of overlap, caught early", "دقيقة تداخل اكتُشفت مبكراً"],
      ]
        .map(([big, en, ar]) => `<div class="stat"><span class="big">${big}</span><span lang="en">${en}</span><span lang="ar">${ar}</span></div>`)
        .join("")}
    </div>`;
    pages.push(
      page(
        5,
        intro(
          { en: "03 · Bridal parties", ar: "03 · مجموعات العرائس" },
          { en: "The wedding day,<br>orchestrated to the minute.", ar: "يوم الزفاف…<br>منظّم بالدقيقة." },
          {
            en: "Plan the bride and her party across you and your assistant. The system checks every overlap, the touch-up buffer and the photographer’s ready-by time — and suggests the fix in one tap.",
            ar: "نظّم العروس ومجموعتها بينك وبين مساعدتك. يراجع النظام كل تداخل، ووقت اللمسات الأخيرة، وميعاد جاهزية التصوير — ويقترح الحل بضغطة واحدة.",
          },
        ) +
          stage(160, [c.html, photo(bride, { x: 0, y: c.h + 6, w: 52, h: 160 - c.h - 6, pos: "50% 24%" }), stats, p.html]) +
          points([
            { en: "<b>Clashes are caught</b> before the day, to the exact minute.", ar: "<b>التعارض يظهر</b> قبل اليوم، بالدقيقة." },
            { en: "<b>One tap</b> applies the suggested fix.", ar: "<b>ضغطة واحدة</b> تطبّق الحل المقترح." },
            { en: "<b>The ready-by line</b> keeps everyone on time for the photographer.", ar: "<b>خط الجاهزية</b> يضمن أن الجميع جاهز في ميعاد التصوير." },
          ]),
      ),
    );
  }

  // 6 — Client looks
  {
    const c = card(look, {
      x: 58,
      y: 0,
      w: 84,
      chip: { lang: "en", theme: "day", side: "left" },
      pins: [
        { n: 1, at: "lip", corner: "r", dx: 3.5, dy: 0 },
        { n: 2, at: "products", corner: "l", dx: -2.6 },
        { n: 3, at: "adjust", corner: "r", dx: 4, dy: 0 },
      ],
    });
    const p = phone(client, { x: 130, y: 36, w: 50, chip: { lang: "ar", theme: "night" } });
    pages.push(
      page(
        6,
        intro(
          { en: "04 · Client looks", ar: "04 · لوكات العميلات" },
          { en: "Every look remembered —<br>down to the lip liner.", ar: "كل لوك محفوظ…<br>حتى قلم الشفاه." },
          {
            en: "Each client’s looks are saved with the base shade, products by area, lip colour and what she asked to change last time. Trials keep their versions, and private notes stay yours alone.",
            ar: "تُحفظ لوكات كل عميلة بدرجة الأساس، والمنتجات لكل منطقة، ولون الشفاه، والتعديلات التي طلبتها في المرة السابقة. البروفات محفوظة بنسخها، والملاحظات الخاصة لك وحدك.",
          },
        ) +
          stage(152, [
            photo(lookPhoto, { x: 0, y: 0, w: 52, h: 152, pos: "40% 18%" }),
            c.html,
            p.html,
            note({
              x: 58,
              y: c.h + 10,
              w: 66,
              icon: ICON.lock,
              en: "Private notes are seen by you alone — never by clients.",
              ar: "الملاحظات الخاصة تراها أنت وحدك، ولا تظهر للعميلات أبداً.",
            }),
          ]) +
          points([
            { en: "<b>Lip shade</b> at a glance.", ar: "<b>لون الشفاه</b> أمامك مباشرة." },
            { en: "<b>Products and shades</b>, area by area.", ar: "<b>المنتجات والدرجات</b>، منطقة بمنطقة." },
            { en: "<b>Her requested adjustments</b> — before she sits in your chair.", ar: "<b>التعديلات التي طلبتها</b> — قبل أن تجلس على كرسيك." },
          ]),
      ),
    );
  }

  // 7 — Finances
  {
    const w = win(finances, {
      x: 0,
      y: 0,
      w: 150,
      dark: true,
      chip: { lang: "en", theme: "night", side: "left" },
      pins: [{ n: 3, at: "outstanding", corner: "tl" }],
    });
    const c = card(money, {
      x: 98,
      y: 62,
      w: 82,
      chip: { lang: "ar", theme: "day" },
      pins: [
        { n: 1, at: "collected", corner: "tl", dx: 1.5, dy: 1.5 },
        { n: 2, at: "contribution", corner: "l", dx: 3 },
      ],
    });
    pages.push(
      page(
        7,
        intro(
          { en: "05 · Finances", ar: "05 · الحسابات" },
          { en: "Every pound,<br>accounted for.", ar: "كل جنيه…<br>محسوب بدقة." },
          {
            en: "Every figure comes from the payment ledger: deposits, payments, refunds and expenses, by method. Each booking shows its balance, and a payment larger than what’s due is refused automatically.",
            ar: "كل رقم محسوب من سجل المدفوعات: العربون والدفعات والمرتجعات والمصروفات، حسب طريقة الدفع. كل حجز يوضّح المتبقي عليه، وأي دفعة أكبر من المستحق تُرفض تلقائياً.",
          },
        ) +
          stage(150, [
            w.html,
            c.html,
            note({
              x: 0,
              y: w.h + 8,
              w: 88,
              icon: ICON.history,
              en: "Every payment, refund and expense is recorded with its method and date.",
              ar: "كل دفعة ومرتجع ومصروف مسجّل بطريقته وتاريخه.",
            }),
          ]) +
          points([
            { en: "<b>Cash collected and outstanding</b> — never confused.", ar: "<b>المحصّل فعلاً والمتبقي</b> — دون أي خلط." },
            { en: "<b>Estimated contribution</b> after the booking’s expenses.", ar: "<b>صافي المساهمة</b> بعد مصروفات الحجز." },
            { en: "<b>Every outstanding balance</b>, by booking and date.", ar: "<b>كل المبالغ المستحقة</b>، لكل حجز وتاريخ." },
          ]),
      ),
    );
  }

  // 8 — Reply assistant
  {
    const w = win(assistant, {
      x: 0,
      y: 0,
      w: 134,
      chip: { lang: "en", theme: "day", side: "left" },
      pins: [
        { n: 1, at: "draft", corner: "tr" },
        { n: 2, at: "sources", corner: "tr", dx: -3, dy: -2.4 },
        { n: 3, at: "simulated", corner: "l", dx: -3.4 },
      ],
    });
    const p = phone(assistantAr, { x: 130, y: 22, w: 50, chip: { lang: "ar", theme: "night" } });
    pages.push(
      page(
        8,
        intro(
          { en: "06 · Reply assistant", ar: "06 · مساعد الردود" },
          { en: "Replies in your voice —<br>in seconds.", ar: "ردود بأسلوبك…<br>في ثوانٍ." },
          {
            en: "Paste a client’s WhatsApp message. The assistant drafts a reply from your real prices, policies and open times, and shows exactly what it used. You review, edit and copy — nothing is ever sent on its own.",
            ar: "الصق رسالة العميلة من واتساب، فيكتب المساعد رداً من أسعارك وسياساتك ومواعيدك الحقيقية، ويوضّح بالضبط ما استخدمه. أنت تراجع وتعدّل وتنسخ — ولا يُرسَل شيء من تلقاء نفسه.",
          },
        ) +
          stage(150, [
            w.html,
            p.html,
            note({
              x: 0,
              y: w.h + 8,
              w: 118,
              icon: ICON.spark,
              en: "Today the assistant runs on built-in rules inside the system — no message leaves it.",
              ar: "يعمل المساعد حالياً بقواعد مدمجة داخل النظام، ولا تخرج أي رسالة منه.",
              small: {
                en: "A production AI model can be connected later, with your approval.",
                ar: "ويمكن ربطه لاحقاً بنموذج ذكاء اصطناعي فعلي بموافقتك.",
              },
            }),
          ]) +
          points([
            { en: "<b>Drafts in Arabic or English</b>, matching the client’s message.", ar: "<b>يكتب بالعربية أو الإنجليزية</b> حسب رسالة العميلة." },
            { en: "<b>Every fact is grounded</b>: prices, policies and live availability.", ar: "<b>كل معلومة لها مصدر</b>: الأسعار والسياسات والمواعيد الفعلية." },
            { en: "<b>Clearly labelled</b>, and always under your control.", ar: "<b>معلَن بوضوح</b>، والقرار دائماً بيدك." },
          ]),
      ),
    );
  }

  // 9 — Any language, any hour, any screen: the same Today screen four ways
  {
    const four: Array<{ img: Img; chip: Chip }> = [
      { img: todayEn, chip: { lang: "en", theme: "day" } },
      { img: todayArDay, chip: { lang: "ar", theme: "day" } },
      { img: todayEnNight, chip: { lang: "en", theme: "night" } },
      { img: todayAr, chip: { lang: "ar", theme: "night" } },
    ];
    const pw = 41.5;
    const inner = 3;
    const pairGap = 180 - 4 * pw - 2 * inner;
    const xs = [0, pw + inner, 2 * pw + inner + pairGap, 3 * pw + 2 * inner + pairGap];
    const frames = four.map((f, i) => phone(f.img, { x: xs[i]!, y: 13, w: pw, chip: { ...f.chip, side: "left" } }));
    const pairs = [
      { x: 0, en: "Day", ar: "نهاري", icon: ICON.sun },
      { x: xs[2]!, en: "Night", ar: "ليلي", icon: ICON.moon },
    ]
      .map(
        (g) =>
          `<p class="pair" style="left:${mm(g.x)};width:${mm(2 * pw + inner)}"><span class="pair-icon">${g.icon}</span><span lang="en">${g.en}</span><span lang="ar">${g.ar}</span></p>`,
      )
      .join("");
    const trust = `<div class="trust">
      <p class="trust-title"><span lang="en">Private by design</span><span lang="ar">الخصوصية أساس التصميم</span></p>
      <div class="trust-row">${[
        [ICON.key, "Private sign-in", "Your workspace opens with your passcode only; clients never see it.", "دخول خاص", "مساحة عملك لا تُفتح إلا برمز الدخول الخاص بك، ولا تراها العميلات."],
        [ICON.lock, "Private notes", "What you note about a client stays inside your workspace.", "ملاحظات خاصة", "ما تكتبه عن العميلة يبقى داخل مساحة عملك."],
        [ICON.history, "Every change recorded", "Each booking keeps a history of what changed, by whom and when.", "كل تعديل مسجّل", "كل حجز يحتفظ بسجل لما تغيّر ومن غيّره ومتى."],
      ]
        .map(
          ([icon, enT, en, arT, ar]) =>
            `<div class="t-item"><span class="t-icon">${icon}</span><p lang="en"><b>${enT}</b> ${en}</p><p lang="ar"><b>${arT}</b> ${ar}</p></div>`,
        )
        .join("")}</div>
    </div>`;
    pages.push(
      page(
        9,
        intro(
          { en: "07 · Any language, any hour, any screen", ar: "07 · أي لغة، أي وقت، أي شاشة" },
          { en: "Arabic or English.<br>Day or night.<br>Phone or laptop.", ar: "عربي أو إنجليزي.<br>نهار أو ليل.<br>موبايل أو لابتوب." },
          {
            en: "Here is the same Today screen four ways. Switch language in one tap and the whole layout mirrors properly; night mode is easy on the eyes after a late wedding.",
            ar: "هذه شاشة «اليوم» نفسها بأربعة أشكال. بدّل اللغة بضغطة واحدة فينعكس التصميم كله بشكل صحيح، والوضع الليلي مريح للعين بعد زفاف متأخر.",
          },
          "statement",
        ) +
          stage(frames[0]!.h + 16, [pairs, ...frames.map((f) => f.html)]) +
          trust,
      ),
    );
  }

  // 10 — Next steps and contact
  pages.push(
    page(
      10,
      intro(
        { en: "Next steps", ar: "الخطوات القادمة" },
        { en: "Make it yours.", ar: "اجعله نظامك." },
        {
          en: "This working demo is ready to become your studio’s everyday system. Together we’ll set it up around the way you work.",
          ar: "هذا النموذج التشغيلي جاهز ليصبح نظام استوديوك اليومي، وسنضبطه معاً على طريقة عملك.",
        },
      ) +
        stage(172, [
          `<div class="setup" style="left:0;top:0;width:106mm">
            <p class="setup-title"><span lang="en">How we start</span><span lang="ar">كيف نبدأ</span></p>
            <ol class="start">${[
              ["We walk through this demo together, on your phone and your laptop.", "نستعرض هذا النموذج معاً، على الموبايل واللابتوب."],
              ["We set your services, prices, policies, working hours, travel areas, team and branding.", "نضبط خدماتك وأسعارك وسياساتك وساعات العمل ومناطق الانتقال وفريقك وهويتك."],
              ["You try it with your own details, then go live when you’re ready.", "تجرّبه ببياناتك الحقيقية، ثم تبدأ التشغيل الفعلي حين تكون جاهزاً."],
            ]
              .map(([en, ar], i) => `<li><span class="s-n">${i + 1}</span><p lang="en">${en}</p><p lang="ar">${ar}</p></li>`)
              .join("")}</ol>
            <p class="setup-title later"><span lang="en">Ready to add when you are</span><span lang="ar">إضافات جاهزة متى أردت</span></p>
            <ul class="later">${[
              ["WhatsApp Business messages", "رسائل واتساب بيزنس"],
              ["Online payments", "الدفع أونلاين"],
              ["Team accounts", "حسابات للفريق"],
              ["Receipts for clients", "إيصالات للعميلات"],
            ]
              .map(([en, ar]) => `<li><p lang="en">${en}</p><p lang="ar">${ar}</p></li>`)
              .join("")}</ul>
          </div>`,
          photo(closing, { x: 112, y: 0, w: 68, h: 172, pos: "24% 36%" }),
          `<div class="signoff" style="left:0;top:142mm;width:106mm">
            <p lang="en">Built around the way you work — and ready to grow with your studio.</p>
            <p lang="ar">مصمَّم حول طريقة عملك… وجاهز ليكبر مع استوديوك.</p>
          </div>`,
        ]) +
        `<div class="contact">
          <p class="contact-k"><span lang="en">Contact</span><span lang="ar">للتواصل</span></p>
          <p class="contact-main">${
            who
              ? `<span class="who">${esc(who.name)}</span><a href="tel:${who.phone.replace(/[^+\d]/g, "")}"><bdi dir="ltr">${esc(who.phone)}</bdi></a>`
              : `<span class="who">Oudo · PDX</span>`
          }</p>
          <p class="contact-by"><span lang="en">Prepared by Oudo · PDX</span><span lang="ar">إعداد <bdi dir="ltr">Oudo · PDX</bdi></span></p>
        </div>`,
      "last",
    ),
  );

  if (pages.length !== PAGES) throw new Error(`Expected ${PAGES} pages, built ${pages.length}.`);
  return pages.join("\n");
}

// ───────────── Styles ─────────────

const CSS = `
@page { size: 210mm 297mm; margin: 0; }
:root {
  --paper: #faf7f2; --paper-2: #f3eee6; --card: #fffdfa;
  --ink: #241e20; --ink-2: #4a4044; --muted: #6c6064;
  --line: #e6ddd2; --line-strong: #cdbfb0;
  --plum: #69384a; --plum-ink: #4f2737; --plum-soft: #f2e7eb;
  --brass: #af845e; --brass-ink: #7a5735; --brass-soft: #f6eee5;
  --shadow: 0 .3mm .8mm rgb(36 30 32 / .10), 0 3.2mm 9mm rgb(36 30 32 / .14);
}
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { background: var(--paper); color: var(--ink); font: 400 9.3pt/1.5 Roboto, sans-serif; font-kerning: normal; }
p, h1, h2, h3, ol, ul, figure { margin: 0; padding: 0; }
ol, ul { list-style: none; }
a { color: inherit; text-decoration: none; }
b { font-weight: 500; color: var(--ink); }
[lang="ar"] { font-family: Cairo, sans-serif; direction: rtl; text-align: right; }
[lang="ar"] b { font-weight: 700; }
.wm { font-family: "Instrument Serif", serif; font-style: italic; font-weight: 400; letter-spacing: 0; }

.page { position: relative; width: 210mm; height: 297mm; overflow: hidden; padding: 15mm 15mm 0; break-after: page; display: flex; flex-direction: column; }
.page:last-of-type { break-after: auto; }

.foot { position: absolute; left: 15mm; right: 15mm; bottom: 9mm; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; border-top: .2mm solid var(--line-strong); padding-top: 2.4mm; font-size: 7pt; color: var(--muted); }
.foot [lang="en"] { letter-spacing: .04em; }
.foot .wm { font-size: 9.5pt; color: var(--plum-ink); }
.foot [lang="ar"] { font-size: 7.6pt; }
.foot .num { font-weight: 500; color: var(--brass-ink); letter-spacing: .12em; padding: 0 5mm; }

/* Section intro: kickers across, then English | Arabic */
.kickers { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 3.6mm; padding-bottom: 2.4mm; border-bottom: .2mm solid var(--line-strong); }
/* Small caps rather than text-transform, so PDF bookmarks keep normal case. */
.kickers [lang="en"] { font: 500 9.4pt/1.2 Roboto, sans-serif; font-variant-caps: all-small-caps; letter-spacing: .16em; color: var(--brass-ink); }
.kickers [lang="ar"] { font: 600 8.8pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.duo { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14mm; position: relative; }
.duo::before { content: ""; position: absolute; top: .5mm; bottom: .5mm; left: 50%; border-left: .2mm solid var(--line-strong); }
.hl { color: var(--ink); text-wrap: balance; }
[lang="en"] > .hl, .hl[lang="en"] { font: 300 19pt/1.16 Roboto, sans-serif; letter-spacing: -.012em; }
[lang="ar"] > .hl, .hl[lang="ar"] { font: 600 15.5pt/1.55 Cairo, sans-serif; }
.lead { margin-top: 2.8mm; color: var(--ink-2); text-wrap: pretty; }
[lang="en"] > .lead { font-size: 9.2pt; line-height: 1.55; }
[lang="ar"] > .lead { font-size: 9.3pt; line-height: 1.85; }

.statement [lang="en"] > .hl { font-size: 23pt; line-height: 1.12; }
.statement [lang="ar"] > .hl { font-size: 18.5pt; line-height: 1.5; }

/* Stage with frames */
.stage { position: relative; margin-top: 8mm; margin-bottom: 7mm; flex: none; }
.frame { position: absolute; margin: 0; }
.screen { position: relative; width: 100%; }
.clip { position: absolute; inset: 0; overflow: hidden; }
.clip img { display: block; width: 100%; height: 100%; }
.win { background: var(--card); border: .2mm solid var(--line-strong); border-radius: 2.4mm; box-shadow: var(--shadow); }
.win .bar { height: ${BAR}mm; display: flex; gap: 1.2mm; align-items: center; padding: 0 2.6mm; background: var(--paper-2); border-bottom: .2mm solid var(--line); border-radius: 2.3mm 2.3mm 0 0; }
.win .bar i { width: 1.5mm; height: 1.5mm; border-radius: 50%; background: var(--line-strong); }
.win .clip { border-radius: 0 0 2.2mm 2.2mm; }
.win.dark { background: #1b1619; border-color: #3a3135; }
.win.dark .bar { background: #241e21; border-bottom-color: #2f282b; }
.win.dark .bar i { background: #4c4246; }
.phone { padding: ${BEZEL}mm; background: #1c1719; border-radius: 6.6mm; box-shadow: 0 .4mm 1mm rgb(36 30 32 / .2), 0 4mm 10mm rgb(36 30 32 / .2); }
.phone .clip { border-radius: 5.2mm; }
.card { border-radius: 2.6mm; box-shadow: var(--shadow); background: var(--card); }
.card .clip { border-radius: 2.6mm; border: .2mm solid var(--line-strong); }

.pin { position: absolute; z-index: 5; width: 5.2mm; height: 5.2mm; border-radius: 50%; background: var(--plum); color: #fff8f2; font: 500 7.4pt/5.2mm Roboto, sans-serif; text-align: center; box-shadow: 0 0 0 .7mm rgb(255 253 250 / .95), 0 .8mm 2.4mm rgb(36 30 32 / .35); }

.chip { position: absolute; z-index: 6; top: -2.9mm; display: inline-flex; align-items: center; gap: 1.1mm; padding: .55mm 2.2mm .55mm 1.8mm; border-radius: 99px; background: var(--card); border: .2mm solid var(--line-strong); color: var(--ink-2); font: 500 6.3pt/1.35 Roboto, sans-serif; letter-spacing: .03em; white-space: nowrap; box-shadow: 0 .4mm 1.2mm rgb(36 30 32 / .12); }
.chip[lang="ar"] { font: 600 6.8pt/1.35 Cairo, sans-serif; letter-spacing: 0; padding: .45mm 1.8mm .45mm 2.2mm; }
.chip svg { width: 2.6mm; height: 2.6mm; color: var(--brass); flex: none; }
.chip-right { right: 3mm; }
.chip-left { left: 3mm; }

/* Portfolio photos */
.photo { position: absolute; margin: 0; }
.photo-clip { position: absolute; inset: 0 0 6mm 0; overflow: hidden; border-radius: 2.4mm; background: var(--paper-2); }
.photo-clip img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo figcaption { position: absolute; left: 0; right: 0; bottom: 0; height: 4.4mm; display: flex; justify-content: space-between; align-items: center; font-size: 6.6pt; color: var(--muted); letter-spacing: .03em; }
.photo figcaption [lang="ar"] { font-size: 7pt; }
.placeholder { width: 100%; height: 100%; display: grid; place-items: center; background: linear-gradient(160deg, var(--paper-2), var(--brass-soft)); }
.placeholder .wm { font-size: 34pt; color: rgb(105 56 74 / .25); }

/* Points under the stage */
.points { margin-top: auto; margin-bottom: 21mm; border-top: .2mm solid var(--line-strong); }
.points li { position: relative; display: grid; grid-template-columns: 5.2mm 1fr 1fr 5.2mm; column-gap: 4mm; align-items: start; padding: 2.3mm 0; border-bottom: .2mm solid var(--line); }
.points li::before { content: ""; position: absolute; left: 50%; top: 2mm; bottom: 2mm; border-left: .2mm solid var(--line); }
.points .pin { position: relative; box-shadow: none; }
.points p { color: var(--ink-2); }
.points p[lang="en"] { font-size: 8.8pt; line-height: 1.45; padding-right: 3mm; padding-top: .5mm; }
.points p[lang="ar"] { font-size: 8.9pt; line-height: 1.65; padding-left: 3mm; }

/* Notes and small editorial blocks inside a stage */
.note { position: absolute; border-top: .3mm solid var(--brass); padding-top: 3mm; }
.note-icon { display: block; width: 6.5mm; height: 6.5mm; color: var(--plum); margin-bottom: 2mm; }
.note-icon svg { width: 100%; height: 100%; }
.note p[lang="en"] { font: 300 11pt/1.35 Roboto, sans-serif; color: var(--ink); }
.note p[lang="ar"] { font: 600 9.8pt/1.65 Cairo, sans-serif; color: var(--ink); margin-top: 2mm; }
.note .note-small { font-size: 8pt !important; font-weight: 400 !important; color: var(--ink-2) !important; margin-top: 2mm; }
.note .note-small[lang="ar"] { margin-top: .6mm; }

.steps { position: absolute; border-top: .3mm solid var(--brass); padding-top: 2.6mm; }
.steps-title { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 1.8mm; white-space: nowrap; }
.steps-title [lang="en"] { font: 500 6.6pt/1.4 Roboto, sans-serif; letter-spacing: .14em; text-transform: uppercase; color: var(--brass-ink); }
.steps-title [lang="ar"] { font: 600 8pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.steps li { display: grid; grid-template-columns: 5mm 1fr auto; align-items: center; column-gap: 2mm; padding: 1.55mm 0; border-bottom: .2mm solid var(--line); }
.steps .s-n { width: 4.4mm; height: 4.4mm; border-radius: 50%; border: .25mm solid var(--plum); color: var(--plum); font: 500 6.6pt/4mm Roboto, sans-serif; text-align: center; }
.steps [lang="en"] { font-size: 8.6pt; color: var(--ink); }
.steps [lang="ar"] { font-size: 8.8pt; color: var(--ink-2); }

.stats { position: absolute; border-top: .3mm solid var(--brass); }
.stat { display: grid; grid-template-columns: 12mm 1fr 1fr; column-gap: 3mm; align-items: center; padding: 2.6mm 0; border-bottom: .2mm solid var(--line); }
.stat .big { font: 300 19pt/1 Roboto, sans-serif; color: var(--plum); }
.stat [lang="en"] { font-size: 8.3pt; color: var(--ink); line-height: 1.3; }
.stat [lang="ar"] { font-size: 8.5pt; color: var(--ink-2); line-height: 1.5; }

/* Page 2 */
.contents { margin-top: 7mm; border-top: .2mm solid var(--line-strong); }
.contents a { display: grid; grid-template-columns: 7mm 1fr 9mm 1fr 7mm; align-items: center; padding: 1.75mm 0; border-bottom: .2mm solid var(--line); }
.contents .c-n { font: 500 7pt/1 Roboto, sans-serif; color: var(--brass-ink); letter-spacing: .1em; }
.contents .c-n:last-child { text-align: right; }
.contents [lang="en"] { font: 300 11pt/1.3 Roboto, sans-serif; color: var(--ink); }
.contents [lang="ar"] { font: 600 9.6pt/1.6 Cairo, sans-serif; color: var(--ink); }
.contents .c-page { justify-self: center; width: 5.4mm; height: 5.4mm; border-radius: 50%; background: var(--plum-soft); color: var(--plum-ink); font: 500 7pt/5.4mm Roboto, sans-serif; text-align: center; }
.sample { margin-top: 6mm; display: grid; grid-template-columns: 1fr 1fr; column-gap: 14mm; padding: 3mm 4mm; background: var(--brass-soft); border-radius: 2.4mm; }
.sample p { font-size: 8pt; line-height: 1.5; color: var(--ink-2); }
.sample p[lang="ar"] { font-size: 8.3pt; line-height: 1.7; }

/* Page 9 */
.pair { position: absolute; top: 0; display: flex; align-items: center; gap: 2mm; padding-bottom: 1.6mm; border-bottom: .3mm solid var(--brass); }
.pair-icon { width: 3.4mm; height: 3.4mm; color: var(--brass); }
.pair-icon svg { width: 100%; height: 100%; display: block; }
.pair [lang="en"] { font: 500 7pt/1.4 Roboto, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: var(--brass-ink); }
.pair [lang="ar"] { margin-left: auto; font: 600 8.6pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.trust { margin-top: auto; margin-bottom: 21mm; }
.trust-title { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 2.2mm; border-bottom: .3mm solid var(--brass); }
.trust-title [lang="en"] { font: 500 7pt/1.4 Roboto, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: var(--brass-ink); }
.trust-title [lang="ar"] { font: 600 8.6pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.trust-row { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 7mm; padding-top: 3.6mm; }
.t-icon { display: block; width: 6.5mm; height: 6.5mm; color: var(--plum); margin-bottom: 2mm; }
.t-icon svg { width: 100%; height: 100%; }
.t-item p { color: var(--ink-2); }
.t-item p[lang="en"] { font-size: 8.4pt; line-height: 1.45; }
.t-item p[lang="ar"] { font-size: 8.6pt; line-height: 1.65; margin-top: 1.6mm; }

/* Page 10 */
.setup { position: absolute; }
.setup-title { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 2mm; border-bottom: .3mm solid var(--brass); }
.setup-title [lang="en"] { font: 500 7pt/1.4 Roboto, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: var(--brass-ink); }
.setup-title [lang="ar"] { font: 600 8.6pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.setup-title.later { margin-top: 8mm; }
.setup li { display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; padding: 2.4mm 0; border-bottom: .2mm solid var(--line); }
.setup ol.start li { grid-template-columns: 6mm 1fr 1fr; column-gap: 4mm; padding: 3.4mm 0; align-items: start; }
.setup ol.start .s-n { width: 5mm; height: 5mm; border-radius: 50%; background: var(--plum); color: #fff8f2; font: 500 7.2pt/5mm Roboto, sans-serif; text-align: center; margin-top: .4mm; }
.setup ol.start li p[lang="en"] { font-size: 10pt; line-height: 1.4; }
.setup ol.start li p[lang="ar"] { font-size: 9pt; line-height: 1.7; }
.setup li p[lang="en"] { font: 300 10.5pt/1.35 Roboto, sans-serif; color: var(--ink); }
.setup li p[lang="ar"] { font: 600 9.4pt/1.6 Cairo, sans-serif; color: var(--ink); }
.setup ul.later li p[lang="en"] { font-size: 9.4pt; }
.setup ul.later li p[lang="ar"] { font-size: 8.8pt; }
.signoff { position: absolute; border-top: .3mm solid var(--brass); padding-top: 3.2mm; }
.signoff p[lang="en"] { font: 300 13pt/1.3 Roboto, sans-serif; color: var(--plum-ink); }
.signoff p[lang="ar"] { font: 600 11pt/1.6 Cairo, sans-serif; color: var(--plum-ink); margin-top: 2mm; }
.contact { position: absolute; left: 15mm; right: 15mm; bottom: 22mm; padding: 6mm 8mm; border-radius: 3mm; background: var(--plum-ink); color: #fbf3ef; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
.contact-k { display: flex; flex-direction: column; gap: .5mm; }
.contact-k [lang="en"] { font: 500 7pt/1.4 Roboto, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #e2c7a8; text-align: left; }
.contact-k [lang="ar"] { font: 600 8.6pt/1.4 Cairo, sans-serif; color: #e2c7a8; text-align: left; }
.contact-main { display: flex; flex-direction: column; align-items: center; gap: 1mm; text-align: center; }
.contact-main .who { font: 300 15pt/1.2 Roboto, sans-serif; letter-spacing: .01em; }
.contact-main a { font: 400 12pt/1.2 Roboto, sans-serif; letter-spacing: .06em; color: #fbf3ef; }
.contact-by { display: flex; flex-direction: column; gap: .5mm; align-items: flex-end; }
.contact-by [lang="en"] { font-size: 7.6pt; color: #f1dfd6; }
.contact-by [lang="ar"] { font-size: 8pt; color: #f1dfd6; }

/* Cover */
.cover { padding-top: 15mm; align-items: center; }
.cover-top { width: 100%; display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 2.6mm; border-bottom: .2mm solid var(--line-strong); }
.cover-top [lang="en"] { font: 500 7.2pt/1.4 Roboto, sans-serif; letter-spacing: .22em; text-transform: uppercase; color: var(--brass-ink); }
.cover-top [lang="ar"] { font: 600 8.8pt/1.4 Cairo, sans-serif; color: var(--brass-ink); }
.arch-wrap { position: relative; width: 112mm; height: 150mm; margin-top: 12mm; }
.arch-wrap::before { content: ""; position: absolute; inset: -3.2mm; border: .3mm solid var(--brass); border-radius: 59.2mm 59.2mm 3mm 3mm; opacity: .8; }
.arch-wrap .photo { left: 0; top: 0; }
.arch .photo-clip { inset: 0; border-radius: 56mm 56mm 2mm 2mm; }
.arch-caption { margin-top: 5.5mm; display: flex; gap: 2mm; align-items: baseline; font-size: 6.8pt; color: var(--muted); letter-spacing: .04em; }
.arch-caption [lang="ar"] { font-size: 7.2pt; }
.sep { color: var(--brass); }
.cover-title { margin-top: 5mm; display: flex; flex-direction: column; align-items: center; font-weight: 400; }
.cover-title .wm { margin: 0; font-size: 60pt; line-height: 1; font-weight: 400; color: var(--plum-ink); }
.cover-sub { margin-top: 2.5mm; display: flex; gap: 2.4mm; align-items: baseline; }
.cover-sub [lang="en"] { font: 500 7.6pt/1.4 Roboto, sans-serif; letter-spacing: .26em; text-transform: uppercase; color: var(--ink-2); }
.cover-sub [lang="ar"] { font: 600 9pt/1.4 Cairo, sans-serif; color: var(--ink-2); }
.cover-duo { width: 100%; margin-top: 9mm; align-items: center; }
.cover-duo .hl[lang="en"] { font-size: 16.5pt; line-height: 1.25; }
.cover-duo .hl[lang="ar"] { font-size: 14.5pt; line-height: 1.6; }
.cover-foot { position: absolute; left: 15mm; right: 15mm; bottom: 12mm; display: flex; justify-content: space-between; align-items: baseline; padding-top: 2.6mm; border-top: .2mm solid var(--line-strong); font-size: 7.4pt; color: var(--muted); letter-spacing: .03em; }
.cover-foot [lang="ar"] { font-size: 8pt; letter-spacing: 0; }
`;

// ───────────── Main ─────────────

async function main() {
  rmSync(SITE, { recursive: true, force: true });
  mkdirSync(path.join(SITE, "img"), { recursive: true });
  mkdirSync(path.join(SITE, "fonts"), { recursive: true });

  const body = await buildPages();
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sheko — Studio Management System</title>
<meta name="author" content="Oudo · PDX">
<style>${fontFaces()}${CSS}</style>
</head>
<body>
${body}
</body>
</html>`;
  writeFileSync(path.join(SITE, "index.html"), html);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(SITE, "index.html")).href, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
    });
    const missing = await page.evaluate(() =>
      ["300 12px Roboto", "400 12px Roboto", "500 12px Roboto", "400 12px Cairo", "600 12px Cairo", "italic 400 12px 'Instrument Serif'"].filter((f) => !document.fonts.check(f, f.includes("Cairo") ? "عربي" : "Sheko")),
    );
    if (missing.length) throw new Error(`Fonts not loaded: ${missing.join(", ")}`);
    await page.pdf({ path: PDF, printBackground: true, preferCSSPageSize: true, tagged: true, outline: true });
  } finally {
    await browser.close();
  }
  const sizeMb = statSync(PDF).size / 1024 / 1024;
  console.log(`Saved ${path.relative(ROOT, PDF)} (${PAGES} pages, ${sizeMb.toFixed(1)} MB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
