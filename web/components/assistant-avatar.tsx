"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const avatarPath = "/qayen-ai-nurse.png";
let transparentAvatarPromise: Promise<string> | undefined;

function getTransparentAvatar(): Promise<string> {
  if (!transparentAvatarPromise) {
    transparentAvatarPromise = new Promise((resolve, reject) => {
      const source = new window.Image();
      source.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = source.naturalWidth;
        canvas.height = source.naturalHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          reject(new Error("Could not create a canvas to process the assistant portrait."));
          return;
        }

        try {
          context.drawImage(source, 0, 0);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const { data } = image;
          const width = canvas.width;
          const height = canvas.height;
          const pixelCount = width * height;
          const transparent = new Uint8Array(pixelCount);
          const queue = new Int32Array(pixelCount);
          let head = 0;
          let tail = 0;

          const enqueueIfBackground = (pixel: number) => {
            if (transparent[pixel]) return;
            const offset = pixel * 4;
            const red = data[offset];
            const green = data[offset + 1];
            const blue = data[offset + 2];
            if (
              red < 239 ||
              green < 239 ||
              blue < 239 ||
              Math.max(red, green, blue) - Math.min(red, green, blue) > 22
            ) {
              return;
            }
            transparent[pixel] = 1;
            queue[tail] = pixel;
            tail += 1;
          };

          for (let x = 0; x < width; x += 1) {
            enqueueIfBackground(x);
            enqueueIfBackground((height - 1) * width + x);
          }
          for (let y = 0; y < height; y += 1) {
            enqueueIfBackground(y * width);
            enqueueIfBackground(y * width + width - 1);
          }

          while (head < tail) {
            const pixel = queue[head];
            head += 1;
            const x = pixel % width;
            const y = Math.floor(pixel / width);
            if (x > 0) enqueueIfBackground(pixel - 1);
            if (x + 1 < width) enqueueIfBackground(pixel + 1);
            if (y > 0) enqueueIfBackground(pixel - width);
            if (y + 1 < height) enqueueIfBackground(pixel + width);
          }

          for (let pixel = 0; pixel < pixelCount; pixel += 1) {
            const offset = pixel * 4;
            if (transparent[pixel]) {
              data[offset + 3] = 0;
              continue;
            }

            const red = data[offset];
            const green = data[offset + 1];
            const blue = data[offset + 2];
            const average = (red + green + blue) / 3;
            if (average < 218 || Math.max(red, green, blue) - Math.min(red, green, blue) > 32) continue;

            const x = pixel % width;
            const y = Math.floor(pixel / width);
            let touchesBackground = false;
            for (let dy = -1; dy <= 1 && !touchesBackground; dy += 1) {
              for (let dx = -1; dx <= 1; dx += 1) {
                const neighborX = x + dx;
                const neighborY = y + dy;
                if (
                  (dx !== 0 || dy !== 0) &&
                  neighborX >= 0 && neighborX < width &&
                  neighborY >= 0 && neighborY < height &&
                  transparent[neighborY * width + neighborX]
                ) {
                  touchesBackground = true;
                  break;
                }
              }
            }
            if (touchesBackground) {
              data[offset + 3] = Math.min(data[offset + 3], Math.max(0, (255 - average) * 12));
            }
          }

          context.putImageData(image, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch (error) {
          reject(error);
        }
      };
      source.onerror = () => reject(new Error(`Could not load assistant portrait: ${avatarPath}`));
      source.src = avatarPath;
    });
  }

  return transparentAvatarPromise;
}

export function AssistantAvatar({
  size,
  priority = false,
  className,
}: {
  size: number;
  priority?: boolean;
  className?: string;
}) {
  const [src, setSrc] = useState(avatarPath);

  useEffect(() => {
    let active = true;
    void getTransparentAvatar().then(
      (transparentSrc) => {
        if (active) setSrc(transparentSrc);
      },
      (error: unknown) => {
        console.error("Could not remove the assistant portrait background:", error);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      priority={priority}
      unoptimized
      className={className}
    />
  );
}
