type ShotProps = {
  name: "assistant" | "table-review" | "editor";
  alt: string;
  className?: string;
  priority?: boolean;
};

export function Shot({ name, alt, className, priority = false }: ShotProps) {
  return (
    <picture>
      <source srcSet={`/shots/${name}.avif`} type="image/avif" />
      <source srcSet={`/shots/${name}.webp`} type="image/webp" />
      <img
        className={className}
        src={`/shots/${name}.webp`}
        alt={alt}
        width={1600}
        height={1000}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    </picture>
  );
}
