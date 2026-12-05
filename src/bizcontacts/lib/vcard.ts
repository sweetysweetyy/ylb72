export type VCardInput = {
  first_name?: string;
  last_name?: string;
  full_name?: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
  website?: string;
  location?: string;
  linkedin?: string;
  note?: string;
};

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** vCard 3.0, readable by iOS Contacts, Android and Outlook. */
export function buildVCard(c: VCardInput) {
  let first = c.first_name ?? "";
  let last = c.last_name ?? "";
  const fn = (c.full_name || `${first} ${last}`).trim();
  if (!first && !last && fn) {
    const parts = fn.split(/\s+/);
    first = parts.shift() ?? "";
    last = parts.join(" ");
  }
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(last)};${esc(first)};;;`, `FN:${esc(fn)}`];
  if (c.company) lines.push(`ORG:${esc(c.company)}`);
  if (c.title) lines.push(`TITLE:${esc(c.title)}`);
  if (c.phone) lines.push(`TEL;TYPE=CELL,VOICE:${c.phone.replace(/[^\d+]/g, "")}`);
  if (c.email) lines.push(`EMAIL;TYPE=INTERNET,WORK:${c.email}`);
  if (c.website) lines.push(`URL:${c.website.startsWith("http") ? c.website : `https://${c.website}`}`);
  if (c.linkedin) lines.push(`X-SOCIALPROFILE;TYPE=linkedin:${linkedinUrl(c.linkedin)}`);
  if (c.location) lines.push(`ADR;TYPE=WORK:;;${esc(c.location)};;;;`);
  if (c.note) lines.push(`NOTE:${esc(c.note)}`);
  lines.push("END:VCARD");
  return lines.join("\r\n") + "\r\n";
}

export function linkedinUrl(v: string) {
  if (!v) return "";
  if (v.startsWith("http")) return v;
  if (v.includes("linkedin.com")) return `https://${v.replace(/^\/+/, "")}`;
  return `https://www.linkedin.com/in/${v.replace(/^@/, "")}`;
}

export function downloadVCard(c: VCardInput) {
  const blob = new Blob([buildVCard(c)], { type: "text/vcard;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(c.full_name || `${c.first_name ?? ""} ${c.last_name ?? ""}`).trim().replace(/\s+/g, "_") || "contact"}.vcf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
