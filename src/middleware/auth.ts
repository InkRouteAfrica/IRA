import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { competitionJudges, judgeInvitations, notifications, users } from '../db/schema.ts';

const INITIAL_ADMIN_EMAIL = 'preciousjace715@gmail.com';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

async function acceptJudgeInvitation(
  userId: number,
  invite: typeof judgeInvitations.$inferSelect,
): Promise<void> {
  await db
    .update(judgeInvitations)
    .set({ status: 'accepted', acceptedAt: new Date() })
    .where(eq(judgeInvitations.id, invite.id));

  if (invite.competitionId) {
    await db
      .insert(competitionJudges)
      .values({ competitionId: invite.competitionId, judgeId: userId })
      .onConflictDoNothing();
  }

  await db.insert(notifications).values({
    userId,
    type: 'competition',
    title: 'Judge Account Activated',
    message:
      'You have been invited as a literary judge on InkRoute Africa. Open the Judge Dashboard from your account menu to review assigned submissions.',
    linkView: 'judge',
    linkId: invite.competitionId ?? null,
  });
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email ?? `${decoded.uid}@inkroute.africa`).toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'Reader';
  const avatarUrl = decoded.picture || null;
  const emailVerified = Boolean(decoded.email_verified);
  const isInitialAdmin = email === INITIAL_ADMIN_EMAIL;

  try {
    const [pendingInvite] = isInitialAdmin
      ? []
      : await db
          .select()
          .from(judgeInvitations)
          .where(and(eq(judgeInvitations.email, email), eq(judgeInvitations.status, 'pending')))
          .limit(1);

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      let nextRole = current.role;
      let nextOnboarding = current.onboardingComplete;
      let acceptedInvite = false;

      if (isInitialAdmin && current.role !== 'admin') {
        nextRole = 'admin';
        nextOnboarding = true;
      } else if (pendingInvite && current.role !== 'admin') {
        nextRole = 'judge';
        nextOnboarding = true;
        acceptedInvite = true;
      }

      const [updated] = await db
        .update(users)
        .set({
          email,
          emailVerified,
          role: nextRole,
          onboardingComplete: nextOnboarding,
          avatarUrl: current.avatarUrl || avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, current.id))
        .returning();

      if (acceptedInvite && pendingInvite) {
        await acceptJudgeInvitation(updated.id, pendingInvite);
      }

      return updated;
    }

    const initialRole = isInitialAdmin ? 'admin' : pendingInvite ? 'judge' : 'reader';
    const [inserted] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        displayName,
        role: initialRole,
        status: 'active',
        avatarUrl,
        emailVerified,
        onboardingComplete: isInitialAdmin || Boolean(pendingInvite),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (pendingInvite && inserted.role !== 'admin') {
      const finalUser =
        inserted.role === 'judge'
          ? inserted
          : (
              await db
                .update(users)
                .set({ role: 'judge', onboardingComplete: true, updatedAt: new Date() })
                .where(eq(users.id, inserted.id))
                .returning()
            )[0];
      await acceptJudgeInvitation(finalUser.id, pendingInvite);
      return finalUser;
    }

    return inserted;
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Authentication sync failed. Please try again.', { cause: error });
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
  } catch {
    // Proceed unauthenticated for optional routes
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to access this feature.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUser(decoded);
    if (dbUser.status === 'suspended') {
      res.status(403).json({ error: 'This account is currently suspended. Contact platform administrators.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
};

export const requireRoles = (...allowed: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.dbUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
};
