import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { APP_TITLE } from "@/config/company";
import { authApi, ApiError } from "@/lib/api";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: `Set a new password — ${APP_TITLE}` },
      { name: "description", content: "Choose a new password for your ERP account." },
      { property: "og:title", content: `Set a new password — ${APP_TITLE}` },
      { property: "og:description", content: "Choose a new password for your ERP account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [paramsChecked, setParamsChecked] = useState(false);
  const [uid, setUid] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setUid((params.get("uid") || "").trim());
    setToken((params.get("token") || "").trim());
    setParamsChecked(true);
  }, []);

  const hasValidParams = !!uid && !!token;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!hasValidParams) {
      setErrorMsg("Reset link parameters are missing. Please open the link from your email.");
      return;
    }
    if (newPassword.length < 8 || !/\d/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      setErrorMsg("Password must be at least 8 characters and include a number and a special symbol.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirmation do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.resetPassword({
        uid,
        token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      toast.success(res.message || "Password updated successfully. Please sign in.");
      navigate({ to: "/login" });
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : "Unable to update password. The link may have expired.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Set a new password"
      subtitle="Use at least 8 characters with a number and a symbol."
    >
      {paramsChecked && !hasValidParams ? (
        <div className="space-y-4">
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>Invalid or missing reset link</AlertTitle>
            <AlertDescription>
              Password reset links are single-use and delivered only by email. Request a new link to continue.
            </AlertDescription>
          </Alert>
          <Button className="w-full" asChild>
            <Link to="/forgot-password">Request a new reset link</Link>
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          {errorMsg && (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription className="space-y-2">
                <p>{errorMsg}</p>
                <Link to="/forgot-password" className="inline-block text-xs font-medium underline">
                  Request a new reset link
                </Link>
              </AlertDescription>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="new">New password</Label>
            <Input
              id="new"
              type="password"
              required
              autoComplete="new-password"
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={submitting || !paramsChecked}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">Confirm new password</Label>
            <Input
              id="confirm"
              type="password"
              required
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting || !paramsChecked}
            />
          </div>
          <Button type="submit" className="w-full" disabled={submitting || !paramsChecked}>
            {submitting ? "Updating password..." : "Update password"}
          </Button>
        </form>
      )}

      <p className="mt-6 text-sm text-muted-foreground">
        <Link to="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
