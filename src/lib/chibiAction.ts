export const CHIBI_ACTIONS = [
  "jump", "spin", "shake", "wobble", "flip", "salute",
  "wave", "fan", "pop", "talk", "sleep",
] as const;

export type Action = (typeof CHIBI_ACTIONS)[number];

export function pickAction(prev: Action | null, r: number, exclude: readonly Action[] = []): Action {
  const choices = CHIBI_ACTIONS.filter(a => a !== prev && !exclude.includes(a));
  return choices[Math.floor(r * choices.length)];
}
