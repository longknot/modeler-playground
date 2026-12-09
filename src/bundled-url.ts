/** Resolve a bundled public asset within the application's deployment base. */
export function bundledURL(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}
