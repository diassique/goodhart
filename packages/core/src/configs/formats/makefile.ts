export interface MakeTarget {
  name: string;
  line: number;
  recipe: Array<{ text: string; line: number }>;
}

/** Parses `target:` lines and their tab-indented recipes. */
export function parseMakefile(text: string): MakeTarget[] {
  const targets: MakeTarget[] = [];
  let current: MakeTarget | undefined;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (line.startsWith('\t')) {
      if (current) {
        const prev = current.recipe[current.recipe.length - 1];
        if (prev?.text.endsWith('\\')) prev.text = `${prev.text.slice(0, -1)} ${line.trim()}`;
        else current.recipe.push({ text: line.trim(), line: i + 1 });
      }
      continue;
    }
    if (/^\s*(?:#|$)/.test(line)) continue;
    const colon = line.indexOf(':');
    const left = colon === -1 ? '' : line.slice(0, colon);
    const isRule =
      colon > 0 &&
      line[colon + 1] !== '=' &&
      /^[A-Za-z0-9_.\-/%$() ]+$/.test(left) &&
      !/^\s*(?:export|include|ifeq|ifneq|ifdef|ifndef|else|endif|define|endef)\b/.test(line);
    if (isRule) {
      for (const name of left.trim().split(/\s+/)) {
        if (name === '.PHONY') continue;
        current = { name, line: i + 1, recipe: [] };
        targets.push(current);
      }
      const rest = line.slice(colon + 1).replace(/^:/, '');
      const semi = rest.indexOf(';');
      if (semi !== -1 && current) current.recipe.push({ text: rest.slice(semi + 1).trim(), line: i + 1 });
      continue;
    }
    current = undefined;
  }
  return targets;
}
