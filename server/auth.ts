import bcrypt from "bcrypt";
import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { db } from "./db";
import { sessions, users, accountGroupAdmins, accountGroupMembers, accountGroups } from "@shared/schema";
import { eq, and, gt, inArray } from "drizzle-orm";
import { loadAgencySession, type AgencySession } from "./services/agencyService";
import { enforceArchive } from "./services/accountArchive";

const SALT_ROUNDS = 12;
const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

// Password hashing
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Session management
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export async function createSession(userId: string): Promise<string> {
  const sessionToken = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DURATION);

  await db.insert(sessions).values({
    userId,
    sessionToken,
    expiresAt,
  });

  return sessionToken;
}

export async function validateSession(sessionToken: string) {
  const [session] = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.sessionToken, sessionToken),
        gt(sessions.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!session) {
    return null;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!user) return null;
  // A switched-off login is signed out straight away, whatever sessions it still holds.
  if (user.disabledAt) return null;

  return {
    ...user,
    activeBusinessAccountId: session.activeBusinessAccountId || user.businessAccountId,
    archiveUnlockedUntil: session.archiveUnlockedUntil,
  };
}

export async function updateSessionActiveAccount(sessionToken: string, activeBusinessAccountId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ activeBusinessAccountId })
    .where(eq(sessions.sessionToken, sessionToken));
}

export async function deleteSession(sessionToken: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.sessionToken, sessionToken));
}

/** Ends every session of a login (used when the login is switched off). */
export async function deleteUserSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

// Extend Express Request type to include user info
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        username: string;
        role: string;
        businessAccountId: string | null;
        activeBusinessAccountId: string | null;
        mustChangePassword: string;
        tempPasswordExpiry: Date | null;
        lastLoginAt: Date | null;
        /**
         * Set for agency logins (users.role 'agency_admin'). While such a login has a client's
         * portal open, `role` reads 'business_user' and `businessAccountId` is that client, so the
         * business routes treat it as the client; agency routes look at this instead of `role`.
         */
        agency?: AgencySession;
      };
      sessionToken?: string;
    }
  }
}

// Authentication middleware
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const sessionToken = req.cookies?.session;

  if (!sessionToken) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const user = await validateSession(sessionToken);

  if (!user) {
    return res.status(401).json({ error: "Invalid or expired session" });
  }

  req.sessionToken = sessionToken;
  req.user = {
    id: user.id,
    username: user.username,
    role: user.role,
    businessAccountId: user.activeBusinessAccountId || user.businessAccountId,
    activeBusinessAccountId: user.activeBusinessAccountId,
    mustChangePassword: user.mustChangePassword,
    tempPasswordExpiry: user.tempPasswordExpiry,
    lastLoginAt: user.lastLoginAt,
  };

  if (user.role === "agency_admin") {
    const agency = await loadAgencySession(user.id, user.activeBusinessAccountId);
    if (!agency) {
      return res.status(403).json({ error: "This agency login is not active. Please contact support." });
    }
    req.user.agency = agency;
    req.user.businessAccountId = agency.viewingClientId;
    req.user.activeBusinessAccountId = agency.viewingClientId;
    if (agency.viewingClientId) req.user.role = "business_user";
  }

  // Archived accounts stay out of super admin screens unless the Archived list is unlocked.
  if (user.role === "super_admin") {
    const unlocked = !!user.archiveUnlockedUntil && user.archiveUnlockedUntil.getTime() > Date.now();
    return enforceArchive(req, res, next, unlocked);
  }

  next();
}

// Role-based authorization middleware
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }

    next();
  };
}

/**
 * Setting up connected apps (CRMs, ERP) is done by Chroney: only super admins, who reach a
 * business's routes while viewing as it. Business users keep read-only status and Sync buttons.
 */
export function requireIntegrationAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const agencyMaySetUp = !!req.user.agency?.viewingClientId && req.user.agency.permissions.setupConnectedApps;
  if (req.user.role !== "super_admin" && !agencyMaySetUp) {
    return res.status(403).json({ error: "Connected apps are set up by your account manager. Please contact them to change these settings." });
  }
  next();
}

