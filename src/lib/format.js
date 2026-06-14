const TZ = "Asia/Tokyo";

export function formatDateTime(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  }).format(new Date(iso));
}

export function relTime(iso) {
  if (!iso) return "";
  const now = Date.now();
  const d = new Date(iso).getTime();
  const diff = (now - d) / 1000;
  if (diff < 0) return "";
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))}分前`;
  if (diff < 86400) return `${Math.round(diff / 3600)}時間前`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}日前`;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: TZ,
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}
