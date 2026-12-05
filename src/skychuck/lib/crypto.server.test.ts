import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));

import { decryptSecret, encryptSecret } from "./crypto.server";

const cipher = "-----BEGIN PGP MESSAGE-----\nexample-ciphertext\n-----END PGP MESSAGE-----";

describe("SKY Chuck independent Vault encryption", () => {
  beforeEach(() => rpc.mockReset());

  it("encrypts using only the chk_encrypt_secret server RPC", async () => {
    rpc.mockResolvedValue({ data: cipher, error: null });
    await expect(encryptSecret("test-api-key")).resolves.toBe(cipher);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("chk_encrypt_secret", { p_plain: "test-api-key" });
  });

  it("decrypts using only the chk_decrypt_secret server RPC", async () => {
    rpc.mockResolvedValue({ data: "test-api-key", error: null });
    await expect(decryptSecret(cipher)).resolves.toBe("test-api-key");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("chk_decrypt_secret", { p_cipher: cipher });
  });

  it("refuses old AES keys instead of sending an empty credential", async () => {
    await expect(decryptSecret("legacy-base64-cipher")).rejects.toThrow("Ancien format");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when SQL returns null for a decryption failure", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(decryptSecret(cipher)).rejects.toThrow("Impossible de déchiffrer");
  });

  it("does not store plaintext when the encryption result is invalid", async () => {
    rpc.mockResolvedValue({ data: "test-api-key", error: null });
    await expect(encryptSecret("test-api-key")).rejects.toThrow("Impossible de chiffrer");
  });

  it("does not expose RPC errors that may contain sensitive data", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "private-test-key" } });
    await expect(encryptSecret("test-api-key")).rejects.not.toThrow("private-test-key");
    await expect(decryptSecret(cipher)).rejects.not.toThrow("private-test-key");
  });
});