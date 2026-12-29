import { lengthScale, type Snapshot } from './engine';

/** A number with at most `digits` decimals, without trailing zeros. */
export function formatNumber(value: number, digits = 0): string {
  return String(Number(value.toFixed(digits))).replace('-', '−');
}

/** For example: Closest to /ɪ/ (as in “hid”) and /e/ (as in “hayed”) */
export function closestVowelText(s: Snapshot): string {
  const names = s.closestVowels.map((v) => `/${v.ipa}/ (as in “${v.word}”)`);
  return names.length > 1 ? `About equally close to ${names.join(' and ')}` : `Closest to ${names[0]}`;
}

/** Everything the panels show, in words. */
export function summaryText(s: Snapshot): string {
  const [f1, f2, f3] = s.formants.map((hz) => formatNumber(hz));
  return `F0 ${formatNumber(s.settings.f0Hz)} Hz. F1 ${f1} Hz, F2 ${f2} Hz, F3 ${f3} Hz. ${closestVowelText(s)}.`;
}

/** The frequency on the vowel chart of a reference vowel's formant at the current vocal tract length. */
export function atLength(refHz: number, s: Snapshot): number {
  return refHz * lengthScale(s.settings.tractLengthCm);
}
