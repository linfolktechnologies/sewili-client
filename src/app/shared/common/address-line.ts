/**
 * A property's address as one line of text, said one way.
 *
 * An owner may withhold their street. The advert API still has to write a
 * unique address row for them, so it fills the gap with a generated unit code
 * and the street "Unknown Street" - "K7M2X9QP, Unknown Street, Colombo 7".
 * Neither part is anything a reader should see, and a page that joins the
 * fields blindly shows both. Older rows carry the placeholder street without
 * the hasExactAddress flag, so the street itself is checked as well.
 */

/** The street the advert API writes when the owner withheld theirs. */
const WITHHELD_STREET = 'unknown street';

/** Whether the street and unit on this address are stand-ins, not a real address. */
export function isAddressWithheld(address: any): boolean {
  if (!address || typeof address !== 'object') {
    return false;
  }

  return address.hasExactAddress === false
    || String(address.street ?? '').trim().toLowerCase() === WITHHELD_STREET;
}

/**
 * "79 Lake Road, Colombo 3, Colombo, Western" - or only the area, "Polgasowita,
 * Western", when the street was withheld. Empty when there is nothing to say.
 *
 * The district is left out when it repeats the city, and nothing is invented:
 * a part the address does not have is simply not there.
 */
export function addressLine(address: any): string {
  if (!address || typeof address !== 'object') {
    return '';
  }

  const text = (value: unknown) => String(value ?? '').trim();
  const withheld = isAddressWithheld(address);

  const street = withheld
    ? ''
    : [text(address.unit ?? address.unitNo), text(address.street)].filter(Boolean).join(' ');
  const city = text(address.cityName ?? address.city);
  const district = text(address.district);
  const province = text(address.stateOrProvince);

  const parts: string[] = [];

  [street, city, district, province].forEach((part) => {
    if (part && !parts.some((seen) => seen.toLowerCase() === part.toLowerCase())) {
      parts.push(part);
    }
  });

  return parts.join(', ');
}
