import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { APP_TITLE, companyConfig as company } from "@/config/company";
import { authApi, ApiError } from "@/lib/api";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: `Forgot password — ${APP_TITLE}` },
      { name: "description", content: "Request a password reset link for your ERP account." },
      { property: "og:title", content: `Forgot password — ${APP_TITLE}` },
      {
        property: "og:description",
        content: "Request a password reset link for your ERP account.",
      },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      toast.error("Please enter a valid registered email address.");
      return;
    }
    setLoading(true);
    try {
      await authApi.forgotPassword(trimmed);
      setEmail(trimmed);
      setSent(true);
    } catch (err: unknown) {
      toast.error(err instanceof ApiError ? err.message : "Could not process password reset request.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="We'll email a secure reset link to your registered address."
    >
      {sent ? (
        <div className="space-y-4">
          <Alert>
            <MailCheck className="size-4" />
            <AlertTitle>Reset link sent</AlertTitle>
            <AlertDescription>
              If an account exists for <span className="font-medium text-foreground">{email}</span>, a single-use password reset link will arrive in your inbox within a few minutes. Please also check your spam folder.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              setSent(false);
              setEmail("");
            }}
          >
            Try another email
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="email">Registered email</Label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`you@${company.email.split("@")[1] || "zamirzac.com"}`}
              disabled={loading}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Sending reset link..." : "Send reset link"}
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
