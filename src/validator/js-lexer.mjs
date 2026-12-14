// Zero-dependency single-pass O(N) ES/TS tokenizer and module analyzer.
// Used by both `scripts/check-theme-boundary.mjs` and `src/validator/validate-theme.mjs`
// so multiline imports, long named import lists, unicode escapes, regex/comment
// line-terminator tricks, template `${...}` dynamic imports, and banned execution
// APIs cannot evade static inspection.

const REGEX_PREV_KEYWORDS = new Set([
  "return", "throw", "case", "delete", "void", "typeof", "await", "yield",
  "else", "do", "in", "of", "instanceof", "new", "export", "default",
]);
const OBJ_LITERAL_PREV_KEYWORDS = new Set([
  "return", "throw", "case", "delete", "void", "typeof", "await", "yield",
  "in", "of", "instanceof", "new", "default",
]);
const REGEX_PREV_PUNCT = new Set([
  "(", "[", "{", ",", ";", ":", "?", "=", "+=", "-=", "*=", "/=", "%=", "**=",
  "<<=", ">>=", ">>>=", "&=", "|=", "^=", "&&=", "||=", "??=", "=>", "${",
  "+", "-", "*", "/", "%", "**", "!", "~", "&", "|", "^", "&&", "||", "??",
  "<", ">", "<=", ">=", "==", "!=", "===", "!==", "<<", ">>", ">>>",
]);
const OBJ_LITERAL_PREV_PUNCT = new Set([
  "(", "[", ",", "?", "=", "+=", "-=", "*=", "/=", "%=", "**=",
  "<<=", ">>=", ">>>=", "&=", "|=", "^=", "&&=", "||=", "??=", "${",
  "+", "-", "*", "/", "%", "**", "!", "~", "&", "|", "^", "&&", "||", "??",
  "<", ">", "<=", ">=", "==", "!=", "===", "!==", "<<", ">>", ">>>",
]);
const NON_REEXPORT_DECL_KEYWORDS = new Set([
  "const", "let", "var", "function", "class", "async", "enum", "interface", "abstract", "declare",
]);
const STATEMENT_HEADER_KEYWORDS = new Set(["if", "while", "for", "with"]);
const STATEMENT_BLOCKING_PUNCT = new Set([";", "=", "("]);
const CJS_NAMES = new Set(["require", "createRequire", "module", "exports"]);
const BANNED_AMBIENT_NAMES = new Set([
  "eval", "Function", "fetch", "globalThis", "process", "window", "self", "global", "frames",
]);

function isLineTerminator(ch) {
  return ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029";
}

