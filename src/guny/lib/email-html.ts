import sanitizeHtml from "sanitize-html";

// Keep email markup, never executable content. Shared by persistence and previews.
export function cleanEmailSection(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["table", "tbody", "thead", "tr", "td", "th", "div", "span", "p", "h1", "h2", "h3", "h4", "a", "img", "br", "hr", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote"],
    allowedAttributes: {
      "*": ["style", "class", "align", "valign", "width", "height", "bgcolor", "role"],
      table: ["cellpadding", "cellspacing", "border"],
      td: ["colspan", "rowspan"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "width", "height"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    allowedStyles: { "*": {
      "color": [/^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i],
      "background-color": [/^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i],
      "background": [/^(#[\da-f]{3,8}|[a-z]+)$/i, /^linear-gradient\([#\da-z\s.,%()-]+\)$/i],
      "background-image": [/^url\(["']?https:\/\/[^\s"'<>]+["']?\)$/i, /^linear-gradient\([#\da-z\s.,%()-]+\)$/i],
      "background-size": [/^(cover|contain|[\d.%px\s]+)$/],
      "background-position": [/^[\w%\s.-]+$/],
      "font-family": [/^[\w\s,'"-]+$/],
      "font-size": [/^[\d.]+(px|pt|em|rem|%)$/],
      "font-weight": [/^(normal|bold|[1-9]00)$/],
      "font-style": [/^(normal|italic)$/],
      "line-height": [/^[\d.]+(px|em|%)?$/],
      "text-align": [/^(left|center|right|justify)$/],
      "text-decoration": [/^(none|underline|line-through)$/],
      "text-transform": [/^(uppercase|lowercase|capitalize|none)$/],
      "letter-spacing": [/^[\d.-]+(px|em)$/],
      "vertical-align": [/^(top|middle|bottom|baseline)$/],
      "display": [/^(block|inline|inline-block|table|table-cell|none)$/],
      "width": [/^[\d.]+(px|%)$|^auto$/],
      "height": [/^[\d.]+(px|%)$|^auto$/],
      "max-width": [/^[\d.]+(px|%)$/],
      "min-width": [/^[\d.]+(px|%)$/],
      "padding": [/^[\d.px%em\s]+$/],
      "padding-top": [/^[\d.]+(px|em|%)$/],
      "padding-bottom": [/^[\d.]+(px|em|%)$/],
      "padding-left": [/^[\d.]+(px|em|%)$/],
      "padding-right": [/^[\d.]+(px|em|%)$/],
      "margin": [/^[\d.px%em\s-]+$|^0 auto$/],
      "border": [/^[\d.px\s]+(solid|dashed|dotted)\s+(#[\da-f]{3,8}|[a-z]+)$/i, /^0$/],
      "border-left": [/^[\d.px\s]+(solid|dashed|dotted)\s+(#[\da-f]{3,8}|[a-z]+)$/i],
      "border-top": [/^[\d.px\s]+(solid|dashed|dotted)\s+(#[\da-f]{3,8}|[a-z]+)$/i],
      "border-radius": [/^[\d.px%\s]+$/],
      "border-collapse": [/^(collapse|separate)$/],
      "border-spacing": [/^[\d.px\s]+$/],
      "box-shadow": [/^[\d.px\s-]+(#[\da-f]{3,8}|rgba?\([\d.,%\s]+\))$/i],
      "overflow": [/^hidden$/],
    } },
  });
}

export const EMAIL_RESPONSIVE_CSS = `img{max-width:100%;height:auto}table{max-width:100%}a{overflow-wrap:anywhere}@media only screen and (max-width:620px){.email-col{display:block!important;width:100%!important;max-width:100%!important}.email-pad{padding-left:16px!important;padding-right:16px!important}}`;