/** QR payload: a link that opens the trailer page. */
export function trailerQrValue(id: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/trailers/${id}`;
}
/** Accepts the URL payload or the legacy trailerlog://trailer/<id> payload. */
export function parseTrailerQr(text: string): string | null {
  const m = text.match(/trailers\/([\w-]+)/) || text.match(/trailerlog:\/\/trailer\/([\w-]+)/);
  return m ? m[1] : null;
}
