/**
 * Links that search for a place at the trip's destination. Map and booking sites
 * search around the person's own location when the city is missing, so every
 * link has to carry it.
 */

/** "하카타" + "후쿠오카현" → "하카타 후쿠오카현"; no repeats when one already contains the other. */
export function placeArea(area, city) {
  const a = (area || "").trim();
  const c = (city || "").replace(/\s*→\s*/g, " ").trim(); // multi-city: "Rome → Florence"
  if (!a || c.toLowerCase().includes(a.toLowerCase())) return c;
  if (!c || a.toLowerCase().includes(c.toLowerCase())) return a;
  return `${a} ${c}`;
}

export function mapsUrl(name, area, city) {
  const query = [name, placeArea(area, city)].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Which of a multi-city trip's cities a piece of text mentions; otherwise all of them. */
export function cityFor(text, cities, destination) {
  const lc = (text || "").toLowerCase();
  return (cities || []).find((c) => c.trim() && lc.includes(c.split(",")[0].trim().toLowerCase())) || destination;
}
