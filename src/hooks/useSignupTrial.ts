import { useEffect, useState } from "react";
import { getInvitation } from "../lib/signupTrial";

// Share the receipt check started by main.tsx, including after in-app navigation.
export function useSignupTrial(enabled: boolean) {
  const [invitation, setInvitation] = useState<Awaited<ReturnType<typeof getInvitation>>>(null);
  useEffect(() => {
    if (!enabled) {
      setInvitation(null);
      return;
    }
    let active = true;
    void getInvitation().then(value => {
      if (active) setInvitation(value);
    }).catch(() => {
      // Signup retries verification and reports errors before submitting.
    });
    return () => { active = false; };
  }, [enabled]);
  return enabled ? invitation : null;
}

export function trialTitle(months: number) {
  return `${months} ${months === 1 ? "month" : "months"} of MySession Pro for free`;
}
