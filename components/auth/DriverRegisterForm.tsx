"use client";

import { useState, type FormEvent } from "react";
import { Checkbox } from "@/components/auth/Checkbox";
import { TextField } from "@/components/auth/TextField";
import { Button } from "@/components/ui/Button";
import { PENDING_DRIVER_PROFILE_KEY } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/site";
import { useTheme } from "@/lib/useTheme";

type Fields = {
  firstName: string;
  lastName: string;
  phone: string;
  dateOfBirth: string;
  licenseNumber: string;
  vehicleType: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleRegistrationNo: string;
  vehicleCapacity: string;
  vehicleColor: string;
};

const EMPTY: Fields = {
  firstName: "",
  lastName: "",
  phone: "",
  dateOfBirth: "",
  licenseNumber: "",
  vehicleType: "",
  vehicleMake: "",
  vehicleModel: "",
  vehicleYear: "",
  vehicleRegistrationNo: "",
  vehicleCapacity: "",
  vehicleColor: "",
};

/**
 * Same role as `CustomerRegisterForm` for the driver path — collects
 * everything except the credentials, which now belong to Clerk's `<SignUp>`
 * on `/register/account`. Stashed in `sessionStorage` for
 * `/register/complete` to read back and write once a session exists.
 */
export function DriverRegisterForm({ onSubmitted }: { onSubmitted: () => void }) {
  const [theme] = useTheme();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [agreed, setAgreed] = useState(false);

  function set<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    sessionStorage.setItem(PENDING_DRIVER_PROFILE_KEY, JSON.stringify(fields));
    onSubmitted();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      <FormSection title="Personal Information">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="First Name"
            required
            autoComplete="given-name"
            value={fields.firstName}
            onChange={(e) => set("firstName", e.target.value)}
          />
          <TextField
            label="Last Name"
            required
            autoComplete="family-name"
            value={fields.lastName}
            onChange={(e) => set("lastName", e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Phone Number"
            type="tel"
            required
            autoComplete="tel"
            value={fields.phone}
            onChange={(e) => set("phone", e.target.value)}
          />
          <TextField
            label="Date of Birth"
            type="date"
            autoComplete="bday"
            hint="Where required for verification"
            value={fields.dateOfBirth}
            onChange={(e) => set("dateOfBirth", e.target.value)}
          />
        </div>
      </FormSection>

      <FormSection title="Driver Information">
        <TextField
          label="Driver's Licence Number"
          required
          value={fields.licenseNumber}
          onChange={(e) => set("licenseNumber", e.target.value)}
        />
      </FormSection>

      <FormSection title="Vehicle Information">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Vehicle Type"
            required
            placeholder="e.g. Pickup, Small Truck"
            value={fields.vehicleType}
            onChange={(e) => set("vehicleType", e.target.value)}
          />
          <TextField
            label="Vehicle Make"
            required
            value={fields.vehicleMake}
            onChange={(e) => set("vehicleMake", e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Vehicle Model"
            required
            value={fields.vehicleModel}
            onChange={(e) => set("vehicleModel", e.target.value)}
          />
          <TextField
            label="Vehicle Year"
            type="number"
            required
            inputMode="numeric"
            value={fields.vehicleYear}
            onChange={(e) => set("vehicleYear", e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Vehicle Registration Number"
            required
            value={fields.vehicleRegistrationNo}
            onChange={(e) => set("vehicleRegistrationNo", e.target.value)}
          />
          <TextField
            label="Vehicle Capacity"
            required
            placeholder="e.g. 1.5 tonnes"
            value={fields.vehicleCapacity}
            onChange={(e) => set("vehicleCapacity", e.target.value)}
          />
        </div>
        <TextField
          label="Vehicle Color"
          required
          placeholder="e.g. Silver"
          value={fields.vehicleColor}
          onChange={(e) => set("vehicleColor", e.target.value)}
        />
      </FormSection>

      <p className="text-[0.8rem] text-muted">
        You&rsquo;ll create your login and upload your licence and vehicle registration documents
        right after this.
      </p>

      <Checkbox checked={agreed} onChange={setAgreed} required>
        I agree to the{" "}
        <a href={ROUTES.terms} className="text-brand hover:underline">
          Driver Terms &amp; Conditions
        </a>{" "}
        and{" "}
        <a href={ROUTES.privacy} className="text-brand hover:underline">
          Privacy Policy
        </a>
      </Checkbox>

      <Button
        type="submit"
        variant="primary"
        className={cn("w-full", theme === "light" && "!text-white")}
        disabled={!agreed}
      >
        Continue
      </Button>
    </form>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-[0.78rem] font-bold tracking-[0.1em] text-brand uppercase">
        {title}
      </h2>
      {children}
    </div>
  );
}
