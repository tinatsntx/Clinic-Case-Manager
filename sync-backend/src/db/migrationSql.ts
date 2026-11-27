// Split top-level SQL and keep quoted contents opaque.
// Fail closed on incomplete tokens and ambiguous legacy backslash strings.
export function tokenizeMigrationSql(sql: string): string[][] | undefined {
  const statements: string[][] = [];
  let tokens: string[] = [];
  const identifier = /[\p{L}\p{N}_$]/u;
  for (let i = 0; i < sql.length;) {
    if (/\s/u.test(sql[i])) { i++; continue; }
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) { depth++; i += 2; }
        else if (sql.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) return undefined;
      continue;
    }
    if (sql[i] === ";") {
      if (tokens.length) statements.push(tokens);
      tokens = [];
      i++;
      continue;
    }
    const unicodeQuote = /^[uU]&['"]/u.test(sql.slice(i, i + 3));
    if (unicodeQuote) i += 2;
    const escapedString = /[eE]/u.test(sql[i]) && sql[i + 1] === "'" &&
      (i === 0 || !identifier.test(sql[i - 1]));
    if (escapedString) i++;
    if (sql[i] === "'" || sql[i] === '"') {
      const quote = sql[i++];
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "\\" && quote === "'") {
          if (!escapedString && !unicodeQuote) return undefined;
          i += unicodeQuote ? 1 : 2;
        } else if (sql[i] === quote) {
          i++;
          if (sql[i] === quote) i++;
          else { closed = true; break; }
        } else i++;
      }
      if (!closed) return undefined;
      tokens.push(quote === '"' ? "<identifier>" : "<literal>");
      continue;
    }
    if (sql[i] === "$" && (i === 0 || !identifier.test(sql[i - 1]))) {
      const delimiter = /^(?:\$\$|\$[\p{L}_][\p{L}\p{N}_]*\$)/u.exec(sql.slice(i))?.[0];
      if (delimiter) {
        const end = sql.indexOf(delimiter, i + delimiter.length);
        if (end < 0) return undefined;
        i = end + delimiter.length;
        tokens.push("<literal>");
        continue;
      }
    }
    if (identifier.test(sql[i])) {
      const start = i++;
      while (i < sql.length && identifier.test(sql[i])) i++;
      tokens.push(sql.slice(start, i).toUpperCase());
    } else {
      tokens.push(sql[i++]);
    }
  }
  if (tokens.length) statements.push(tokens);
  return statements;
}
