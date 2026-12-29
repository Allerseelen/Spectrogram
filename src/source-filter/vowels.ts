import { hzToScale } from '../render/frequencyScales';

export interface ReferenceVowel {
  readonly ipa: string;
  readonly word: string;
  readonly f1Hz: number;
  readonly f2Hz: number;
}

/**
 * Average formant frequencies at the reference vocal tract length (17.5 cm).
 *
 * Source: Nationwide Speech Project vowels (Clopper, Pisoni, & de Jong, 2005,
 * JASA 118:1661, doi 10.1121/1.2000774): 24 men and 24 women, ages 18 to 25,
 * from six regions of the United States. Calculated from the public data
 * (github.com/kleinschmidt/nspvowels, MIT license): each speaker's formant
 * frequencies were multiplied by one factor, so that their geometric mean
 * equals the men's average, and then averaged across speakers.
 */
export const REFERENCE_VOWELS: readonly ReferenceVowel[] = [
  { ipa: 'i', word: 'heed', f1Hz: 282, f2Hz: 2296 },
  { ipa: 'ɪ', word: 'hid', f1Hz: 419, f2Hz: 1900 },
  { ipa: 'e', word: 'hayed', f1Hz: 403, f2Hz: 2092 },
  { ipa: 'ɛ', word: 'head', f1Hz: 591, f2Hz: 1728 },
  { ipa: 'æ', word: 'had', f1Hz: 707, f2Hz: 1696 },
  { ipa: 'ɑ', word: 'hod', f1Hz: 721, f2Hz: 1140 },
  { ipa: 'ɔ', word: 'hawed', f1Hz: 645, f2Hz: 1055 },
  { ipa: 'o', word: 'hoed', f1Hz: 454, f2Hz: 1051 },
  { ipa: 'ʊ', word: 'hood', f1Hz: 459, f2Hz: 1230 },
  { ipa: 'u', word: 'who’d', f1Hz: 329, f2Hz: 1171 },
  { ipa: 'ʌ', word: 'hud', f1Hz: 591, f2Hz: 1273 },
];

/** Two vowels are both reported when their distances differ by less than this (Bark). */
export const SIMILAR_DISTANCE_BARK = 0.25;

/**
 * The reference vowel closest to F1 and F2 (values at the reference length),
 * or the closest two, nearest first, when they are about equally close.
 */
export function closestVowels(f1RefHz: number, f2RefHz: number): ReferenceVowel[] {
  const bark = (hz: number) => hzToScale('bark', hz);
  const [first, second] = REFERENCE_VOWELS
    .map((vowel) => ({
      vowel,
      distance: Math.hypot(bark(f1RefHz) - bark(vowel.f1Hz), bark(f2RefHz) - bark(vowel.f2Hz)),
    }))
    .sort((a, b) => a.distance - b.distance);
  return second.distance - first.distance < SIMILAR_DISTANCE_BARK ? [first.vowel, second.vowel] : [first.vowel];
}
