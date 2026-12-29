import { useState } from "react";

export type SampleKey = number | object;

export function appendSample(
  history: { key: SampleKey; values: number[] },
  key: SampleKey,
  value: number,
) {
  if (history.key === key) return history;
  return { key, values: [...history.values.slice(-59), value] };
}

// Local snapshots have stable identity. Remote snapshots may be re-sent
// several times before their source timestamp changes.
export function useSampleHistory(key: SampleKey, value: number) {
  const [history, setHistory] = useState({ key, values: [value] });
  const next = appendSample(history, key, value);
  if (next !== history) setHistory(next);
  return next.values;
}
