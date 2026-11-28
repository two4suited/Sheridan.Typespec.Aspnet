export function checkRelease(release: {
  tag: string;
  version: string;
  notes: string | undefined;
}): string[];
