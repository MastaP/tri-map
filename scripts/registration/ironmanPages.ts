/**
 * Reading one race on ironman.com, for what the race finder cannot say:
 *
 * - the registration page (https://www.ironman.com/races/<slug>/register) of a race the
 *   finder tags "Flex90 Eligible". That tag only says entries opened less than 90 days
 *   ago; general entry may already be sold out (IRONMAN 70.3 Nice, Tours, Leipzig… in
 *   September 2026). The page's general-entry card shows a price or "SOLD OUT".
 * - the race page (https://www.ironman.com/races/<slug>) of a race that has an announced
 *   next edition but no card in the finder (IRONMAN Wisconsin 2027): its hero shows the
 *   same status tag and date as a finder card would.
 *
 * Both pages carry hidden sections for other states (a stale "OPENING SOON" general-entry
 * card, "Missed out?" banners…), so only visible elements are read (./html.ts). Since
 * October 2026 registration pages also name their state in a class on <body>
 * (`registration-state--sold_out`…), which the site's CSS uses to pick the state heading
 * and to print "Sold Out" over prices still in the markup; that is read too (see
 * registrationState). Anything unclear gives no status: a wrong "open" is worse than none.
 */
import { closest, findAll, parseHtml, visibleText, type HtmlElement } from './html.ts';

/** The general entry card: "General entry", "Individual entry", "Regular Entry". */
const GENERAL_CARD = /^(general|individual|regular)\s+entry$/i;
/**
 * Entries that remain when general entry is sold out: IRONMAN Foundation (charity)
 * entries, special or travel-package entries, bundles that include an entry. Not the
 * NIRVANA "Pack" upgrades, which are add-ons for athletes already entered.
 */
const SPECIAL_CARD = /foundation|charity|special\s+entr|travel|package|bundle/i;
/** A banner that says such entries are available: "SOLD OUT | SPECIAL ENTRIES AVAILABLE". */
const SPECIAL_BANNER = /\b(special|charity|foundation|travel|package|bundle)\b[^|]*\bavailable\b/i;

const SOLD_OUT = /^\W*sold[\s-]*out\W*$/i;
/**
 * A currency symbol, a three-letter code (also written against the amount: "MKD30,983.26"),
 * South Africa's R or Malaysia's RM.
 */
const CURRENCY = /[$€£¥₩₹]|(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])|^RM?(?=\s?\d)/;
const AMOUNT = /^[^a-z]*\d[^a-z]*$/;

/** "$492.39 USD", "944.50 €", "R4990.52", "RM 2,393.28", "CHF 926.58", "US$480.00", "946€", "MKD30,983.26": a price. */
export function isPrice(text: string): boolean {
  const t = text.trim();
  return AMOUNT.test(t) && CURRENCY.test(t) && !/SOLD|OPEN|SOON|CLOSED|FULL|WAIT/i.test(t);
}

export function isSoldOutText(text: string): boolean {
  return SOLD_OUT.test(text.trim());
}

export interface PriceCard {
  /** The card's title: "General entry", "RELAY ENTRY", "IRONMAN Foundation Community Fund Entry"… */
  header: string;
  /** What the price line shows: "$492.39 USD", "SOLD OUT", "OPENING SOON"… */
  price: string;
}

const hasClass = (c: string) => (el: HtmlElement) => el.classes.has(c);
const isHeading = (el: HtmlElement) => /^h[1-6]$/.test(el.tag);

const STATE_CLASS = 'registration-state--';

/**
 * The registration state a page names in a class on <body> (`registration-state--open`,
 * `sold_out`, `general_sold_out`, `closed`, `opening_soon`); null on pages without one.
 * ironman.com's CSS uses it to pick which state heading shows (see visibleBanners) and to
 * print "Sold Out" or "Closed" over card prices (see shownPrice), so on these pages the
 * markup alone does not say what a visitor sees.
 */
export function registrationState(el: HtmlElement): string | null {
  let root = el;
  while (root.parent) root = root.parent;
  const body = root.tag === 'body' ? root : findAll(root, (e) => e.tag === 'body')[0];
  const cls = body && [...body.classes].find((c) => c.startsWith(STATE_CLASS));
  return cls ? cls.slice(STATE_CLASS.length) : null;
}

