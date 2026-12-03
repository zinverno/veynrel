/** JSON.parse alone silently discards earlier properties, including escaped aliases. */
export function parseUniqueJson(raw: string): unknown {
  const value: unknown = JSON.parse(raw);
  const tokens = raw.match(/"(?:\\.|[^"\\])*"|[{}:]/g) ?? [],
    stack: Set<string>[] = [];
  tokens.forEach((token, i) => {
    if (token === "{") stack.push(new Set());
    else if (token === "}") stack.pop();
    else if (token.startsWith('"') && tokens[i + 1] === ":") {
      const name = JSON.parse(token) as string,
        fields = stack[stack.length - 1];
      if (!fields || fields.has(name)) throw Error("duplicate-key");
      fields.add(name);
    }
  });
  return value;
}
