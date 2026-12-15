// sync_osm appends the dominant quartier in capitals, sometimes followed by
// the length. It can differ from the quartier of an individual segment.
// Keep mixed-case parts of official names such as Place Villeneuve - Bargemon.
export function shareStreetName(streetName, displayStreetName, quartier) {
  const name = String(displayStreetName || "").trim() || String(streetName || "").trim();
  const match = name.replace(/ - \d+(?:,\d+)? m$/, "").match(/^(.+) - (.+)$/);
  if (!match) return name;
  const suffix = match[2];
  return /^[\p{Lu}][\p{Lu} ’'-]+$/u.test(suffix) ||
    suffix.toUpperCase() === quartier?.trim().toUpperCase()
    ? match[1]
    : name;
}
