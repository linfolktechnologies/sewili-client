/**
 * Gives a shared advert link its own preview: the cover photo, the title and
 * the price, instead of the site's generic card.
 *
 * WhatsApp, Facebook, Slack, iMessage, LinkedIn and the rest build a link
 * preview from the <meta property="og:..."> tags in the HTML they download, and
 * none of them runs JavaScript. The site is a single-page app: every address is
 * answered with the same index.html, and the advert-specific tags are only set
 * by Angular once it is running in a browser - which a crawler never reaches.
 * So every advert link previewed as "Sewili - Property for sale and rent in Sri
 * Lanka", with no image at all, and the apps fell back to the logo.
 *
 * This runs as a Cloudflare Pages Function on /advert/details/*, asks the API
 * for the advert and writes its tags into the page before it leaves. It is the
 * port of netlify/edge-functions/advert-preview.ts; only the entry point
 * differs (Pages passes a context whose next() serves the static site, and a
 * function must always return a response).
 *
 * Only for crawlers. A person opening the link gets index.html untouched and
 * straight away - Angular sets the same tags a moment later anyway - so nobody's
 * page load waits on a round trip to the API for tags only a crawler reads.
 *
 * Anything that goes wrong - an unknown code, a closed advert, the API slow or
 * down - leaves the page exactly as it was. A generic preview is a worse
 * preview; a page that does not load is not a preview at all.
 */
/** The part of the Pages Function context this uses. */
interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
}

const SITE = "https://sewili.com";
const API = "https://api.sewili.com/advert-api/adverts/getAdvert";

/** Long enough for a Redis-served detail from the VM; short enough that a crawler still gets a page. */
const API_TIMEOUT_MS = 2500;

// The link-preview fetchers, plus the search engines. Most of these name
// themselves plainly; iMessage and Signal borrow facebookexternalhit/Twitterbot,
// and WhatsApp's fetcher sends "WhatsApp/2.x".
const CRAWLER =
  /facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|twitterbot|slackbot|slack-imgproxy|linkedinbot|telegrambot|discordbot|skypeuripreview|teams|pinterest|redditbot|embedly|vkshare|viber|line-poker|kakaotalk|snapchat|tumblr|applebot|googlebot|google-inspectiontool|bingbot|duckduckbot|yandex|baiduspider|petalbot|mastodon|bluesky|iframely|outbrain|quora link preview|nuzzel|w3c_validator/i;

// Mirrors AdvertType on the server: 1 Rental, 2 Sell Auction, 3 Sell Private, 4 Rental Auction.
const RENTAL_TYPES = new Set([1, 4]);

// Mirrors RentalFrequency on the server. Absent on a rental means monthly.
const PER: Record<number, string> = { 1: "per week", 2: "per month", 3: "per quarter", 4: "per year" };

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request } = context;
  const agent = request.headers.get("user-agent") ?? "";
  if (!CRAWLER.test(agent)) {
    return context.next(); // untouched, for people
  }

  const identifier = decodeURIComponent(new URL(request.url).pathname.split("/")[3] ?? "").trim();
  if (!identifier) {
    return context.next();
  }

  const [page, advert] = await Promise.all([context.next(), fetchAdvert(identifier)]);

  const type = page.headers.get("content-type") ?? "";
  if (!advert || !page.ok || !type.includes("text/html")) {
    return page;
  }

  const html = await page.text();
  const headers = new Headers(page.headers);
  headers.delete("content-length");
  // What a crawler sees is not what a person sees, and no cache between here
  // and a browser should confuse the two.
  headers.set("vary", "User-Agent");

  return new Response(withAdvertTags(html, advert), { status: page.status, headers });
};

// ---------------------------------------------------------------------------

interface Advert {
  advertCode?: string;
  title?: string;
  description?: string;
  coverImage?: string;
  advertType?: number;
  minimumPrice?: number;
  rentalFrequency?: number | null;
  files?: { absolutePath?: string; isCover?: boolean }[];
  property?: { address?: { cityName?: string; district?: string } };
}

async function fetchAdvert(identifier: string): Promise<Advert | null> {
  // A code is what the site links to now; an old numeric link still resolves.
  const query = /^\d+$/.test(identifier)
    ? `advertId=${identifier}`
    : `advertCode=${encodeURIComponent(identifier)}`;

  try {
    const response = await fetch(`${API}?${query}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!response.ok) {
      return null;
    }

    const body = await response.json();
    const advert: Advert | undefined = body?.responseBody?.content;

    // A closed, unpublished or missing advert comes back empty - there is
    // nothing of its own to show, so the generic card stays.
    return advert?.title ? advert : null;
  } catch {
    return null;
  }
}

function withAdvertTags(html: string, advert: Advert): string {
  const title = advert.title!.trim();
  const url = `${SITE}/advert/details/${advert.advertCode || ""}`;
  const image = coverOf(advert);
  const description = describe(advert);

  // The generic tags go first, so the page never carries two answers to the
  // same question - crawlers disagree on which of a pair they read.
  let head = html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "")
    .replace(/<meta\s+property="og:[^"]*"[^>]*>\s*/gi, "")
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi, "");

  const tags = [
    `<title>${escape(title)} | Sewili</title>`,
    `<meta name="description" content="${escape(description)}">`,
    `<link rel="canonical" href="${escape(url)}">`,
    `<meta property="og:site_name" content="Sewili">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:url" content="${escape(url)}">`,
    ...(image
      ? [
          `<meta property="og:image" content="${escape(image)}">`,
          `<meta property="og:image:secure_url" content="${escape(image)}">`,
          `<meta property="og:image:alt" content="${escape(title)}">`,
          `<meta name="twitter:image" content="${escape(image)}">`,
        ]
      : []),
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${escape(title)}">`,
    `<meta name="twitter:description" content="${escape(description)}">`,
  ].join("\n  ");

  return head.replace(/<\/head>/i, `  ${tags}\n</head>`);
}

/** The cover photo, or the first photo when none is marked - an advert with photos always has something to show. */
function coverOf(advert: Advert): string | null {
  const candidates = [
    advert.coverImage,
    advert.files?.find((f) => f.isCover)?.absolutePath,
    advert.files?.[0]?.absolutePath,
  ];
  const found = candidates.find((c) => typeof c === "string" && /^https:\/\//i.test(c));
  return found ?? null;
}

/** "LKR 109,500,000 · For sale · Karagoda, Galle", then the advert's own words if it has any. */
function describe(advert: Advert): string {
  const rental = RENTAL_TYPES.has(Number(advert.advertType));
  const parts: string[] = [];

  const price = Number(advert.minimumPrice);
  if (Number.isFinite(price) && price > 0) {
    const amount = `LKR ${Math.round(price).toLocaleString("en-US")}`;
    parts.push(rental ? `${amount} ${PER[Number(advert.rentalFrequency)] ?? "per month"}` : amount);
  }

  parts.push(rental ? "For rent" : "For sale");

  const address = advert.property?.address;
  const place = [address?.cityName, address?.district].filter((p) => p && p.trim()).join(", ");
  if (place) {
    parts.push(place);
  }

  const summary = parts.join(" · ");
  const words = (advert.description ?? "").replace(/\s+/g, " ").trim();
  if (!words) {
    return summary;
  }

  const room = 200 - summary.length - 3;
  return `${summary}. ${words.length > room ? words.slice(0, Math.max(0, room - 1)).trimEnd() + "…" : words}`;
}

function escape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
