import { BUILTIN_IMAGES } from "./images";
import { getUpload } from "./storage";

export type ImageSource = { key: string; src: string; width: number; height: number; title: string; revoke?: () => void };

export const PIECE_OPTIONS = [12, 24, 48, 70, 100, 150, 200, 300];

export function builtinTitle(id: number) {
  return `Rasm №${id}`;
}

export async function resolveSource(key: string): Promise<ImageSource | null> {
  if (key.startsWith("b:")) {
    const id = Number(key.slice(2));
    const im = BUILTIN_IMAGES.find((x) => x.id === id);
    if (!im) return null;
    return { key, src: im.src, width: im.width, height: im.height, title: builtinTitle(id) };
  }
  if (key.startsWith("u:")) {
    const up = await getUpload(key.slice(2));
    if (!up) return null;
    const src = URL.createObjectURL(up.blob);
    return { key, src, width: up.width, height: up.height, title: up.name, revoke: () => URL.revokeObjectURL(src) };
  }
  return null;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
