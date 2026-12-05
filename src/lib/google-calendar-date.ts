/** Calendar creation treats inputs as wall-clock times in the configured zone. */
export function localDateTime(value: string): string {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[Tt ](\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/);
  const date = match?.[1];
  const time = match?.[2] ?? "09:00";
  const seconds = match?.[3] ?? "00";
  const normalized = `${date}T${time}:${seconds}`;
  const parsed = new Date(`${normalized}Z`);
  if (!date || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 19) !== normalized) {
    throw new Error(`Date/heure invalide: ${value}. Format attendu YYYY-MM-DD ou YYYY-MM-DDTHH:mm:ss.`);
  }
  // Deliberately remove the suffix without converting the requested local hour.
  return normalized;
}