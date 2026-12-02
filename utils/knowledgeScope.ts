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
