const MAX_ACTOR_ID_LENGTH = 160;

export function opaqueActorId(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > MAX_ACTOR_ID_LENGTH) return null;
  if (value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) return null;
  return value;
}
