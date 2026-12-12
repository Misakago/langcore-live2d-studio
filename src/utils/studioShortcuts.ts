export function shouldToggleDemo(event: KeyboardEvent): boolean {
  if (event.key !== ' ' || event.defaultPrevented) return false;
  // Leave Space to the focused button, including controls with a custom button role.
  const target = event.target as Element | null;
  return !target?.closest?.('button, [role="button"]');
}
