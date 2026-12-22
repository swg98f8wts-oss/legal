import logoSrc from "@/assets/logo.png";

export interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 28,
  showWordmark = true,
  className = "",
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none ${className}`.trim()}
    >
      <img
        src={logoSrc}
        alt="Legal"
        width={size}
        height={size}
        className="brand-logo-img shrink-0 object-contain"
        draggable={false}
      />
      {showWordmark && (
        <span
          className="text-[21px] leading-none font-normal tracking-[-0.012em]"
          style={{
            fontFamily: "var(--font-display)",
            color: "var(--text-primary)",
          }}
        >
          Legal
        </span>
      )}
    </span>
  );
}
