interface ArchieLogoProps {
  variant?: "dark" | "paper";
  size?: number;
  logoDataUrl?: string;
  className?: string;
}

export function ArchieLogo({
  variant = "paper",
  size = 40,
  logoDataUrl,
  className = "",
}: ArchieLogoProps) {
  if (logoDataUrl) {
    return (
      <img
        src={logoDataUrl}
        alt="Issuer logo"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`object-contain shrink-0 ${className}`}
      />
    );
  }

  const letterColor = variant === "dark" ? "#F4F4F6" : "#18181B";
  const checkColor = "#F2AC34";

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Left leg, apex, and upper right leg of A */}
      <path
        d="M14 86 L44 14 L56 14 L68 42 L58 49 L50 30 L27 86 Z"
        fill={letterColor}
      />
      {/* Lower right leg separated cleanly where the checkmark crosses */}
      <path d="M65 63 L75 54 L86 86 L73 86 Z" fill={letterColor} />
      {/* Amber checkmark */}
      <path
        d="M37 62 L45 54 L53 63 L77 36 L85 44 L53 80 Z"
        fill={checkColor}
      />
    </svg>
  );
}
