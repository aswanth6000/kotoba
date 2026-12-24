"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, Check, Mail, UserRound, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSupabaseClient, supabaseConfigured } from "@/lib/supabase/client";

export function AccountDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: User | null;
}) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const redirectTo = () => `${window.location.origin}/auth/callback?next=/`;

  const sendMagicLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client || !email.trim()) return;
    setSending(true);
    setError(null);
    const { error: authError } = await client.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo() },
    });
    setSending(false);
    if (authError) {
      setError(authError.message);
      return;
    }
    setSentTo(email.trim());
    toast("Sign-in link sent.");
  };

  const signInWithGoogle = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setError(null);
    const { error: authError } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (authError) setError(authError.message);
  };

  const signOut = async () => {
    const { error: signOutError } = await getSupabaseClient()?.auth.signOut() ?? {};
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    toast("Signed out. Your browser keeps its local history.");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(calc(100vw_-_32px),430px)] max-w-[430px] sm:max-w-[430px] max-h-[min(85dvh,680px)] overflow-y-auto rounded-[12px] border border-border bg-card text-foreground shadow-dialog ring-0" showCloseButton={false}>
        <DialogHeader className="gap-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">YOUR NOTEBOOK</p>
              <DialogTitle className="mt-[6px] block font-kotoba-serif text-[25px] leading-normal font-normal tracking-[-.035em] text-foreground">{user ? "Progress is in sync" : "Keep your progress"}</DialogTitle>
            </div>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" aria-label="Close account dialog" onClick={() => onOpenChange(false)}>
              <X />
            </Button>
          </div>
          <DialogDescription className="text-[11px] leading-[1.5] text-muted-foreground">
            {user ? "Daily results and archive boards are tied to your account." : "Sign in to carry your daily results and archive boards between devices."}
          </DialogDescription>
        </DialogHeader>

        {user ? (
          <div className="flex flex-col gap-[15px] pt-[6px]">
            <div className="flex items-center gap-[11px] rounded-[9px] border border-border bg-background p-[13px]">
              <span className="grid size-[34px] flex-none place-items-center rounded-full bg-secondary text-primary [&_svg]:size-[17px]"><UserRound aria-hidden="true" /></span>
              <div className="flex min-w-0 flex-1 flex-col gap-[3px]"><span className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">SIGNED IN AS</span><strong className="overflow-hidden text-[11px] font-semibold text-foreground text-ellipsis whitespace-nowrap">{user.email ?? "Kotoba player"}</strong></div>
              <Check className="size-4 text-[var(--tile-correct)]" aria-label="Synced" />
            </div>
            <p className="m-0 text-[10px] leading-[1.6] text-muted-foreground">New guesses sync automatically. Signing out keeps this device&apos;s saved notebook.</p>
            <Button variant="outline" className="mt-[3px] min-h-[41px] w-full" onClick={() => void signOut()}>Sign out</Button>
          </div>
        ) : !supabaseConfigured ? (
          <p className="m-0 text-xs leading-[1.6] text-muted-foreground">Connect the Supabase project before creating an account.</p>
        ) : (
          <div className="flex flex-col gap-[15px] pt-[6px]">
            <Button variant="outline" className="min-h-[41px] w-full justify-center bg-background" onClick={() => void signInWithGoogle()}>
              <GoogleMark /> Continue with Google <ArrowRight data-icon="inline-end" />
            </Button>
            <div className="flex items-center gap-[10px] text-muted-foreground"><span className="h-px flex-1 bg-border" /> <small className="text-[8px] font-bold tracking-[.12em]">OR WITH EMAIL</small> <span className="h-px flex-1 bg-border" /></div>
            <form className="flex flex-col gap-[9px]" onSubmit={(event) => void sendMagicLink(event)}>
              <label htmlFor="account-email" className="text-[11px] font-semibold text-text-secondary">Email address</label>
              <div className="flex min-h-[41px] items-center gap-[10px] rounded-lg border border-border bg-background px-3 text-muted-foreground">
                <Mail className="size-4 flex-none" aria-hidden="true" />
                <input
                  id="account-email"
                  type="email"
                  className="w-full border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => { setEmail(event.target.value); setSentTo(null); }}
                  required
                />
              </div>
              <Button className="mt-[3px] min-h-[41px] w-full bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground" type="submit" disabled={sending}>
                {sending ? "Sending link…" : "Email me a sign-in link"}
                {!sending && <ArrowRight data-icon="inline-end" />}
              </Button>
            </form>
            {sentTo && <p className="m-0 flex items-start gap-2 text-[11px] leading-[1.5] text-[var(--tile-correct)]" role="status"><Check className="size-[15px] flex-none" aria-hidden="true" /> Check {sentTo} for your sign-in link.</p>}
            {error && <p className="m-0 flex items-start gap-2 text-[11px] leading-[1.5] text-destructive" role="alert">{error}</p>}
            <p className="m-0 text-[10px] leading-[1.6] text-muted-foreground">No password required. Your email link signs you in securely.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function GoogleMark() {
  return <span className="grid size-[18px] place-items-center rounded-full border border-border bg-white font-[Arial,sans-serif] text-xs font-bold text-[#4285f4]" aria-hidden="true">G</span>;
}
