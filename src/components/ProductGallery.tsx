import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProductGallery({
  images,
  name,
  compact = false,
}: {
  images: readonly string[];
  name: string;
  compact?: boolean;
}) {
  const photos = images.filter(Boolean);
  const [active, setActive] = useState(0);
  const current = Math.min(active, Math.max(0, photos.length - 1));

  useEffect(() => setActive(0), [name, images.length]);

  if (!photos.length) return null;

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-md bg-secondary">
        <img
          src={photos[current]}
          alt={`${name}, photo ${current + 1} of ${photos.length}`}
          width={1024}
          height={1024}
          loading="lazy"
          className={`w-full object-cover no-select ${compact ? "aspect-square" : "aspect-[4/3]"}`}
        />
        {photos.length > 1 ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setActive((currentIndex) => (currentIndex - 1 + photos.length) % photos.length)}
              aria-label={`Previous photo of ${name}`}
              className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/90"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setActive((currentIndex) => (currentIndex + 1) % photos.length)}
              aria-label={`Next photo of ${name}`}
              className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/90"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label={`${name} photos`}>
          {photos.map((src, index) => (
            <button
              key={`${index}-${src.slice(0, 24)}`}
              type="button"
              aria-label={`Show photo ${index + 1} of ${name}`}
              aria-pressed={current === index}
              onClick={() => setActive(index)}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 ${current === index ? "border-gold-deep" : "border-border"}`}
            >
              <img src={src} alt="" className="h-full w-full object-cover no-select" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}