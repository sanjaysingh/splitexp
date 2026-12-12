const SHORT_ID_RE = /^[A-Za-z0-9]{5,8}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 8;

export function isSplitId(value) {
  return typeof value === "string" && (SHORT_ID_RE.test(value) || UUID_RE.test(value));
}

export function createShortId() {
  const bytes = new Uint8Array(ID_LENGTH);
  let id = "";
  while (id.length < ID_LENGTH) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= 248) {
        continue;
      }
      id += ID_ALPHABET[byte % ID_ALPHABET.length];
      if (id.length === ID_LENGTH) {
        break;
      }
    }
  }
  return id;
}