/** An agency login (also while it has a client's portal open). */
export function requireAgencyAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (!req.user.agency) {
    return res.status(403).json({ error: "Agency access required" });
  }
  next();
}

// Middleware to ensure business user only accesses their own data
export function requireBusinessAccount(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required" });
  }

  // SuperAdmins can access all data (handled by businessAccountId parameter in routes)
  if (req.user.role === "super_admin") {
    return next();
  }

  // Business users must have a business account
  if (!req.user.businessAccountId) {
    return res.status(403).json({ error: "No business account associated" });
  }

  next();
}

// Get business account IDs that a group admin can access for a specific group
export async function getGroupAdminAccountIdsForGroup(userId: string, groupId: string): Promise<string[]> {
  // Verify user has admin access to this group
  const [assignment] = await db
    .select()
    .from(accountGroupAdmins)
    .where(and(
      eq(accountGroupAdmins.userId, userId),
      eq(accountGroupAdmins.groupId, groupId)
    ))
    .limit(1);
  
  if (!assignment) {
    return [];
  }
  
  // Get all business account IDs from this group
  const groupMembers = await db
    .select({ businessAccountId: accountGroupMembers.businessAccountId })
    .from(accountGroupMembers)
    .where(eq(accountGroupMembers.groupId, groupId));
  
  // Deduplicate account IDs
  return Array.from(new Set(groupMembers.map(m => m.businessAccountId)));
}

// Get all groups a user is an admin for
export async function getGroupAdminAssignments(userId: string) {
  const assignments = await db
    .select({
      groupId: accountGroupAdmins.groupId,
      groupName: accountGroups.name,
      canViewConversations: accountGroupAdmins.canViewConversations,
      canViewLeads: accountGroupAdmins.canViewLeads,
      canViewAnalytics: accountGroupAdmins.canViewAnalytics,
      canExportData: accountGroupAdmins.canExportData,
      canSyncLeads: accountGroupAdmins.canSyncLeads,
      canDeleteData: accountGroupAdmins.canDeleteData,
    })
    .from(accountGroupAdmins)
    .innerJoin(accountGroups, eq(accountGroupAdmins.groupId, accountGroups.id))
    .where(eq(accountGroupAdmins.userId, userId));
  
  // Convert string permissions to booleans for client consumption
  return assignments.map(a => ({
    groupId: a.groupId,
    groupName: a.groupName,
    canViewConversations: a.canViewConversations === "true",
    canViewLeads: a.canViewLeads === "true",
    canViewAnalytics: a.canViewAnalytics === "true",
    canExportData: a.canExportData === "true",
    canSyncLeads: a.canSyncLeads === "true",
    canDeleteData: a.canDeleteData === "true",
  }));
}

// Get group admin permissions for a user for a SPECIFIC group (must provide groupId)
export async function getGroupAdminPermissions(userId: string, groupId: string) {
  const [assignment] = await db
    .select()
    .from(accountGroupAdmins)
    .where(and(
      eq(accountGroupAdmins.userId, userId),
      eq(accountGroupAdmins.groupId, groupId)
    ))
    .limit(1);
  
  if (!assignment) {
    return null;
  }
  
  // Return permissions for this specific group only
  return {
    canViewConversations: assignment.canViewConversations === "true",
    canViewLeads: assignment.canViewLeads === "true",
    canViewAnalytics: assignment.canViewAnalytics === "true",
    canExportData: assignment.canExportData === "true",
    canSyncLeads: assignment.canSyncLeads === "true",
    canDeleteData: assignment.canDeleteData === "true",
    groupId: assignment.groupId,
  };
}

// Middleware to require account group admin access
export function requireGroupAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (req.user.role !== "account_group_admin") {
    return res.status(403).json({ error: "Group admin access required" });
  }

  next();
}
