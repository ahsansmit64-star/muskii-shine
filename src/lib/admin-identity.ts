export const ADMIN_USERNAME = "Admin_NbM_1";
export const ADMIN_EMAIL = "naildairiesbymuskiii@gmail.com";

export function isPrimaryAdmin(
  email: string | null | undefined,
  verified: boolean,
  username: string | null | undefined,
) {
  return verified && email?.trim().toLowerCase() === ADMIN_EMAIL && isReservedUsername(username);
}

export function isReservedUsername(username: string | null | undefined) {
  return username?.trim().toLowerCase() === ADMIN_USERNAME.toLowerCase();
}

export function isAllowedClerkOrigin(origin: string | null | undefined) {
  if (!origin) return false;
  if (origin === "http://localhost:8080" || origin === "https://muskii-shine.lovable.app") return true;
  return /^https:\/\/[a-z0-9][a-z0-9-]*\.lovable\.app$/.test(origin);
}

export function formatLockout(seconds: number) {
  const remaining = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
}