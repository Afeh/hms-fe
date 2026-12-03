import { fetchObjectUrl } from "./client";

import type { Patient } from "@/types/api";

type PhotoPatient = Pick<Patient, "_id" | "photo_updated_at">;

/**
 * Patient photos are streamed from an authenticated endpoint, so they cannot be used
 * as an `<img src>` directly. Each version of a photo is fetched once and kept as an
 * object URL for the rest of the session; the key includes `photo_updated_at`, so a
 * replaced photo naturally gets a fresh request.
 */
const objectUrls = new Map<string, Promise<string | null>>();

/** Resolve a patient's photo to an object URL, or `null` when it cannot be read. */
export function patientPhotoUrl(patient: PhotoPatient): Promise<string | null> {
  const key = `${patient._id}:${patient.photo_updated_at ?? ""}`;
  const cached = objectUrls.get(key);
  if (cached) return cached;

  const request = fetchObjectUrl(`/patients/${patient._id}/photo`).catch(() => {
    // Drop the failure so a later render can try again (offline, expired session).
    objectUrls.delete(key);
    return null;
  });
  objectUrls.set(key, request);
  return request;
}
