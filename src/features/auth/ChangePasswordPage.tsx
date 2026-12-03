import * as React from "react";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Field, FormError, Input } from "@/components/ui/input";
import { PageHeader } from "@/features/shell/AppShell";
import { messageOf } from "@/lib/api/client";
import { useSession } from "@/lib/auth/SessionProvider";

const MIN_LENGTH = 12;

const schema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z
      .string()
      .min(MIN_LENGTH, `Use at least ${MIN_LENGTH} characters`)
      .max(128, "Use at most 128 characters"),
    confirm: z.string().min(1, "Repeat the new password"),
  })
  .refine((values) => values.next === values.confirm, {
    path: ["confirm"],
    message: "The passwords do not match",
  })
  .refine((values) => values.next !== values.current, {
    path: ["next"],
    message: "Choose a password different from your current one",
  });
type ChangePasswordValues = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const { changePassword } = useSession();
  const navigate = useNavigate();
  const [serverError, setServerError] = React.useState<string | null>(null);

  React.useEffect(() => {
    document.title = "Change password · HMS";
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { current: "", next: "", confirm: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await changePassword(values.current, values.next);
      // Every session was revoked, so send the user back to sign in again.
      navigate("/login?changed=1", { replace: true });
    } catch (error) {
      setServerError(messageOf(error, "We could not change your password. Please try again."));
    }
  });

  return (
    <div className="mx-auto w-full max-w-[560px]">
      <PageHeader
        title="Change password"
        subtitle="Choose a password only you know. You will sign in again on every device."
        back={{ to: "/dashboard", label: "Back to dashboard" }}
      />

      <Card>
        <CardBody className="pt-5">
          <form
            onSubmit={onSubmit}
            noValidate
            className="space-y-4"
            aria-describedby={serverError ? "change-password-error" : undefined}
          >
            <div id="change-password-error">
              <FormError message={serverError} />
            </div>

            <PasswordField
              id="current-password"
              label="Current password"
              autoComplete="current-password"
              error={errors.current?.message}
              registration={register("current")}
            />

            <PasswordField
              id="new-password"
              label="New password"
              autoComplete="new-password"
              hint={`min ${MIN_LENGTH}`}
              help={`Use at least ${MIN_LENGTH} characters.`}
              error={errors.next?.message}
              registration={register("next")}
            />

            <PasswordField
              id="confirm-password"
              label="Confirm new password"
              autoComplete="new-password"
              error={errors.confirm?.message}
              registration={register("confirm")}
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="submit"
                loading={isSubmitting}
                leadingIcon={<KeyRound className="h-4 w-4" />}
              >
                {isSubmitting ? "Changing…" : "Change password"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => navigate("/dashboard")}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

function PasswordField({
  id,
  label,
  autoComplete,
  hint,
  help,
  error,
  registration,
}: {
  id: string;
  label: string;
  autoComplete: string;
  hint?: string;
  help?: string;
  error?: string;
  registration: UseFormRegisterReturn;
}) {
  const [visible, setVisible] = React.useState(false);

  return (
    <Field label={label} htmlFor={id} hint={hint} help={help} error={error} required>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          className="pr-11"
          aria-invalid={Boolean(error)}
          {...registration}
        />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-faint hover:text-ink"
        >
          {visible ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
        </button>
      </div>
    </Field>
  );
}
