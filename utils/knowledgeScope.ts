/** Vault-specific, synchronous exclusion used by read-only inventory owners. */
const scopes = new WeakMap<object, (path: string) => boolean>();
export function setInstructionScope(
  vault: object,
  test: (path: string) => boolean,
): () => void {
  scopes.set(vault, test);
  notifyInstructionScope(vault);
  return () => {
    if (scopes.get(vault) === test) {
      scopes.delete(vault);
      notifyInstructionScope(vault);
    }
  };
}
export function instructionPath(vault: object, path: string): boolean {
  return (
    promptPath(vault, path) || organizationScopes.get(vault)?.(path) === true
  );
}
export function promptPath(vault: object, path: string): boolean {
  return scopes.get(vault)?.(path) ?? false;
}
const organizationScopes = new WeakMap<object, (path: string) => boolean>();
export function setOrganizationScope(
  vault: object,
  test: (path: string) => boolean,
) {
  organizationScopes.set(vault, test);
  notifyInstructionScope(vault);
  return () => {
    if (organizationScopes.get(vault) === test) {
      organizationScopes.delete(vault);
      notifyInstructionScope(vault);
    }
  };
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

export const serviceMarker = (marker: unknown) =>
  typeof marker === "string" &&
  [
    "organization-registry",
    "instructions",
    "prompt",
    "report",
    "organization-report",
  ].includes(marker);
