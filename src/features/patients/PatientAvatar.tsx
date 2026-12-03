import * as React from "react";

import { Avatar } from "@/components/ui/avatar";
import { patientPhotoUrl } from "@/lib/api/patientPhoto";
import { cn } from "@/lib/utils";
import type { Patient } from "@/types/api";

const SIZES = {
  xs: "h-6 w-6",
  sm: "h-8 w-8",
  md: "h-10 w-10",
  lg: "h-14 w-14",
} as const;

type PhotoPatient = Pick<Patient, "_id" | "display_name" | "has_photo" | "photo_updated_at">;

/** A patient's registration photo, falling back to initials when absent or unreadable. */
export function PatientAvatar({
  patient,
  size = "md",
  ring = false,
  className,
}: {
  patient: PhotoPatient;
  size?: keyof typeof SIZES;
  ring?: boolean;
  className?: string;
}) {
  const { _id, display_name, has_photo, photo_updated_at } = patient;
  const [src, setSrc] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!has_photo) {
      setSrc(null);
      return;
    }
    let current = true;
    setSrc(null);
    void patientPhotoUrl({ _id, photo_updated_at }).then((url) => {
      if (current) setSrc(url);
    });
    return () => {
      current = false;
    };
  }, [_id, has_photo, photo_updated_at]);

  if (!has_photo || !src) {
    return (
      <Avatar
        name={display_name}
        seed={_id}
        size={size}
        ring={ring}
        className={className}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      decoding="async"
      className={cn(
        "inline-block shrink-0 select-none rounded-pill border border-line bg-surface-2 object-cover",
        SIZES[size],
        ring && "ring-2 ring-brand-500/60 ring-offset-2 ring-offset-surface",
        className,
      )}
    />
  );
}
