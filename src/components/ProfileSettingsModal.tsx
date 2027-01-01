import { useState, useEffect } from 'react';
import { Bell, Check, X } from 'lucide-react';
import { auth, authFetch, requestEmailVerification, requestPasswordReset } from '../lib/firebase.ts';
import type { AppView, NotificationItem, UserProfile } from '../types.ts';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: AppView, id?: number) => void;
  onMarkedRead: () => void;
  onItemRead?: (id: number) => void;
}

export function NotificationsDrawer({ open, onClose, onNavigate, onMarkedRead, onItemRead }: NotificationsDrawerProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    authFetch('/api/notifications')
      .then((r) => r.json())
      .then((d) => setItems(d.notifications || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onMarkedRead();
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    if (!n.isRead) {
      await authFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
      onItemRead?.(n.id);
    }
    if (n.linkView) {
      onNavigate(n.linkView as AppView, n.linkId ?? undefined);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="w-full max-w-md bg-[#FAF7F2] dark:bg-[#1A1613] border-l border-[#E5DDD0] dark:border-[#332B25] flex flex-col h-full shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DDD0] dark:border-[#332B25]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#6B4423] dark:text-[#C89F5C]" />
            <h3 className="font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
              Notifications
            </h3>
          </div>
          <div className="flex items-center gap-3">
            {items.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
            <button type="button" onClick={onClose} className="cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5DDD0] dark:divide-[#2C2520]">
          {loading ? (
            <p className="p-6 text-sm text-[#7C7064]">Loading notifications...</p>
          ) : items.length === 0 ? (
            <p className="p-6 text-sm text-[#7C7064]">You are all caught up.</p>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void handleOpenNotification(n)}
                className={`w-full text-left px-6 py-4 hover:bg-[#F4EFE6] dark:hover:bg-[#231D19] cursor-pointer ${
                  !n.isRead ? 'bg-[#F4EFE6]/60 dark:bg-[#211B17]' : ''
                }`}
              >
                <div className="flex items-center justify-between text-xs text-[#7C7064]">
                  <span className="font-semibold text-[#1F1A17] dark:text-[#F2ECE3]">{n.title}</span>
                  <span>{new Date(n.createdAt).toLocaleDateString()}</span>
                </div>
                <p className="mt-1 text-xs text-[#5C5248] dark:text-[#C6BAB0]">{n.message}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface ProfileModalProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function ProfileSettingsModal({ open, user, onClose, onUpdated }: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [country, setCountry] = useState(user.country);
  const [bio, setBio] = useState(user.bio);
  const [role, setRole] = useState<'reader' | 'writer'>(
    user.role === 'writer' ? 'writer' : 'reader',
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setDisplayName(user.displayName);
    setCountry(user.country);
    setBio(user.bio);
    if (user.role === 'reader' || user.role === 'writer') setRole(user.role);
  }, [user]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        displayName,
        country,
        bio,
        onboardingComplete: true,
      };
      if (user.role === 'reader' || user.role === 'writer') {
        payload.role = role;
      }
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile.');
      onUpdated({ ...user, ...data.user });
      setNotice('Profile saved.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!auth.currentUser) return;
    try {
      await requestEmailVerification(auth.currentUser);
      setNotice('Verification email sent. Check your inbox.');
    } catch {
      setNotice('Unable to send verification email right now.');
    }
  };

  const handlePasswordReset = async () => {
    try {
      await requestPasswordReset(user.email);
      setNotice('Password reset instructions sent to your email.');
    } catch {
      setNotice('Google sign-in accounts manage passwords directly via Google.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg border border-[#E5DDD0] dark:border-[#332B25] bg-[#FAF7F2] dark:bg-[#1A1613] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E5DDD0] dark:border-[#2C2520] pb-3">
          <h3 className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">Account & Profile</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Display Name</label>
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. Ghana, Nigeria, Kenya, South Africa" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Biography</label>
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Share a brief note about your reading or writing life..." className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
          </div>

          {(user.role === 'reader' || user.role === 'writer') && (
            <div>
              <label className="block text-xs font-medium mb-1.5">Account Focus</label>
              <div className="grid grid-cols-2 gap-2">
                {(['reader', 'writer'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`rounded border py-2 text-xs font-semibold capitalize cursor-pointer ${
                      role === r
                        ? 'border-[#6B4423] bg-[#6B4423] text-white'
                        : 'border-[#DCD2C4] dark:border-[#3A312A]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-[#7C7064]">
                Switch to Writer to upload PDF manuscripts and enter writing competitions.
              </p>
            </div>
          )}

          {user.role === 'judge' && (
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#F4EFE6]/70 dark:bg-[#231D19] px-3.5 py-2.5">
              <p className="text-xs font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                Account Role: Literary Judge
              </p>
              <p className="mt-0.5 text-[11px] text-[#7C7064] dark:text-[#988B7F]">
                Assigned by InkRoute Africa. Open the Judge Dashboard from your account menu to evaluate assigned submissions.
              </p>
            </div>
          )}

          <div className="border-t border-[#E5DDD0] dark:border-[#2C2520] pt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#7C7064]">Email: {user.email}</span>
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 text-[#6B4423] dark:text-[#D4AE6A] font-medium">
                  <Check className="h-3.5 w-3.5" /> Verified
                </span>
              ) : (
                <button type="button" onClick={handleVerifyEmail} className="underline cursor-pointer">
                  Verify email
                </button>
              )}
            </div>
            <button type="button" onClick={handlePasswordReset} className="text-[#7C7064] hover:underline cursor-pointer">
              Send password recovery email
            </button>
          </div>

          {notice && <p className="text-xs text-[#6B4423] dark:text-[#D4AE6A]">{notice}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-[#7C7064] cursor-pointer">
              Close
            </button>
            <button type="submit" disabled={saving} className="rounded bg-[#6B4423] px-5 py-2 text-xs font-semibold text-white cursor-pointer">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
