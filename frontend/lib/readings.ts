export function readingAge(now: number, updated?: number) {
  return {
    seconds: updated ? Math.max(0, Math.floor((now - updated) / 1000)) : null,
  };
}
