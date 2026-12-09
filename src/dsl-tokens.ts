export interface DslState {
  block: boolean;
  depth: number;
}
const keywords =
  /^(?:rule|startshape|minsize|maxiter|duration|fps|linerule|lightrule|camerarule|cameratarget|param|preset|import|material|vertex|moveto|lineto|slineto|blendto|ball|light|frame|close|cap|push|pop|reset|isosurface|function)\b/i;
export function scanDslToken(
  text: string,
  pos: number,
  state: DslState,
): { end: number; style: string | null } {
  const rest = text.slice(pos);
  if (state.block || rest.startsWith('/*')) {
    const end = text.indexOf('*/', pos + (state.block ? 0 : 2));
    state.block = end < 0;
    return { end: end < 0 ? text.length : end + 2, style: 'comment' };
  }
  if (rest.startsWith('//')) return { end: text.length, style: 'comment' };
  const token =
    /^(?:'(?:\\.|[^'\\])*'?|"(?:\\.|[^"\\])*"?|\s+|\$[\w]+|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[A-Za-z_][\w]*|.)/.exec(
      rest,
    )?.[0] ??
    rest[0] ??
    '';
  if (token === '{') state.depth++;
  if (token === '}') state.depth = Math.max(0, state.depth - 1);
  const style =
    token.startsWith('"') || token.startsWith("'")
      ? 'string'
      : token.startsWith('$')
        ? 'variableName'
        : /^[-+\d.]/.test(token)
          ? 'number'
          : keywords.test(token)
            ? 'keyword'
            : null;
  return { end: pos + token.length, style };
}
