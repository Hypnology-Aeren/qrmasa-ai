import { Platform } from 'react-native';

export interface GalleryPickResult {
  uri: string | null;
  cancelled?: boolean;
  error?: string;
}

const MAX_WEB_IMAGE_DIM = 900;

async function pickImageOnWeb(): Promise<GalleryPickResult> {
  if (typeof document === 'undefined') {
    return { uri: null, error: 'Tarayıcı dosya seçici kullanılamıyor.' };
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    input.addEventListener('cancel', () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ uri: null, cancelled: true });
    });

    input.addEventListener('change', () => {
      if (settled) return;
      settled = true;
      const file = input.files && input.files[0];
      if (!file) {
        cleanup();
        resolve({ uri: null, cancelled: true });
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => {
        cleanup();
        resolve({ uri: null, error: 'Seçilen fotoğraf okunamadı.' });
      };
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl) {
          cleanup();
          resolve({ uri: null, error: 'Fotoğraf verisi alınamadı.' });
          return;
        }

        const img = new window.Image();
        img.onerror = () => {
          cleanup();
          resolve({ uri: rawDataUrl });
        };
        img.onload = () => {
          try {
            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;
            if (width > MAX_WEB_IMAGE_DIM || height > MAX_WEB_IMAGE_DIM) {
              const ratio = Math.min(MAX_WEB_IMAGE_DIM / width, MAX_WEB_IMAGE_DIM / height);
              width = Math.max(1, Math.round(width * ratio));
              height = Math.max(1, Math.round(height * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              cleanup();
              resolve({ uri: rawDataUrl });
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.78);
            cleanup();
            resolve({ uri: compressed });
          } catch {
            cleanup();
            resolve({ uri: rawDataUrl });
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });

    input.click();
  });
}

export async function pickProductImageFromGallery(): Promise<GalleryPickResult> {
  if (Platform.OS === 'web') {
    return pickImageOnWeb();
  }

  try {
    const ImagePicker = await import('expo-image-picker');
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return {
        uri: null,
        error: 'Galeriden fotoğraf seçmek için medya kitaplığı izni vermeniz gerekiyor.',
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.65,
      base64: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { uri: null, cancelled: true };
    }

    const asset = result.assets[0];
    if (asset.base64) {
      const mimeType = asset.mimeType || 'image/jpeg';
      return { uri: `data:${mimeType};base64,${asset.base64}` };
    }

    return { uri: asset.uri || null };
  } catch (err: any) {
    return {
      uri: null,
      error: err?.message || 'Galeri açılamadı. Lütfen tekrar deneyin.',
    };
  }
}
