"use client";

import { useAuth } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { FileUploadField } from "@/components/auth/FileUploadField";
import { Button } from "@/components/ui/Button";
import { PENDING_CUSTOMER_PROFILE_KEY, PENDING_DRIVER_PROFILE_KEY, uploadDriverDocument } from "@/lib/auth";

type DocumentKind = "license" | "vehicle-registration" | "insurance" | "vehicle-photo";
type Stage = "working" | "error" | "documents" | "submitted";

/**
 * Lands here after Clerk's `<SignUp>` completes. Writes the `profiles` (+
 * `driver_applications`) row via `/api/profile/complete` — the fields
 * `CustomerRegisterForm`/`DriverRegisterForm` stashed in `sessionStorage`,
 * since they couldn't be written any earlier (no session existed yet).
 * Drivers continue to a document-upload stage, same as the old `/verify`
 * page's driver path; customers go straight to `/post-auth`.
 */
export default function RegisterCompletePage() {
  const { userId } = useAuth();
  const [stage, setStage] = useState<Stage>("working");
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  const [documents, setDocuments] = useState<Partial<Record<DocumentKind, File>>>({});
  const [docSubmitting, setDocSubmitting] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [uploadWarning, setUploadWarning] = useState(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void completeProfile();
  }, []);

  async function completeProfile() {
    setStage("working");
    setError(null);

    const driverRaw = sessionStorage.getItem(PENDING_DRIVER_PROFILE_KEY);
    const customerRaw = sessionStorage.getItem(PENDING_CUSTOMER_PROFILE_KEY);

    if (!driverRaw && !customerRaw) {
      // Nothing to complete (e.g. a stale reload, or a profile that was
      // already written) — best effort, let /post-auth figure out where
      // this visitor actually belongs rather than stranding them here.
      window.location.assign("/post-auth");
      return;
    }

    const body = driverRaw
      ? { role: "driver", fields: JSON.parse(driverRaw) }
      : { role: "customer", fields: JSON.parse(customerRaw as string) };

    const res = await fetch("/api/profile/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await res.json();

    if (!result.ok) {
      setError(result.message);
      setStage("error");
      return;
    }

    if (driverRaw) {
      sessionStorage.removeItem(PENDING_DRIVER_PROFILE_KEY);
      setStage("documents");
      return;
    }

    sessionStorage.removeItem(PENDING_CUSTOMER_PROFILE_KEY);
    window.location.assign("/post-auth");
  }

  function setDocument(kind: DocumentKind, file: File | null) {
    setDocuments((prev) => ({ ...prev, [kind]: file ?? undefined }));
  }

  async function handleDocumentsSubmit() {
    if (docSubmitting || !userId) return;
    setDocError(null);

    if (!documents.license) {
      setDocError("Please upload a photo of your driver's licence.");
      return;
    }
    if (!documents["vehicle-registration"]) {
      setDocError("Please upload your vehicle registration document.");
      return;
    }

    setDocSubmitting(true);
    // An upload failing here shouldn't strand the applicant believing
    // nothing happened — the account and application already exist.
    let warning = false;
    for (const [kind, file] of Object.entries(documents) as [DocumentKind, File][]) {
      const uploadResult = await uploadDriverDocument(userId, kind, file);
      if (!uploadResult.ok) warning = true;
    }
    setDocSubmitting(false);
    setUploadWarning(warning);
    setStage("submitted");
  }

  if (stage === "error") {
    return (
      <AuthShell eyebrow="Registration" title="Almost There" backHref="/sign-in">
        <div className="flex flex-col gap-6">
          <p className="text-[0.95rem] leading-relaxed text-muted">
            Your account was created, but we couldn&rsquo;t finish setting it up.
          </p>
          {error ? <ErrorBanner message={error} /> : null}
          <Button type="button" variant="primary" className="w-full" onClick={completeProfile}>
            Try Again
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (stage === "documents") {
    return (
      <AuthShell
        eyebrow="Driver Registration"
        title="Upload Your Documents"
        subtitle="Last step before your application goes to review."
      >
        <div className="flex flex-col gap-5">
          <FileUploadField label="Driver's Licence" required onFileSelected={(file) => setDocument("license", file)} />
          <FileUploadField
            label="Vehicle Registration Document"
            required
            onFileSelected={(file) => setDocument("vehicle-registration", file)}
          />
          <FileUploadField label="Insurance Documentation" onFileSelected={(file) => setDocument("insurance", file)} />
          <FileUploadField label="Vehicle Photos" onFileSelected={(file) => setDocument("vehicle-photo", file)} />

          {docError ? <ErrorBanner message={docError} /> : null}

          <Button
            type="button"
            variant="primary"
            className="w-full"
            disabled={docSubmitting}
            onClick={handleDocumentsSubmit}
          >
            {docSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Uploading
              </>
            ) : (
              "Continue"
            )}
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (stage === "submitted") {
    return (
      <AuthShell title="Application Submitted">
        <div className="flex flex-col gap-6">
          <p className="text-[0.95rem] leading-relaxed text-muted">
            {uploadWarning
              ? "Thank you for registering with HaulioCargo. Your application is being reviewed, but one or more documents didn't upload — please contact support so we can get them another way."
              : "Thank you for registering with HaulioCargo. Your driver application is being reviewed. We'll notify you when verification is complete."}
          </p>
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => window.location.assign("/post-auth")}
          >
            Go to Dashboard
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell eyebrow="Registration" title="Setting Up Your Account">
      <div className="flex items-center gap-3 text-muted">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        <p>Just a moment&hellip;</p>
      </div>
    </AuthShell>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-xl border border-brand/25 bg-brand/[0.06] px-4 py-3 text-[0.85rem] text-brand">
      {message}
    </p>
  );
}
