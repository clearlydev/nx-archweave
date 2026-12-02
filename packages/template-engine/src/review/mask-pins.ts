/** A workflow with each pin's SHA and version comment replaced by placeholders, for snapshots:
 * the pins come from pinned-actions.yml and change with every Dependabot update, while the
 * snapshot keeps the workflow's shape. action-pins.spec.ts checks the pins themselves. */
export function maskPins(yaml: string): string {
  return yaml.replace(/@[0-9a-f]{40} # \S+/g, '@<pinned-sha> # <pinned-version>');
}
