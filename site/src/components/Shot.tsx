type ShotProps = {
  name: "assistant" | "table-review" | "editor";
  alt: string;
  className?: string;
};

export function Shot({ name, alt, className }: ShotProps) {
  return (
    <picture>
      <source srcSet={`/shots/${name}.avif`} type="image/avif" />
      <source srcSet={`/shots/${name}.webp`} type="image/webp" />
      <img className={className} src={`/shots/${name}.webp`} alt={alt} width={1600} height={1000} />
    </picture>
  );
}
