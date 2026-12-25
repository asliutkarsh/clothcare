/** The headlines of a version from CHANGELOG.md, for the update notice in the Android app: the bold start of each point, or its first sentence. */
export function headlines(log, version, most = 5) {
  const from = log.indexOf(`## [${version}]`);
  if (from < 0) return [];
  const part = log.slice(from).split(/\n(?=## \[|\[)/)[0];
  return part.split('\n').filter((l) => l.startsWith('- ')).map((l) => {
    const t = l.slice(2), bold = /^\*\*(.+?)\*\*/.exec(t)?.[1];
    return (bold ?? t.split(/(?<=[.!?]) /)[0].replace(/\*\*|`/g, '')).replace(/[.,:]$/, '');
  }).filter((t) => t.length <= 110).slice(0, most);
}
