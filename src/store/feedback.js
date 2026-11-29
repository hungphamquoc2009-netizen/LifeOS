export function notice(ctx, message, type = "success", extra = {}) {
  ctx.notices.push({ message, type, ...extra });
}
export function warn(ctx, message) {
  ctx.ok = false;
  notice(ctx, message, "warning");
}
