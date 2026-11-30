import Image from "next/image";
import { cn } from "@/lib/utils";

interface PethriLogoProps {
  variant?: "light" | "dark" | "image";
  size?: "sm" | "md" | "lg";
  className?: string;
  showWordmark?: boolean;
  eager?: boolean;
}

const logoSizes = {
  sm: "h-8 w-18",
  md: "h-11 w-25",
  lg: "h-14 w-32",
} as const;

export function PethriLogo({
  variant = "light",
  size = "md",
  className,
  showWordmark = true,
  eager = false,
}: PethriLogoProps) {
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden",
        variant !== "dark" && "bg-white",
        showWordmark
          ? logoSizes[size]
          : size === "sm"
            ? "h-8 w-8"
            : size === "md"
              ? "h-11 w-11"
              : "h-14 w-14",
        variant === "image" && "rounded-xl border border-[#E8EDF5] p-1",
        className
      )}
    >
      <Image
        src={
          showWordmark
            ? variant === "dark"
              ? "/images/pethri-official-logo-dark.png"
              : "/images/pethri-official-logo.png"
            : "/images/pethri-mark.png"
        }
        alt={showWordmark ? "Pethri.com" : "Pethri"}
        width={showWordmark ? 1002 : 280}
        height={showWordmark ? 458 : 450}
        sizes={showWordmark ? "(min-width: 1024px) 128px, 100px" : "32px"}
        loading={eager ? "eager" : undefined}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
