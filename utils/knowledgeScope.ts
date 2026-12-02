/** Vault-specific, synchronous exclusion used by read-only inventory owners. */
const scopes = new WeakMap<object, (path: string) => boolean>();
export function setInstructionScope(
  vault: object,
  test: (path: string) => boolean,
): () => void {
  scopes.set(vault, test);
  return () => {
    if (scopes.get(vault) === test) scopes.delete(vault);
  };
}
export function instructionPath(vault: object, path: string): boolean {
  return scopes.get(vault)?.(path) ?? false;
}
const listeners = new WeakMap<object, Set<() => void>>();
export function observeInstructionScope(
  vault: object,
  changed: () => void,
): () => void {
  const handlers = listeners.get(vault) ?? new Set<() => void>();
  listeners.set(vault, handlers);
  handlers.add(changed);
  return () => handlers.delete(changed);
}
export function notifyInstructionScope(vault: object): void {
  for (const fn of listeners.get(vault) ?? []) fn();
}