/** Card types the body's sold_out state leaves alone: fundraising, Xclusive, upgrades, "open" entries. */
const KEPT_WHEN_SOLD_OUT = ['type--team-imf', 'type--xclusive', 'type--nirvana-upgrade', 'type--open'];
/** Card types the body's general_sold_out state marks sold out. */
const SOLD_WHEN_GENERAL_SOLD_OUT = ['type--general', 'type--relay'];
/** Card types the body's closed state leaves alone. */
const KEPT_WHEN_CLOSED = ['type--open', 'type--nirvana-upgrade'];

/**
 * What a card's price line shows, after ironman.com's CSS: a card with the `sold-out` or
 * `closed` class, or one the body state covers, shows "Sold Out" / "Closed" in place of the
 * price that is still in its markup; the `open` class undoes that.
 */
function shownPrice(card: HtmlElement, price: string, state: string | null): string {
  const isAny = (types: string[]) => types.some((t) => card.classes.has(t));
  if (card.classes.has('open')) return price;
  if (
    card.classes.has('sold-out') ||
    (state === 'sold_out' && !isAny(KEPT_WHEN_SOLD_OUT)) ||
    (state === 'general_sold_out' && isAny(SOLD_WHEN_GENERAL_SOLD_OUT))
  ) {
    return 'SOLD OUT';
  }
  if (card.classes.has('closed') || (state === 'closed' && !isAny(KEPT_WHEN_CLOSED))) return 'CLOSED';
  return price;
}

/**
 * The visible price cards of a registration page (`.price-card` elements with a
 * `.price-value`), innermost ones only, with the price as shown (see shownPrice).
 */
export function visiblePriceCards(doc: HtmlElement): PriceCard[] {
  const state = registrationState(doc);
  const cards = findAll(doc, hasClass('price-card'), { visibleOnly: true });
  return cards
    .filter((card) => !findAll(card, hasClass('price-card')).length)
    .flatMap((card) => {
      const price = findAll(card, hasClass('price-value'), { visibleOnly: true })[0];
      const header = findAll(card, (el) => isHeading(el) && !el.classes.has('price-value'), { visibleOnly: true })[0];
      if (!price) return [];
      return [{ header: header ? visibleText(header) : '', price: shownPrice(card, visibleText(price), state) }];
    });
}

const STATE_HEADING = 'registration-page__reg-';

/**
 * The visible headings outside the price cards (banners such as "SOLD OUT | SPECIAL ENTRIES
 * AVAILABLE"). Of the per-state headings (`.registration-page__reg-sold-out`, …), only the
 * body state's shows, or the "open" one when the body names no state.
 */
export function visibleBanners(doc: HtmlElement): string[] {
  const shown = `${STATE_HEADING}${(registrationState(doc) ?? 'open').replaceAll('_', '-')}`;
  const otherState = (el: HtmlElement) => [...el.classes].some((c) => c.startsWith(STATE_HEADING) && c !== shown);
  return findAll(doc, isHeading, { visibleOnly: true })
    .filter((h) => !closest(h, hasClass('price-card')) && !closest(h, otherState))
    .map(visibleText)
    .filter(Boolean);
}

export type RegisterPageStatus = 'open' | 'general-sold-out' | 'sold-out';

export type RegisterPageReading = ({ status: RegisterPageStatus; label: string } | { status: null; reason: string }) & {
  /** The race date in the page's hero ("July 24th, 2027"): which edition the page is about. */
  dateText: string | null;
};

const LABEL_MAX = 200;
const clip = (s: string) => (s.length > LABEL_MAX ? `${s.slice(0, LABEL_MAX - 1)}…` : s);

/**
 * The general-entry status on a race's registration page, from its VISIBLE general-entry
 * card(s) (a page may have one per currency) and the page's own content (the
 * `#block-ironman-content` block when there is one, not the site menus and footer):
 *
 * - a price → "open";
 * - "SOLD OUT", and the page shows entries that remain (a visible "… special entries
 *   available" banner, or a visible IRONMAN Foundation / charity / package / bundle
 *   entry with a price) → "general-sold-out";
 * - "SOLD OUT" otherwise → "sold-out";
 * - anything else (no visible general-entry card, "OPENING SOON", a price in one card and
 *   "SOLD OUT" in another, a visible "sold out" banner next to a price, a body state that
 *   says the race is not open yet) → no status.
 *
 * "Visible" and "shows" follow the body state where the page has one: a card's price reads
 * "SOLD OUT" or "CLOSED" when its class or the state says so, and of the per-state headings
 * only the state's own counts.
 */
