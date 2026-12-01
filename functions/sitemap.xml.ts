/**
 * Serves /sitemap.xml from the site's own origin on Cloudflare Pages.
 *
 * A crawler only accepts a sitemap covering the host it was fetched from, so
 * the API's sitemap is passed through here as if it were ours. It is generated
 * by advert-api because it lists every published advert, so it stays current
 * without the site being rebuilt.
 *
 * Netlify did this with a 200 rule in public/_redirects. Cloudflare Pages
 * cannot proxy to another host from _redirects, so on Pages this function does
 * it; a function's route also takes precedence over the _redirects rules.
 */

const SOURCE = "https://api.sewili.com/advert-api/sitemap.xml";

export const onRequestGet = async (): Promise<Response> => {
  try {
    const upstream = await fetch(SOURCE, {
      headers: { accept: "application/xml" },
      signal: AbortSignal.timeout(10_000),
    });

    if (!upstream.ok) {
      return new Response("Sitemap unavailable", { status: 502 });
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/xml; charset=utf-8",
        // Crawlers read it a few times a day; an hour at the edge spares the API.
        "cache-control": "public, max-age=3600",
      },
    });
  } catch {
    return new Response("Sitemap unavailable", { status: 502 });
  }
};
