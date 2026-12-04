import { Truck } from "lucide-react";
import Image from "next/image";

/**
 * Photo for the demo: files under /images are optimised and lazy-loaded by next/image; photos taken in the app
 * (data: URLs) and SVG placeholders are shown as they are, because there is nothing to optimise.
 * Size and crop come from className; width/height only give the browser the aspect ratio, `sizes` the display width.
 */
export function Photo({ src, alt, className, sizes = "(min-width: 1024px) 25vw, 50vw", priority = false, width = 800, height = 600 }: { src: string; alt: string; className?: string; sizes?: string; priority?: boolean; width?: number; height?: number }) {
  return <Image src={src} alt={alt} width={width} height={height} sizes={sizes} priority={priority} unoptimized={!src.startsWith("/")} className={className} />;
}

/** Trailer cover thumbnail; a trailer without a photo keeps a neutral placeholder. */
export function TrailerCover({ src, alt, className = "h-10 w-14", priority = false }: { src?: string; alt: string; className?: string; priority?: boolean }) {
  if (!src)
    return (
      <span aria-hidden className={`grid shrink-0 place-items-center rounded-lg border bg-panel text-muted ${className}`}>
        <Truck size={18} />
      </span>
    );
  return <Photo src={src} alt={alt} width={160} height={120} sizes="80px" priority={priority} className={`shrink-0 rounded-lg border object-cover ${className}`} />;
}
