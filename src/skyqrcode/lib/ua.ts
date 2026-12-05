export type ParsedUa = { device: string; os: string; browser: string };

/** Déduit appareil, système et navigateur à partir d'un User-Agent. */
export function parseUserAgent(ua: string): ParsedUa {
  const s = ua || "";
  let os = "Autre";
  if (/iPhone|iPad|iPod/i.test(s)) os = "iOS";
  else if (/Android/i.test(s)) os = "Android";
  else if (/Windows/i.test(s)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  let device = "Ordinateur";
  if (/iPad|Tablet/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s))) device = "Tablette";
  else if (/Mobi|iPhone|iPod|Android/i.test(s)) device = "Mobile";

  let browser = "Autre";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/SamsungBrowser/i.test(s)) browser = "Samsung";
  else if (/CriOS|Chrome\//i.test(s)) browser = "Chrome";
  else if (/FxiOS|Firefox\//i.test(s)) browser = "Firefox";
  else if (/Safari\//i.test(s)) browser = "Safari";

  return { device, os, browser };
}
