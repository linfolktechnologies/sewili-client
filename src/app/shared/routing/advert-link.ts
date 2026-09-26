/**
 * Where an advert lives, said one way.
 *
 * A row id in a public address is a cursor over the table: adding one to it
 * walks the catalogue, and it tells anybody who looks how many adverts exist
 * and roughly when each was written. The advert code says none of that, and it
 * carries the title, which is the only reason the URL is worth anything to a
 * search engine.
 *
 * This exists because the rule was being applied one link at a time. Six
 * places wrote `advertCode || id` by hand and nine wrote the id alone - the
 * dashboard, the favourites, the applications, the agency console - so the
 * same advert was reachable at two addresses depending on which page you came
 * from, and the ones that leaked the id were exactly the pages somebody visits
 * while signed in. One function, used by all of them, is a rule rather than a
 * habit.
 */

/**
 * The slug, never the public code.
 *
 * `AdvertPublicCode` ("ADV8661XTI") looks like an identifier and is not one
 * here: the API resolves a non-numeric identifier against `AdvertCode` only,
 * so a link built from the public code answers 404. Only these two spellings
 * are read, because they are what the APIs actually send.
 */
function codeOf(source: any): string {
  if (!source || typeof source !== 'object') {
    return '';
  }

  const code = source.advertCode ?? source.AdvertCode ?? source.code ?? source.Code;

  return String(code ?? '').trim();
}

function idOf(source: any): string {
  if (source === null || source === undefined) {
    return '';
  }

  // A bare identifier, which is what a route parameter hands over.
  if (typeof source === 'number' || typeof source === 'string') {
    return String(source).trim();
  }

  const id = source.advertId ?? source.AdvertId ?? source.id ?? source.Id;

  return String(id ?? '').trim();
}

/**
 * What goes in the address for this advert: its code, or its id when the
 * payload did not carry one.
 *
 * The fallback is a safety net and not a default - every advert in the table
 * has a code, and a caller reaching this fallback means its own payload is
 * missing a field rather than that the advert has no code. Falling back beats
 * rendering a dead link, and the detail page rewrites a numeric address to the
 * code once it has loaded, so even the fallback does not stay in the address
 * bar.
 */
export function advertRouteId(source: any): string {
  return codeOf(source) || idOf(source);
}

/**
 * The router link for an advert, or null when there is nothing to link to.
 *
 * Null rather than a broken path: `[routerLink]="null"` renders the content
 * without a link, which is the right answer for a row whose advert has gone.
 */
export function advertRoute(source: any): any[] | null {
  const identifier = advertRouteId(source);

  return identifier ? ['/advert', 'details', identifier] : null;
}

/** The same thing as a string, for the places that navigate rather than link. */
export function advertPath(source: any): string {
  const identifier = advertRouteId(source);

  return identifier ? `/advert/details/${identifier}` : '';
}
