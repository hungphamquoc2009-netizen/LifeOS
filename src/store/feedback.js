export function notice(ctx, message, type = "success") {
  ctx.notices.push({ message, type });
}
export function warn(ctx, message) {
  ctx.ok = false;
  notice(ctx, message, "warning");
}
