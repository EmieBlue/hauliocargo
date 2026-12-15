"use client";

import { useState, type FormEvent } from "react";
import { Checkbox } from "@/components/auth/Checkbox";
import { TextField } from "@/components/auth/TextField";
import { Button } from "@/components/ui/Button";
import { PENDING_CUSTOMER_PROFILE_KEY } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/site";
import { useTheme } from "@/lib/useTheme";

type Fields = {
  firstName: string;
  lastName: string;
  phone: string;
  city: string;
  area: string;
};

const EMPTY: Fields = {
  firstName: "",
  lastName: "",
  phone: "",
  city: "",
  area: "",
};

/**
 * Collects everything about a customer account except the credentials
 * themselves — email/password now belong to Clerk's `<SignUp>` on
 * `/register/account`, which this form hands off to next. `profiles` can't
 * be written yet (no session exists until that step grants one), so these
 * fields are stashed in `sessionStorage` for `/register/complete` to read
 * back once it does.
 */
export function CustomerRegisterForm({ onSubmitted }: { onSubmitted: () => void }) {
  const [theme] = useTheme();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [agreed, setAgreed] = useState(false);

  function set<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    sessionStorage.setItem(PENDING_CUSTOMER_PROFILE_KEY, JSON.stringify(fields));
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
        <TextField
          label="Phone Number"
          type="tel"
          required
          autoComplete="tel"
          value={fields.phone}
          onChange={(e) => set("phone", e.target.value)}
        />
      </FormSection>

      <FormSection title="Location">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="City"
            required
            autoComplete="address-level2"
            value={fields.city}
            onChange={(e) => set("city", e.target.value)}
          />
          <TextField
            label="Area / Location"
            required
            value={fields.area}
            onChange={(e) => set("area", e.target.value)}
          />
        </div>
      </FormSection>

      <Checkbox checked={agreed} onChange={setAgreed} required>
        I agree to the{" "}
        <a href={ROUTES.terms} className="text-brand hover:underline">
          Terms &amp; Conditions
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
