import type { CSSProperties } from "react";
import { SHOT_H, SHOT_W, type Crop, type ShotName } from "../data/shots";

type ShotImageProps = {
  name: ShotName;
  alt: string;
  priority?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** The full screenshot with AVIF → WebP fallback. */
export function ShotImage({ name, alt, priority = false, className, style }: ShotImageProps) {
  return (
    <picture>
      <source srcSet={`/shots/${name}.avif`} type="image/avif" />
      <source srcSet={`/shots/${name}.webp`} type="image/webp" />
      <img
        className={className}
        style={style}
        src={`/shots/${name}.webp`}
        alt={alt}
        width={SHOT_W}
        height={SHOT_H}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

type ShotCropProps = {
  crop: Crop;
  alt: string;
  priority?: boolean;
  className?: string;
};

/**
 * Shows one region of a real screenshot. The image is scaled so the region fills the
 * frame exactly; the frame keeps the region's aspect ratio, so nothing is distorted.
 */
export function ShotCrop({ crop, alt, priority, className }: ShotCropProps) {
  const imageStyle: CSSProperties = {
    position: "absolute",
    width: `${(SHOT_W / crop.w) * 100}%`,
    maxWidth: "none",
    height: "auto",
    left: `${(-crop.x / crop.w) * 100}%`,
    top: `${(-crop.y / crop.h) * 100}%`,
  };

  return (
    <div
      className={["shot crop", className].filter(Boolean).join(" ")}
      style={{ aspectRatio: `${crop.w} / ${crop.h}` }}
    >
      <ShotImage name={crop.shot} alt={alt} priority={priority} style={imageStyle} />
    </div>
  );
}