function isIdentStartCode(code) {
  return (
    (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95
    || code === 36
    || code >= 128
  );
}

function isIdentPartCode(code) {
  return isIdentStartCode(code) || (code >= 48 && code <= 57);
}

function hexVal(ch) {
  const c = ch.charCodeAt(0);
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

function parseHexRange(src, start, len) {
  if (start + len > src.length) return -1;
  let val = 0;
  for (let i = 0; i < len; i += 1) {
    const d = hexVal(src[start + i]);
    if (d < 0) return -1;
    val = val * 16 + d;
  }
  return val;
}

function parseUnicodeBraceEscape(src, openBraceIdx) {
  let j = openBraceIdx + 1;
  let val = 0;
  let digits = 0;
  while (j < src.length && src[j] !== "}") {
    const d = hexVal(src[j]);
    if (d < 0) return null;
    val = val * 16 + d;
    if (val > 0x10ffff) return null;
    digits += 1;
    j += 1;
  }
  if (digits === 0 || j >= src.length || src[j] !== "}") return null;
  return { cp: val, nextIdx: j + 1 };
}

function readIdentEscape(src, slashIdx) {
  if (src[slashIdx] !== "\\" || src[slashIdx + 1] !== "u") return null;
  if (src[slashIdx + 2] === "{") {
    const parsed = parseUnicodeBraceEscape(src, slashIdx + 2);
    if (!parsed) return null;
    return { ch: String.fromCodePoint(parsed.cp), cp: parsed.cp, nextIdx: parsed.nextIdx };
  }
  const cp = parseHexRange(src, slashIdx + 2, 4);
  if (cp < 0) return null;
  return { ch: String.fromCodePoint(cp), cp, nextIdx: slashIdx + 6 };
}

function decodeStringEscape(src, slashIdx) {
  const next = src[slashIdx + 1];
  if (next === undefined) return { text: "\\", nextIdx: slashIdx + 1 };
  if (next === "\r") {
    return { text: "", nextIdx: src[slashIdx + 2] === "\n" ? slashIdx + 3 : slashIdx + 2 };
  }
  if (isLineTerminator(next)) {
    return { text: "", nextIdx: slashIdx + 2 };
  }
  switch (next) {
    case "n": return { text: "\n", nextIdx: slashIdx + 2 };
    case "r": return { text: "\r", nextIdx: slashIdx + 2 };
    case "t": return { text: "\t", nextIdx: slashIdx + 2 };
    case "b": return { text: "\b", nextIdx: slashIdx + 2 };
    case "f": return { text: "\f", nextIdx: slashIdx + 2 };
    case "v": return { text: "\v", nextIdx: slashIdx + 2 };
    case "0": {
      if (src[slashIdx + 2] >= "0" && src[slashIdx + 2] <= "7") {
        // Legacy octal
        break;
      }
      return { text: "\0", nextIdx: slashIdx + 2 };
    }
    case "x": {
      const cp = parseHexRange(src, slashIdx + 2, 2);
      if (cp >= 0) return { text: String.fromCharCode(cp), nextIdx: slashIdx + 4 };
      return { text: "x", nextIdx: slashIdx + 2 };
    }
    case "u": {
      if (src[slashIdx + 2] === "{") {
        const parsed = parseUnicodeBraceEscape(src, slashIdx + 2);
        if (parsed) return { text: String.fromCodePoint(parsed.cp), nextIdx: parsed.nextIdx };
      } else {
        const cp = parseHexRange(src, slashIdx + 2, 4);
        if (cp >= 0) return { text: String.fromCharCode(cp), nextIdx: slashIdx + 6 };
      }
      return { text: "u", nextIdx: slashIdx + 2 };
    }
    default:
      break;
  }
  if (next >= "0" && next <= "7") {
    let j = slashIdx + 1;
    let oct = 0;
    while (j < src.length && j - (slashIdx + 1) < 3 && src[j] >= "0" && src[j] <= "7") {
      const candidate = oct * 8 + (src.charCodeAt(j) - 48);
      if (candidate > 255) break;
      oct = candidate;
      j += 1;
    }
    return { text: String.fromCharCode(oct), nextIdx: j };
  }
  return { text: next, nextIdx: slashIdx + 2 };
}

/**
 * Tokenizes JS/TS source into `ident`, `string`, `number`, `punct`, `regex`,
 * and `template` tokens, tracking:
 * - all ECMAScript `LineTerminator`s (`\n`, `\r`, `\u2028`, `\u2029`)
 * - decoded string and identifier `\uXXXX` / `\u{...}` / `\xXX` escapes
 * - nested template `${...}` expressions
 * - exact regex vs division context (after `if(...)` / `{}` blocks vs `.keyword`)
 */
export function tokenizeModule(source) {
  const tokens = [];
  const n = source.length;
  let i = 0;
  let braceDepth = 0;
  let sawLineTerm = false;
  let stmtHeaderParenPending = false;
  let afterStmtHeaderParen = false;
  let afterBlockCloseBrace = false;
  let lastColonWasExpr = false;
  const parenStack = [];
  const braceStack = [];
  const scopeStack = [{ kind: "block", ternary: 0 }];
  const templateStack = [];

  const lastToken = () => (tokens.length > 0 ? tokens[tokens.length - 1] : null);
  const prevPrevToken = () => (tokens.length > 1 ? tokens[tokens.length - 2] : null);

  const pushToken = (type, value, extra = {}) => {
    const lineTermBefore = sawLineTerm;
    sawLineTerm = false;
    afterStmtHeaderParen = false;
    afterBlockCloseBrace = false;
    lastColonWasExpr = false;
    const tok = { type, value, lineTermBefore, braceDepth, ...extra };
    tokens.push(tok);
    if (type === "punct") {
      const topScope = scopeStack[scopeStack.length - 1];
      if (value === "?") {
        topScope.ternary += 1;
      } else if (value === ":") {
        if (topScope.kind !== "block" || topScope.ternary > 0) {
          if (topScope.ternary > 0) topScope.ternary -= 1;
          lastColonWasExpr = true;
        }
      } else if (value === ";") {
        topScope.ternary = 0;
      }
    }
    return tok;
  };

  const expectsRegex = () => {
    if (afterStmtHeaderParen || afterBlockCloseBrace) return true;
    const prev = lastToken();
    const prev2 = prevPrevToken();
    if (!prev) return true;
    if (prev2 && prev2.type === "punct" && (prev2.value === "." || prev2.value === "?.")) {
      // Property name like `obj.return / 2` is always division, never a keyword regex prefix.
      return false;
    }
    if (prev.type === "punct") return REGEX_PREV_PUNCT.has(prev.value);
    if (prev.type === "ident") return REGEX_PREV_KEYWORDS.has(prev.value);
    return false;
  };

  const scanTemplateChunk = fromPos => {
    let p = fromPos;
    while (p < n) {
      const ch = source[p];
      if (ch === "\\") {
        p += p + 1 < n ? 2 : 1;
        continue;
      }
      if (ch === "`") {
        pushToken("template", "`");
        return p + 1;
      }
      if (ch === "$" && source[p + 1] === "{") {
        templateStack.push(braceDepth);
        braceDepth += 1;
        braceStack.push(true);
        scopeStack.push({ kind: "paren", ternary: 0 });
        pushToken("punct", "${");
        return p + 2;
      }
      p += 1;
    }
    pushToken("template", "`");
    return n;
  };

  while (i < n) {
    const ch = source[i];
    const code = source.charCodeAt(i);

    // Line terminators & whitespace
    if (isLineTerminator(ch)) {
      if (ch === "\r" && source[i + 1] === "\n") i += 2;
      else i += 1;
      sawLineTerm = true;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\f" || ch === "\v" || code === 0xa0) {
      i += 1;
      continue;
    }

    // Comments
    if (ch === "/" && source[i + 1] === "/") {
      i += 2;
      while (i < n && !isLineTerminator(source[i])) i += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (isLineTerminator(source[i])) sawLineTerm = true;
        i += 1;
      }
      if (i + 1 < n) i += 2;
      continue;
    }

    // String literals ("..." or '...') with full escape decoding
    if (ch === "\"" || ch === "'") {
      const quote = ch;
      i += 1;
      let val = "";
      while (i < n) {
        const c = source[i];
        if (c === "\\") {
          const dec = decodeStringEscape(source, i);
          val += dec.text;
          i = dec.nextIdx;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        if (isLineTerminator(c)) {
          break;
        }
        val += c;
        i += 1;
      }
      pushToken("string", val);
      continue;
    }

    // Template literals
    if (ch === "`") {
      i = scanTemplateChunk(i + 1);
      continue;
    }

    // Open / close `(` & `)` tracking statement condition headers
    if (ch === "(") {
      parenStack.push(stmtHeaderParenPending);
      stmtHeaderParenPending = false;
      scopeStack.push({ kind: "paren", ternary: 0 });
      pushToken("punct", "(");
      i += 1;
      continue;
    }
    if (ch === ")") {
      const wasStmtHeader = parenStack.length > 0 ? parenStack.pop() : false;
      stmtHeaderParenPending = false;
      if (scopeStack.length > 1 && scopeStack[scopeStack.length - 1].kind === "paren") {
        scopeStack.pop();
      }
      pushToken("punct", ")");
      afterStmtHeaderParen = wasStmtHeader;
      i += 1;
      continue;
    }

    // Open / close `[` & `]` for container scope tracking
    if (ch === "[") {
      stmtHeaderParenPending = false;
      scopeStack.push({ kind: "paren", ternary: 0 });
      pushToken("punct", "[");
      i += 1;
      continue;
    }
    if (ch === "]") {
      stmtHeaderParenPending = false;
      if (scopeStack.length > 1 && scopeStack[scopeStack.length - 1].kind === "paren") {
        scopeStack.pop();
      }
      pushToken("punct", "]");
      i += 1;
      continue;
    }

    // Open / close `{` & `}` tracking template interpolation + object literal vs statement block
    if (ch === "{") {
      const prev = lastToken();
      const prev2 = prevPrevToken();
      const prevIsProp = prev2 && prev2.type === "punct" && (prev2.value === "." || prev2.value === "?.");
      const isObjLit =
        !prevIsProp
        && prev !== null
        && (
          (prev.type === "punct" && (
            OBJ_LITERAL_PREV_PUNCT.has(prev.value)
            || (prev.value === ":" && lastColonWasExpr)
          ))
          || (prev.type === "ident" && OBJ_LITERAL_PREV_KEYWORDS.has(prev.value))
        );
      braceStack.push(isObjLit);
      scopeStack.push({ kind: isObjLit ? "obj" : "block", ternary: 0 });
      braceDepth += 1;
      pushToken("punct", "{", { isObjectLiteral: isObjLit });
      i += 1;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      const wasObjLit = braceStack.length > 0 ? braceStack.pop() : false;
      if (scopeStack.length > 1) scopeStack.pop();
      if (templateStack.length > 0 && templateStack[templateStack.length - 1] === braceDepth) {
        templateStack.pop();
        pushToken("punct", "}");
        i = scanTemplateChunk(i + 1);
        continue;
      }
      pushToken("punct", "}");
      afterBlockCloseBrace = !wasObjLit;
      i += 1;
      continue;
    }

    // Regex literal vs division `/`
    if (ch === "/" && expectsRegex()) {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const c = source[j];
        if (c === "\\" && j + 1 < n) {
          j += 2;
          continue;
        }
        if (isLineTerminator(c)) break;
        if (inClass) {
          if (c === "]") inClass = false;
          j += 1;
          continue;
        }
        if (c === "[") {
          inClass = true;
          j += 1;
          continue;
        }
        if (c === "/") {
          j += 1;
          while (j < n && isIdentPartCode(source.charCodeAt(j))) j += 1;
          break;
        }
        j += 1;
      }
      pushToken("regex", source.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers & keywords (including `\uXXXX` / `\u{...}` escapes!)
    const startEsc = ch === "\\" ? readIdentEscape(source, i) : null;
    if (isIdentStartCode(code) || (startEsc && isIdentStartCode(startEsc.cp))) {
      let ident = startEsc ? startEsc.ch : ch;
      let j = startEsc ? startEsc.nextIdx : i + 1;
      while (j < n) {
        if (source[j] === "\\") {
          const esc = readIdentEscape(source, j);
          if (esc && isIdentPartCode(esc.cp)) {
            ident += esc.ch;
            j = esc.nextIdx;
            continue;
          }
          break;
        }
        const c = source.charCodeAt(j);
        if (!isIdentPartCode(c)) break;
        ident += source[j];
        j += 1;
      }
      const prev = lastToken();
      const prev2 = prevPrevToken();
      const prevIsDot = prev && prev.type === "punct" && (prev.value === "." || prev.value === "?.");
      const prevIsDotProp = prev2 && prev2.type === "punct" && (prev2.value === "." || prev2.value === "?.");
      pushToken("ident", ident);
      stmtHeaderParenPending = !prevIsDot && !prevIsDotProp && STATEMENT_HEADER_KEYWORDS.has(ident);
      i = j;
      continue;
    }

    // Numbers
    if ((code >= 48 && code <= 57) || (ch === "." && source.charCodeAt(i + 1) >= 48 && source.charCodeAt(i + 1) <= 57)) {
      let j = i + 1;
      while (j < n && (isIdentPartCode(source.charCodeAt(j)) || source[j] === ".")) j += 1;
      pushToken("number", source.slice(i, j));
      stmtHeaderParenPending = false;
      i = j;
      continue;
    }

    // Multi-char operators
    const tri = source.slice(i, i + 3);
    const bi = source.slice(i, i + 2);
    stmtHeaderParenPending = false;
    if (tri === "===" || tri === "!==" || tri === ">>>" || tri === "<<=" || tri === ">>=" || tri === "&&=" || tri === "||=" || tri === "??=" || tri === "**=" || tri === "...") {
      pushToken("punct", tri);
      i += 3;
      continue;
    }
    if (bi === "=>" || bi === "==" || bi === "!=" || bi === "<=" || bi === ">=" || bi === "&&" || bi === "||" || bi === "??" || bi === "+=" || bi === "-=" || bi === "*=" || bi === "/=" || bi === "%=" || bi === "**" || bi === "++" || bi === "--" || bi === "<<" || bi === ">>" || bi === "?.") {
      pushToken("punct", bi);
      i += 2;
      continue;
    }

    pushToken("punct", ch);
    i += 1;
  }

  return tokens;
}

function isTypeOnlyClauseTokens(clauseTokens) {
  if (clauseTokens.length === 0) return false;
  if (
    clauseTokens[0].type === "ident"
    && clauseTokens[0].value === "type"
    && clauseTokens.length >= 2
    && (
      (clauseTokens[1].type === "ident" && clauseTokens[1].value !== "as")
      || (clauseTokens[1].type === "punct" && (clauseTokens[1].value === "{" || clauseTokens[1].value === "*"))
    )
  ) {
    return true;
  }
  if (clauseTokens[0].type === "punct" && clauseTokens[0].value === "{" && clauseTokens[clauseTokens.length - 1]?.value === "}") {
    const items = [];
    let current = [];
    for (let idx = 1; idx < clauseTokens.length - 1; idx += 1) {
      const tok = clauseTokens[idx];
      if (tok.type === "punct" && tok.value === ",") {
        if (current.length > 0) items.push(current);
        current = [];
      } else {
        current.push(tok);
      }
    }
    if (current.length > 0) items.push(current);
    if (items.length === 0) return false;
    return items.every(item =>
      item.length >= 2
      && item[0].type === "ident"
      && item[0].value === "type"
      && item[1].type === "ident"
      && item[1].value !== "as"
      && (item.length === 2 || (item.length === 4 && item[2].type === "ident" && item[2].value === "as" && item[3].type === "ident")),
    );
  }
  return false;
}

/**
 * Analyzes tokens from `tokenizeModule(source)` returning:
 * - `statics`: `{ kind, specifier, isTypeOnly }`
 * - `dynamics`: `{ computed, specifier }`
 * - `forbiddenCalls`: `{ kind, name }`
 */
export function analyzeModuleSource(source) {
  const tokens = tokenizeModule(source);
  const statics = [];
  const dynamics = [];
  const forbiddenCalls = [];
  const n = tokens.length;

  const isPlainPropertyAccess = idx => {
    const prev = idx > 0 ? tokens[idx - 1] : null;
    return !!(prev && prev.type === "punct" && (prev.value === "." || prev.value === "?."));
  };

  for (let i = 0; i < n; i += 1) {
    const tok = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    const next = i + 1 < n ? tokens[i + 1] : null;

    // 1. Dynamic `import(...)` anywhere (not preceded by `.` / `?.`)
    if (
      tok.type === "ident"
      && tok.value === "import"
      && !isPlainPropertyAccess(i)
      && next
      && next.type === "punct"
      && next.value === "("
    ) {
      const arg = i + 2 < n ? tokens[i + 2] : null;
      const afterArg = i + 3 < n ? tokens[i + 3] : null;
      if (arg && arg.type === "string" && afterArg && afterArg.type === "punct" && (afterArg.value === ")" || afterArg.value === ",")) {
        dynamics.push({ computed: false, specifier: arg.value });
      } else {
        dynamics.push({ computed: true, specifier: null });
      }
      continue;
    }

    // 2. Top-level static `import ...` / `export ... from "..."` across arbitrary lines/clauses (unlimited clause tokens)
    if (
      tok.braceDepth === 0
      && tok.type === "ident"
      && (tok.value === "import" || tok.value === "export")
      && !isPlainPropertyAccess(i)
      && !(prev && prev.type === "ident" && (prev.value === "import" || prev.value === "export"))
    ) {
      if (tok.value === "import" && next && next.type === "string") {
        statics.push({ kind: "import", specifier: next.value, isTypeOnly: false });
        i += 1;
        continue;
      }

      if (tok.value === "export" && next && next.type === "ident" && NON_REEXPORT_DECL_KEYWORDS.has(next.value)) {
        continue;
      }

      // Scan ahead linearly without artificial 256-token truncation; stop on `;`/`=`/`(` or ASI new statement.
      const clause = [];
      let cBraceDepth = 0;
      let j = i + 1;
      let found = null;
      let abortedOnKeyword = false;
      while (j < n) {
        const cur = tokens[j];
        if (cBraceDepth === 0 && cur.type === "punct" && STATEMENT_BLOCKING_PUNCT.has(cur.value)) {
          break;
        }
        if (cBraceDepth === 0 && cur.lineTermBefore && cur.type === "ident" && (cur.value === "import" || cur.value === "export")) {
          // Next statement begins at ASI boundary; rewind before this token so outer loop inspects it!
          abortedOnKeyword = true;
          break;
        }
        if (
          cBraceDepth === 0
          && cur.type === "ident"
          && cur.value === "from"
          && j + 1 < n
          && tokens[j + 1].type === "string"
        ) {
          found = { specifier: tokens[j + 1].value, end: j + 1 };
          break;
        }
        if (cur.type === "punct" && cur.value === "{") cBraceDepth += 1;
        else if (cur.type === "punct" && cur.value === "}") {
          if (cBraceDepth === 0) break;
          cBraceDepth -= 1;
        }
        clause.push(cur);
        j += 1;
      }

      if (found) {
        statics.push({
          kind: tok.value,
          specifier: found.specifier,
          isTypeOnly: tok.value === "import" && isTypeOnlyClauseTokens(clause),
        });
        i = found.end;
        continue;
      }
      if (abortedOnKeyword) {
        i = j - 1;
        continue;
      }
    }

    // 3. Forbidden dynamic execution / ambient globals / CJS loaders (including destructuring & aliasing)
    if (tok.type === "ident") {
      if (isPlainPropertyAccess(i)) {
        if (tok.value === "constructor") {
          forbiddenCalls.push({ kind: "ambient_or_eval", name: ".constructor" });
        }
        continue;
      }
      if (BANNED_AMBIENT_NAMES.has(tok.value)) {
        forbiddenCalls.push({ kind: "ambient_or_eval", name: tok.value });
      } else if (CJS_NAMES.has(tok.value)) {
        forbiddenCalls.push({ kind: "commonjs", name: tok.value });
      }
    }
  }

  return { statics, dynamics, forbiddenCalls };
}
