export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
}

/** Project names can be paths; people know them by the last part. */
export function shortName(project: string): string {
  return project.split("/").pop() || project;
}
