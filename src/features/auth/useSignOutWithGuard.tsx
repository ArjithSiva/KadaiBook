import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { subscribeOutboxCount } from '@/lib/sync';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

export interface SignOutGuardState {
  pendingCount: number;
  logoutConfirmOpen: boolean;
  setLogoutConfirmOpen: (open: boolean) => void;
  requestSignOut: () => void;
  confirmSignOut: () => void;
}

export function useSignOutWithGuard(): SignOutGuardState {
  const { signOut, membership } = useAuth();
  const shopId = membership?.shopId;
  const [pendingCount, setPendingCount] = useState(0);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => subscribeOutboxCount(setPendingCount, shopId), [shopId]);

  const requestSignOut = useCallback(() => {
    if (pendingCount > 0) {
      setLogoutConfirmOpen(true);
      return;
    }
    void signOut();
  }, [pendingCount, signOut]);

  const confirmSignOut = useCallback(() => {
    setLogoutConfirmOpen(false);
    void signOut();
  }, [signOut]);

  return {
    pendingCount,
    logoutConfirmOpen,
    setLogoutConfirmOpen,
    requestSignOut,
    confirmSignOut,
  };
}

export function LogoutDialog({ guard }: { guard: SignOutGuardState }) {
  const { pendingCount, logoutConfirmOpen, setLogoutConfirmOpen, confirmSignOut } = guard;
  return (
    <Dialog
      open={logoutConfirmOpen}
      onOpenChange={setLogoutConfirmOpen}
      title="Unsynced offline bills waiting"
      description={`You have ${pendingCount} unsynced ${pendingCount === 1 ? 'item' : 'items'} in the outbox on this device. Connect to the internet and sync first to avoid losing access to them.`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-2 rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-3 text-xs font-semibold text-kb-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Signing out will NOT delete your local outbox queue, but syncing requires signing back in.
          </span>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setLogoutConfirmOpen(false)}>
            Stay signed in
          </Button>
          <Button variant="due" onClick={confirmSignOut}>
            Sign out anyway
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
