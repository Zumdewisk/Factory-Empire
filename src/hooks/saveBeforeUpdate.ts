// A service worker update can reload the page immediately.
export async function saveBeforeUpdate(
  save: (() => Promise<void> | void) | undefined,
  update: () => Promise<void>
): Promise<void> {
  await save?.();
  await update();
}
