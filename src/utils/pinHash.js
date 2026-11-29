export function isValidPin(pin) {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}

export function isVaultUnlocked(vaultPinHash, unlockedPinHash) {
  return !vaultPinHash || unlockedPinHash === vaultPinHash;
}

function fallbackPinHash(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  const part3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, "0");
  const part4 = (Math.imul(h1 ^ 0xa5a5a5a5, h2 | 1) >>> 0)
    .toString(16)
    .padStart(8, "0");
  return `${part1}${part2}${part3}${part4}`;
}

export async function hashVaultPin(pin) {
  if (!isValidPin(pin)) {
    throw new Error("Mã PIN phải gồm đúng 4 chữ số.");
  }
  const salted = `lifeos-vault-pin:${pin}`;
  if (globalThis.crypto?.subtle && typeof TextEncoder !== "undefined") {
    const bytes = new TextEncoder().encode(salted);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  return fallbackPinHash(salted);
}

export async function verifyVaultPin(pin, expectedHash) {
  if (!isValidPin(pin) || typeof expectedHash !== "string") return false;
  if (expectedHash.length === 32) {
    return fallbackPinHash(`lifeos-vault-pin:${pin}`) === expectedHash;
  }
  const actual = await hashVaultPin(pin);
  return actual === expectedHash;
}
