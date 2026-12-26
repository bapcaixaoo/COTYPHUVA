import type { EmoteKey } from '../../shared/protocol';

export type KenneyEmoteFile =
  | 'emote_faceHappy'
  | 'emote_laugh'
  | 'emote_heart'
  | 'emote_hearts'
  | 'emote_star'
  | 'emote_stars'
  | 'emote_cash'
  | 'emote_drop'
  | 'emote_drops'
  | 'emote_faceSad'
  | 'emote_faceAngry'
  | 'emote_anger'
  | 'emote_exclamation'
  | 'emote_exclamations'
  | 'emote_alert'
  | 'emote_question'
  | 'emote_idea'
  | 'emote_music';

export function emoteUrl(name: string): string {
  return `/assets/kenney/emotes/${name}.png`;
}

export const EMOTE_TO_KENNEY: Record<EmoteKey, { file: KenneyEmoteFile; label: string }> = {
  grinning_face: { file: 'emote_faceHappy', label: 'Vui quá!' },
  face_with_tears_of_joy: { file: 'emote_laugh', label: 'Cười lớn' },
  fire: { file: 'emote_stars', label: 'Cháy quá!' },
  thumbs_up: { file: 'emote_star', label: 'Đỉnh!' },
  clapping_hands: { file: 'emote_music', label: 'Chill quá' },
  loudly_crying_face: { file: 'emote_faceSad', label: 'Đau ví quá' },
  face_screaming_in_fear: { file: 'emote_drops', label: 'Toát mồ hôi' },
  smiling_face_with_sunglasses: { file: 'emote_cash', label: 'Tỷ phú đây' },
  smiling_face_with_horns: { file: 'emote_anger', label: 'Coi chừng nhé' },
  thinking_face: { file: 'emote_question', label: 'Hmm...' },
  party_popper: { file: 'emote_hearts', label: 'Ăn mừng!' },
  red_heart: { file: 'emote_heart', label: 'Thả tim' },
};

export const QUICK_REACT_EMOTES: { key: EmoteKey; file: KenneyEmoteFile; title: string }[] = [
  { key: 'face_with_tears_of_joy', file: 'emote_laugh', title: 'Cười lớn' },
  { key: 'face_screaming_in_fear', file: 'emote_drops', title: 'Toát mồ hôi' },
  { key: 'smiling_face_with_sunglasses', file: 'emote_cash', title: 'Tỷ phú đây' },
  { key: 'fire', file: 'emote_stars', title: 'Cháy quá!' },
  { key: 'loudly_crying_face', file: 'emote_faceSad', title: 'Đau ví quá' },
  { key: 'red_heart', file: 'emote_heart', title: 'Thả tim' },
];

export function resolveEmoteUrl(keyOrKenney: string): string {
  if (keyOrKenney.startsWith('emote_')) {
    return emoteUrl(keyOrKenney);
  }
  const mapped = EMOTE_TO_KENNEY[keyOrKenney as EmoteKey];
  if (mapped) return emoteUrl(mapped.file);
  return emoteUrl('emote_faceHappy');
}
