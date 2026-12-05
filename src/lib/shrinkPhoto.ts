import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { keepPhotoData } from './photoData';

/**
 * The longest side a receipt photo is sent at. The reader scales a photo down before reading it
 * anyway (OpenAI fits it inside 2048), and Vercel refuses an upload over 4.5 MB, which a full-size
 * iPhone photo often is: the upload was cut off and the phone said "Can't reach Damage" (5 Dec).
 */
const LONG_SIDE = 2000;

/** Never opened bigger than this, so a 48 MP photo can't run the phone out of memory. */
const OPEN_AT_MOST = 4096;

/**
 * A receipt photo made small enough to send, from the camera or the gallery: at most 2000 on its
 * longest side, saved as a JPEG at 70% (about half a megabyte; an iPhone's HEIC comes out a JPEG,
 * which the reader takes). Its bytes come back too and are kept for sending (`lib/photoData`).
 * If anything goes wrong, the photo goes as it was. The web build sends
 * its photo as it is.
 */
export async function shrinkPhoto(uri: string): Promise<string> {
  if (Platform.OS === 'web') return uri;
  try {
    const ctx = ImageManipulator.manipulate(uri, {
      maxWidth: OPEN_AT_MOST,
      maxHeight: OPEN_AT_MOST,
    });
    let image = await ctx.renderAsync();
    if (Math.max(image.width, image.height) > LONG_SIDE) {
      ctx.resize(image.width >= image.height ? { width: LONG_SIDE } : { height: LONG_SIDE });
      image = await ctx.renderAsync();
    }
    const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (saved.base64) keepPhotoData(saved.uri, saved.base64);
    return saved.uri;
  } catch (e) {
    // Shows in the Expo window while testing; the photo then goes as it was.
    if (__DEV__) console.warn('Could not shrink the photo:', e);
    return uri;
  }
}
