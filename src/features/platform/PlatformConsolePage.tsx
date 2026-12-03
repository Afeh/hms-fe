import * as React from "react";
import { Building2, LogOut, Plus, ShieldCheck, Trash2, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/input";
import { messageOf } from "@/lib/api/client";
import {
  getPlatformToken,
  platformApi,
  platformPersonName,
  setPlatformToken,
  type PlatformRole,
  type PlatformStaff,
  type PlatformTenant,
  type PlatformUser,
} from "@/lib/api/platform";

/**
 * Hidden platform console (plan §25).
 *
 * Not linked from the app shell: an operator reaches it only by knowing the URL.
 * It runs in the platform token realm, so it never uses the hospital session and
 * cannot read patient records.
 */
export default function PlatformConsolePage() {
  const [user, setUser] = React.useState<PlatformUser | null>(null);
  const [booting, setBooting] = React.useState(true);

  React.useEffect(() => {
    document.title = "Platform console";
    let cancelled = false;
    async function restore() {
      if (!getPlatformToken()) {
        setBooting(false);
        return;
      }
      try {
        const me = await platformApi.me();
        if (!cancelled) setUser(me.data);
      } catch {
        setPlatformToken(null);
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  if (booting) {
    return (
      <main className="grid min-h-dvh place-items-center text-muted">
        <p>Checking platform session…</p>
      </main>
    );
  }

  if (!user) {
    return <PlatformLogin onSignedIn={setUser} />;
  }

  return (
    <Console
      user={user}
      onSignOut={() => {
        platformApi.logout();
        setUser(null);
      }}
    />
  );
}

function PlatformLogin({ onSignedIn }: { onSignedIn: (user: PlatformUser) => void }) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await platformApi.login(email.trim(), password);
      onSignedIn(result.user);
    } catch (cause) {
      setError(messageOf(cause, "We could not sign you in."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-lg border border-line bg-surface p-6 shadow-sm"
      >
        <div className="mb-5 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-brand-700 text-white">
            <ShieldCheck aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-h3 font-semibold text-ink">Platform console</h1>
            <p className="text-small text-muted">Administration realm</p>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          <Field label="Email" htmlFor="platform-email" required>
            <Input
              id="platform-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </Field>
          <Field label="Password" htmlFor="platform-password" required>
            <Input
              id="platform-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
    </main>
  );
}

function Console({ user, onSignOut }: { user: PlatformUser; onSignOut: () => void }) {
  const [tenants, setTenants] = React.useState<PlatformTenant[]>([]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const loadTenants = React.useCallback(async () => {
    setBusy(true);
    setLoadError(null);
    try {
      const result = await platformApi.tenants();
      setTenants(result.data.tenants);
      setSelectedId((current) => current ?? result.data.tenants[0]?.id ?? null);
    } catch (cause) {
      setLoadError(messageOf(cause, "We could not load hospitals."));
    } finally {
      setBusy(false);
    }
  }, []);

  React.useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const selected = tenants.find((tenant) => tenant.id === selectedId) ?? null;

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 md:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-brand-700 text-white">
            <ShieldCheck aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-h3 font-semibold text-ink">Platform console</h1>
            <p className="text-small text-muted">
              {platformPersonName(user.name)} · {user.email}
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={onSignOut}>
          <LogOut aria-hidden className="mr-1.5 h-4 w-4" />
          Sign out
        </Button>
      </header>

      <FormError message={loadError} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Building2 aria-hidden className="h-4 w-4 text-muted" />
            <h2 className="text-label font-semibold uppercase tracking-wide text-muted">
              Hospitals ({tenants.length})
            </h2>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void loadTenants()}>
              Refresh
            </Button>
          </div>

          <div className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
            {busy && tenants.length === 0 ? (
              <p className="p-4 text-small text-muted">Loading hospitals…</p>
            ) : tenants.length === 0 ? (
              <p className="p-4 text-small text-muted">No hospitals yet. Create the first one below.</p>
            ) : (
              tenants.map((tenant) => (
                <button
                  key={tenant.id}
                  type="button"
                  onClick={() => setSelectedId(tenant.id)}
                  className={`flex flex-col items-start gap-1 p-4 text-left transition-colors ${
                    tenant.id === selectedId ? "bg-surface-2" : "hover:bg-surface-2"
                  }`}
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="font-semibold text-ink">{tenant.name}</span>
                    <span className="ml-auto rounded-pill border border-line px-2 py-0.5 text-small text-muted">
                      {tenant.status}
                    </span>
                  </span>
                  <span className="text-small text-muted">
                    {tenant.slug} · {tenant.code ?? "no code"} · {tenant.plan}
                  </span>
                  <span className="text-small text-faint">
                    {tenant.users} staff · {tenant.patients} patients
                  </span>
                </button>
              ))
            )}
          </div>

          <CreateTenantForm
            onCreated={async (tenant) => {
              await loadTenants();
              setSelectedId(tenant.id);
            }}
          />
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Users aria-hidden className="h-4 w-4 text-muted" />
            <h2 className="text-label font-semibold uppercase tracking-wide text-muted">
              Staff {selected ? `· ${selected.name}` : ""}
            </h2>
          </div>
          {selected ? (
            <StaffPanel key={selected.id} tenant={selected} />
          ) : (
            <p className="rounded-lg border border-line bg-surface p-4 text-small text-muted">
              Select a hospital to manage its staff.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

function CreateTenantForm({ onCreated }: { onCreated: (tenant: PlatformTenant) => void }) {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    slug: "",
    code: "",
    country: "NG",
    timezone: "Africa/Lagos",
    plan: "trial",
    admin_email: "",
    admin_given: "",
    admin_family: "",
    admin_password: "",
  });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const wantsAdmin = form.admin_email.trim() !== "";
      const result = await platformApi.createTenant({
        name: form.name.trim(),
        slug: form.slug.trim(),
        code: form.code.trim().toUpperCase(),
        country: form.country.trim().toUpperCase() || null,
        timezone: form.timezone.trim() || "UTC",
        plan: form.plan,
        admin: wantsAdmin
          ? {
              email: form.admin_email.trim(),
              name: {
                given: form.admin_given.trim() ? form.admin_given.trim().split(/\s+/) : [],
                family: form.admin_family.trim(),
              },
              role_key: "hospital_admin",
              password: form.admin_password,
            }
          : null,
      });
      onCreated(result.data.tenant);
      setForm({ ...form, name: "", slug: "", code: "", admin_email: "", admin_given: "", admin_family: "", admin_password: "" });
      setOpen(false);
    } catch (cause) {
      setError(messageOf(cause, "We could not create the hospital."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 p-4 text-left"
      >
        <Plus aria-hidden className="h-4 w-4 text-brand-700" />
        <span className="font-semibold text-ink">Create hospital</span>
      </button>
      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-3 border-t border-line p-4">
          <FormError message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" required>
              <Input value={form.name} onChange={(e) => update("name", e.target.value)} required />
            </Field>
            <Field label="Slug" hint="lowercase" required>
              <Input
                value={form.slug}
                onChange={(e) => update("slug", e.target.value.toLowerCase())}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                required
              />
            </Field>
            <Field label="Hospital code" hint="patient IDs" required>
              <Input
                value={form.code}
                onChange={(e) => update("code", e.target.value.toUpperCase())}
                pattern="[A-Z0-9]{2,6}"
                required
              />
            </Field>
            <Field label="Plan">
              <Select value={form.plan} onChange={(e) => update("plan", e.target.value)}>
                <option value="trial">Trial</option>
                <option value="starter">Starter</option>
                <option value="professional">Professional</option>
                <option value="enterprise">Enterprise</option>
              </Select>
            </Field>
            <Field label="Country" hint="ISO-2">
              <Input value={form.country} onChange={(e) => update("country", e.target.value)} maxLength={2} />
            </Field>
            <Field label="Timezone" hint="IANA">
              <Input value={form.timezone} onChange={(e) => update("timezone", e.target.value)} />
            </Field>
          </div>

          <p className="pt-1 text-label font-semibold uppercase tracking-wide text-muted">
            First hospital admin (optional)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Admin email">
              <Input
                type="email"
                value={form.admin_email}
                onChange={(e) => update("admin_email", e.target.value)}
              />
            </Field>
            <Field label="Admin password" hint="min 12">
              <Input
                type="password"
                value={form.admin_password}
                onChange={(e) => update("admin_password", e.target.value)}
                minLength={12}
              />
            </Field>
            <Field label="Given name">
              <Input value={form.admin_given} onChange={(e) => update("admin_given", e.target.value)} />
            </Field>
            <Field label="Family name">
              <Input value={form.admin_family} onChange={(e) => update("admin_family", e.target.value)} />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create hospital"}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function StaffPanel({ tenant }: { tenant: PlatformTenant }) {
  const [staff, setStaff] = React.useState<PlatformStaff[]>([]);
  const [roles, setRoles] = React.useState<PlatformRole[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState<PlatformStaff | null>(null);
  const [removeBusy, setRemoveBusy] = React.useState(false);
  const [form, setForm] = React.useState({
    email: "",
    given: "",
    family: "",
    role_key: "",
    password: "",
    display_name: "",
  });

  const load = React.useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [staffResult, roleResult] = await Promise.all([
        platformApi.staff(tenant.id),
        platformApi.roles(tenant.id),
      ]);
      setStaff(staffResult.data.staff);
      setRoles(roleResult.data.roles);
      setForm((current) => ({
        ...current,
        role_key: current.role_key || roleResult.data.roles[0]?.key || "",
      }));
    } catch (cause) {
      setError(messageOf(cause, "We could not load staff."));
    } finally {
      setBusy(false);
    }
  }, [tenant.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await platformApi.createStaff(tenant.id, {
        email: form.email.trim(),
        name: {
          given: form.given.trim() ? form.given.trim().split(/\s+/) : [],
          family: form.family.trim(),
        },
        role_key: form.role_key,
        password: form.password,
        display_name: form.display_name.trim() || null,
      });
      setForm({ ...form, email: "", given: "", family: "", password: "", display_name: "" });
      await load();
    } catch (cause) {
      setError(messageOf(cause, "We could not create that staff member."));
    } finally {
      setBusy(false);
    }
  }

  async function removeMember() {
    if (!removing) return;
    setRemoveBusy(true);
    setError(null);
    try {
      await platformApi.removeStaff(tenant.id, removing.id);
      setRemoving(null);
      await load();
    } catch (cause) {
      setError(messageOf(cause, "We could not remove that staff member."));
    } finally {
      setRemoveBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />

      <div className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
        {busy && staff.length === 0 ? (
          <p className="p-4 text-small text-muted">Loading staff…</p>
        ) : staff.length === 0 ? (
          <p className="p-4 text-small text-muted">No staff in this hospital yet.</p>
        ) : (
          staff.map((member) => (
            <div key={member.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{platformPersonName(member.name)}</p>
                <p className="truncate text-small text-muted">{member.email}</p>
              </div>
              <span className="ml-auto shrink-0 rounded-pill border border-line px-2 py-0.5 text-small text-muted">
                {member.role_keys.join(", ") || "no role"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 text-danger"
                aria-label={`Remove ${platformPersonName(member.name)}`}
                disabled={busy || removeBusy}
                onClick={() => setRemoving(member)}
              >
                <Trash2 aria-hidden className="mr-1.5 h-4 w-4" />
                Remove
              </Button>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
        <h3 className="font-semibold text-ink">Add staff member</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email" required>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </Field>
          <Field label="Role" required>
            <Select
              value={form.role_key}
              onChange={(e) => setForm({ ...form, role_key: e.target.value })}
              required
            >
              {roles.map((role) => (
                <option key={role.key} value={role.key}>
                  {role.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Given name" required>
            <Input
              value={form.given}
              onChange={(e) => setForm({ ...form, given: e.target.value })}
              required
            />
          </Field>
          <Field label="Family name" required>
            <Input
              value={form.family}
              onChange={(e) => setForm({ ...form, family: e.target.value })}
              required
            />
          </Field>
          <Field label="Initial password" hint="min 12" required>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={12}
              required
            />
          </Field>
          <Field label="Display name" hint="optional">
            <Input
              value={form.display_name}
              onChange={(e) => setForm({ ...form, display_name: e.target.value })}
            />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || !form.role_key}>
            {busy ? "Saving…" : "Add staff member"}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !removeBusy && !open && setRemoving(null)}
        tone="danger"
        title="Remove this staff member?"
        description={
          <>
            <span className="font-medium text-ink">
              {removing ? platformPersonName(removing.name) : ""}
            </span>{" "}
            will lose access to {tenant.name} immediately and be signed out everywhere. Their
            records stay in the hospital&apos;s history.
          </>
        }
        confirmLabel="Remove staff member"
        loading={removeBusy}
        onConfirm={() => void removeMember()}
      />
    </div>
  );
}