export function readRegisterPage(html: string): RegisterPageReading {
  const doc = parseHtml(html);
  // The page's own content, not the site menus, promos and footer around it.
  const main = findAll(doc, (el) => el.attrs.get('id') === 'block-ironman-content')[0] ?? doc;
  const hero = findAll(main, hasClass('hero'), { visibleOnly: true })[0];
  const date = hero && findAll(hero, hasClass('sub-title'), { visibleOnly: true })[0];
  return { ...readGeneralEntry(main), dateText: (date && visibleText(date)) || null };
}

/** Body states the cards and headings tell apart (see shownPrice); any other gives no status. */
const READABLE_STATES = new Set(['open', 'sold_out', 'general_sold_out', 'closed']);

function readGeneralEntry(
  doc: HtmlElement,
): { status: RegisterPageStatus; label: string } | { status: null; reason: string } {
  const state = registrationState(doc);
  if (state !== null && !READABLE_STATES.has(state)) {
    return { status: null, reason: `the page says registration is ${state}` };
  }
  const cards = visiblePriceCards(doc);
  const general = cards.filter((c) => GENERAL_CARD.test(c.header));
  if (!general.length) return { status: null, reason: 'no visible general-entry card' };
  const shown = general.map((c) => c.price);
  const odd = shown.filter((p) => !isPrice(p) && !isSoldOutText(p));
  if (odd.length) return { status: null, reason: `general entry shows "${odd[0] || '(nothing)'}"` };
  const banners = visibleBanners(doc);
  const soldOut = shown.filter(isSoldOutText);
  if (!soldOut.length) {
    const contradiction = banners.find((b) => /sold[\s-]*out/i.test(b));
    if (contradiction) return { status: null, reason: `a price, but the page says "${contradiction}"` };
    return { status: 'open', label: clip(`General entry: ${shown.join(' / ')}`) };
  }
  if (soldOut.length < shown.length) {
    return {
      status: null,
      reason: `general entry is sold out in one card and priced in another (${shown.join(', ')})`,
    };
  }
  const banner = banners.find((b) => SPECIAL_BANNER.test(b));
  if (banner) return { status: 'general-sold-out', label: clip(`General entry: SOLD OUT · ${banner}`) };
  const special = cards.find((c) => !GENERAL_CARD.test(c.header) && SPECIAL_CARD.test(c.header) && isPrice(c.price));
  if (special) {
    return { status: 'general-sold-out', label: clip(`General entry: SOLD OUT · ${special.header}: ${special.price}`) };
  }
  return { status: 'sold-out', label: 'General entry: SOLD OUT' };
}

export type RacePageReading = { label: string; dateText: string | null } | { error: string };

/**
 * The status tag and date in a race page's hero (`.race-hero-content`): "Registration
 * Opening Soon", "September 12, 2027". An error when the hero is missing, repeated, or
 * has no tag.
 */
export function readRacePage(html: string): RacePageReading {
  const hero = raceHero(html);
  if ('error' in hero) return hero;
  const tag = findAll(hero.el, hasClass('tag'), { visibleOnly: true })[0];
  const label = tag ? visibleText(tag) : '';
  if (!label) return { error: 'no status tag in the race hero' };
  return { label, dateText: heroDate(hero.el) };
}

/** The date in a race page's hero, with or without a status tag; an error when the hero is missing or repeated. */
export function readRacePageDate(html: string): { dateText: string | null } | { error: string } {
  const hero = raceHero(html);
  return 'error' in hero ? hero : { dateText: heroDate(hero.el) };
}

function raceHero(html: string): { el: HtmlElement } | { error: string } {
  const heroes = findAll(parseHtml(html), hasClass('race-hero-content'), { visibleOnly: true });
  return heroes.length === 1 ? { el: heroes[0]! } : { error: `${heroes.length} visible race heroes on the page` };
}

function heroDate(hero: HtmlElement): string | null {
  const date = findAll(hero, (el) => el.tag === 'p' && el.classes.has('date'), { visibleOnly: true })[0];
  return (date && visibleText(date)) || null;
}
