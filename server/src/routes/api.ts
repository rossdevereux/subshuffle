import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { storage } from '../db/storage.js';
import { getStripeClient } from './billing.js';
import {
  buildErrorPayload,
  stripProdErrorDetailsMiddleware,
} from '../middleware/securityHeaders.js';
import {
  generateFairRotation,
  calculateMatchStats,
  generateWhatsAppAnnouncement,
  generateSuggestedSubstitutions,
  rebalanceRemainingPeriods,
  reconcileMatchSquadPlannedSubs,
  clampLiveMatchStateTimers,
  normalizePositionPercentages,
  sortPreferredPositionsByPercentages,
} from '../services/rotationService.js';
import { calculateSeasonDashboardSummary } from '../services/dashboardService.js';
import { getChangelogData } from '../services/changelogService.js';
import { sanitizePostMatchRecording } from '../utils/matchFocusAreas.js';
import {
  sanitizeTrainingSessionPayload,
  computeTeamImprovementTrends,
} from '../utils/trainingSessions.js';
import { getFormationsForTeamSize, DEFAULT_FORMATIONS } from '../db/formations.js';
import { optionalAuth, requireAuth, isSuperAdminUser, AuthenticatedRequest } from '../middleware/auth.js';
import { requireActiveSubscription } from '../middleware/requireActiveSubscription.js';
import {
  Player,
  BroadPosition,
  TeamSettings,
  Fixture,
  MatchSquad,
  Team,
  Formation,
  PostMatchRecording,
  GoalScorer,
  LiveMatchState,
  LiveStatusResponse,
  EarlyDeparture,
  UserOnboardingState,
  DEFAULT_ONBOARDING_STATE,
  SubsPerWindowOption,
} from '../types.js';

const router = Router();

router.use(stripProdErrorDetailsMiddleware);

// Apply optionalAuth to all routes so req.user is populated if token is present
router.use(optionalAuth);

function getVerifiedUserEmail(req: AuthenticatedRequest): string | undefined {
  return req.user?.emailVerified !== false ? req.user?.email : undefined;
}

function isTeamOwnerUser(team: Team, userId?: string, verifiedEmail?: string): boolean {
  if (!userId) return false;
  if (team.ownerId === userId) return true;
  if (
    verifiedEmail &&
    team.ownerEmail &&
    team.ownerEmail.trim().toLowerCase() === verifiedEmail.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

function requireAuthInProduction(req: AuthenticatedRequest, res: Response): boolean {
  if (process.env.NODE_ENV === 'production' && !req.user?.uid) {
    res.status(401).json({ error: 'Authentication required' });
    return false;
  }
  return true;
}

async function authorizeTeamAccess(
  req: AuthenticatedRequest,
  res: Response,
  teamId: string,
  opts?: { requireOwner?: boolean; errorMsg?: string }
): Promise<Team | null> {
  if (!requireAuthInProduction(req, res)) return null;
  const team = await storage.getTeamById(teamId);
  if (!team) {
    res.status(404).json({ error: 'Team not found' });
    return null;
  }

  const userId = req.user?.uid;
  const verifiedEmail = getVerifiedUserEmail(req);
  if (userId) {
    if (opts?.requireOwner) {
      if (!isTeamOwnerUser(team, userId, verifiedEmail)) {
        res.status(403).json({
          error: opts.errorMsg || 'Only the team owner can perform this action',
        });
        return null;
      }
    } else if (!storage.hasTeamAccess(team, userId, verifiedEmail)) {
      res.status(403).json({
        error: opts?.errorMsg || 'Access denied to this team',
      });
      return null;
    }
  }
  return team;
}

export function validateSafeMapsUrl(rawUrl: unknown): { valid: boolean; value?: string } {
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    return { valid: true, value: undefined };
  }
  try {
    const parsed = new URL(String(rawUrl).trim());
    if (parsed.protocol === 'https:') {
      return { valid: true, value: parsed.toString() };
    }
  } catch {
    // Malformed URL
  }
  return { valid: false };
}

// ================= Teams Endpoints (Multi-Team & User Isolation) =================

// GET /api/teams (Returns teams owned by or shared with logged-in user)
router.get('/teams', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const userId = req.user?.uid;
    const verifiedEmail = getVerifiedUserEmail(req);
    if (userId && verifiedEmail) {
      await storage.claimPendingInvites(userId, verifiedEmail);
    }
    const teams = await storage.getTeams(userId, verifiedEmail);
    res.json(teams);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch teams', details: err.message });
  }
});

// POST /api/teams (Create a new team)
router.post('/teams', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const body = req.body as Partial<Team>;
    if (!body.name) {
      return res.status(400).json({ error: 'Team name is required' });
    }

    const userId = req.user?.uid || 'dev-user-123';
    const userEmail = getVerifiedUserEmail(req) || req.user?.email || 'coach@therovers.local';

    const newTeam: Team = {
      id: body.id || `team_${crypto.randomUUID()}`,
      name: body.name.trim(),
      ageGroup: body.ageGroup || 'U10',
      ownerId: userId,
      ownerEmail: userEmail,
      sharedWith: [],
      settings: body.settings || {
        pitchPlayerCount: 7,
        matchdaySquadCap: 10,
        subCount: 3,
        matchPeriodCount: 2, // 2 Halves default
        periodDurationMinutes: 25,
        targetGameTimePercent: 50,
        defaultFormation: '2-3-1',
        customFormations: [],
        subTimingMode: 'at_breaks',
        preserveLineupAcrossBreaks: false,
        midPeriodSubIntervalMinutes: 12.5,
      },
      createdAt: new Date().toISOString(),
    };

    const saved = await storage.saveTeam(newTeam);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create team', details: err.message });
  }
});

// GET /api/teams/:id
router.get('/teams/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const team = await authorizeTeamAccess(req, res, id);
    if (!team) return;
    res.json(team);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch team', details: err.message });
  }
});

// GET /api/teams/:id/dashboard-summary
router.get('/teams/:id/dashboard-summary', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const season = req.query.season as string | undefined;

    const team = await authorizeTeamAccess(req, res, id, {
      errorMsg: 'Access denied: not an authorized coach for this team',
    });
    if (!team) return;

    // Check cached summary
    const cached = storage.getCachedSeasonSummary(id, season);
    if (cached) {
      return res.json(cached);
    }

    const summary = await calculateSeasonDashboardSummary(id, season);
    storage.setCachedSeasonSummary(id, season, summary);
    res.json(summary);
  } catch (err: any) {
    console.error('Error generating season dashboard summary:', err);
    res.status(500).json({ error: 'Failed to generate season dashboard summary', details: err.message });
  }
});

// PUT /api/teams/:id
router.put('/teams/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await authorizeTeamAccess(req, res, id, {
      errorMsg: 'Access denied: You do not have permission to edit this team',
    });
    if (!existing) return;

    const body = req.body as Partial<Team>;
    const updated: Team = {
      ...existing,
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      ...(typeof body.ageGroup === 'string' ? { ageGroup: body.ageGroup.trim() } : {}),
      ...(body.settings && typeof body.settings === 'object' ? { settings: body.settings } : {}),
      id,
      ownerId: existing.ownerId,
      ownerEmail: existing.ownerEmail,
      sharedWith: existing.sharedWith,
      sharedMembers: existing.sharedMembers,
      pendingInvites: existing.pendingInvites,
      updatedAt: new Date().toISOString(),
    };

    const saved = await storage.saveTeam(updated);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update team', details: err.message });
  }
});

// DELETE /api/teams/:id (Owner only)
router.delete('/teams/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await authorizeTeamAccess(req, res, id, {
      requireOwner: true,
      errorMsg: 'Only the team owner can delete this team',
    });
    if (!existing) return;

    const deleted = await storage.deleteTeam(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Team not found' });
    }
    res.json({ message: 'Team deleted successfully', id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete team', details: err.message });
  }
});

// POST /api/teams/:id/share (Share team with another coach via email or userId)
router.post('/teams/:id/share', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await authorizeTeamAccess(req, res, id, {
      errorMsg: 'Access denied: You do not have permission to share this team',
    });
    if (!existing) return;

    const { email, role } = req.body;
    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Valid email address is required to share' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    let resolvedUserId: string | undefined = undefined;

    // 1. Attempt to resolve email to Firebase Auth user ID via Admin SDK
    try {
      const userRecord = await getAuth().getUserByEmail(normalizedEmail);
      if (userRecord && userRecord.uid) {
        resolvedUserId = userRecord.uid;
      }
    } catch {
      // User not found in Firebase Auth or unconfigured in test
    }

    // 2. Fallback: check storage adminUsers
    if (!resolvedUserId) {
      const adminUsers = await storage.getAdminUsers();
      const matched = adminUsers.find((u) => u.email?.trim().toLowerCase() === normalizedEmail);
      if (matched && matched.uid) {
        resolvedUserId = matched.uid;
      }
    }

    const updatedTeam = await storage.shareTeam(id, {
      email: normalizedEmail,
      userId: resolvedUserId,
      role: role || 'coach',
    });

    if (!updatedTeam) {
      return res.status(404).json({ error: 'Team not found' });
    }

    res.json({
      message: `Team successfully shared with ${email}`,
      team: updatedTeam,
      resolvedUserId,
      isPending: !resolvedUserId,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to share team', details: err.message });
  }
});

// DELETE /api/teams/:id/share/:memberIdOrEmail (Remove co-coach from shared team)
router.delete('/teams/:id/share/:memberIdOrEmail', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const memberIdOrEmail = req.params.memberIdOrEmail as string;
    const existing = await authorizeTeamAccess(req, res, id, {
      errorMsg: 'Access denied: You do not have permission to modify team sharing',
    });
    if (!existing) return;

    const updated = await storage.unshareTeam(id, memberIdOrEmail);
    if (!updated) {
      return res.status(404).json({ error: 'Team not found' });
    }

    res.json({
      message: `Member ${memberIdOrEmail} removed from team`,
      team: updated,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to unshare team', details: err.message });
  }
});

// POST /api/teams/:id/seasons (Add a season to a team)
router.post('/teams/:id/seasons', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await authorizeTeamAccess(req, res, id, {
      errorMsg: 'Access denied: Cannot add season to this team',
    });
    if (!existing) return;

    const { season } = req.body;
    if (!season || typeof season !== 'string' || !season.trim()) {
      return res.status(400).json({ error: 'Season name is required' });
    }

    const updatedTeam = await storage.addSeason(id, season.trim());
    res.status(201).json(updatedTeam);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to add season', details: err.message });
  }
});

// ================= Formations Endpoints =================

// GET /api/formations?teamSize=7
router.get('/formations', (req: Request, res: Response) => {
  try {
    const teamSize = req.query.teamSize ? parseInt(req.query.teamSize as string, 10) : 7;
    const formations = getFormationsForTeamSize(teamSize);
    res.json(formations);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch formations', details: err.message });
  }
});

// POST /api/teams/:id/formations (Create custom formation for a team)
router.post('/teams/:id/formations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const teamId = req.params.id as string;
    const team = await authorizeTeamAccess(req, res, teamId, {
      errorMsg: 'Access denied: Cannot add formations to this team',
    });
    if (!team) return;

    const formationData = req.body as Partial<Formation>;
    if (!formationData.name || !formationData.slots || formationData.slots.length === 0) {
      return res.status(400).json({ error: 'Formation name and slots are required' });
    }

    const newFormation: Formation = {
      id: formationData.id || `custom_${crypto.randomUUID()}`,
      name: formationData.name.trim(),
      teamSize: formationData.teamSize || team.settings.pitchPlayerCount,
      slots: formationData.slots,
      isCustom: true,
    };

    const customFormations = team.settings.customFormations || [];
    team.settings.customFormations = [...customFormations, newFormation];
    await storage.saveTeam(team);

    res.status(201).json(newFormation);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create custom formation', details: err.message });
  }
});

// ================= Players Endpoints (Scoped by teamId) =================

const resolvePlayerPositionsAndPercentages = (
  preferredPositions?: BroadPosition[],
  positionPercentages?: Partial<Record<BroadPosition, number>>
): {
  preferredPositions: BroadPosition[];
  positionPercentages?: Partial<Record<BroadPosition, number>>;
} => {
  const basePreferred: BroadPosition[] =
    preferredPositions && preferredPositions.length > 0 ? preferredPositions : ['Midfield'];
  if (!positionPercentages || Object.keys(positionPercentages).length === 0) {
    return { preferredPositions: basePreferred };
  }
  const normalized = normalizePositionPercentages(basePreferred, positionPercentages);
  const sorted = sortPreferredPositionsByPercentages(basePreferred, normalized);
  return { preferredPositions: sorted, positionPercentages: normalized };
};

// GET /api/players?teamId=...
router.get('/players', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const teamId = req.query.teamId as string | undefined;
    const userId = req.user?.uid;
    const verifiedEmail = getVerifiedUserEmail(req);

    if (teamId) {
      const team = await storage.getTeamById(teamId);
      if (team && userId && !storage.hasTeamAccess(team, userId, verifiedEmail)) {
        return res.status(403).json({ error: 'Access denied to team players' });
      }
      if (userId && !team) {
        return res.status(404).json({ error: 'Team not found' });
      }
      const players = await storage.getPlayers(teamId);
      return res.json(players.filter((p) => p.teamId === teamId));
    }

    // If no teamId, return only players belonging to user-accessible teams
    const accessibleTeams = await storage.getTeams(userId, verifiedEmail);
    const accessibleTeamIds = new Set(accessibleTeams.map((t) => t.id));
    const allPlayers = await storage.getPlayers();
    const filteredPlayers = allPlayers.filter((p) => p.teamId && accessibleTeamIds.has(p.teamId));
    res.json(filteredPlayers);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch players', details: err.message });
  }
});

// POST /api/players
router.post('/players', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const body = req.body as Partial<Player>;
    if (!body.name || !body.name.trim()) {
      return res.status(400).json({ error: 'Player name is required' });
    }
    if (!body.teamId || !body.teamId.trim()) {
      return res.status(400).json({ error: 'teamId is required' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, body.teamId.trim(), {
      errorMsg: 'Access denied: Cannot add players to this team',
    });
    if (!authorizedTeam) return;

    const resolvedPositions = resolvePlayerPositionsAndPercentages(
      body.preferredPositions,
      body.positionPercentages
    );

    const newPlayer: Player = {
      id: body.id || `p_${crypto.randomUUID()}`,
      teamId: body.teamId.trim(),
      name: body.name.trim(),
      squadNumber: body.squadNumber,
      preferredPositions: resolvedPositions.preferredPositions,
      ...(resolvedPositions.positionPercentages
        ? { positionPercentages: resolvedPositions.positionPercentages }
        : {}),
      specificPositions: body.specificPositions || [],
      isFixedPosition: body.isFixedPosition,
      fixedPosition: body.fixedPosition,
      unavailableDates: body.unavailableDates || [],
      signOnDate: body.signOnDate,
      leaveDate: body.leaveDate,
      matchesPlayed: body.matchesPlayed || 0,
      totalMinutesPlayed: body.totalMinutesPlayed || 0,
    };

    const saved = await storage.savePlayer(newPlayer);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create player', details: err.message });
  }
});

// POST /api/players/bulk (Bulk import players)
router.post('/players/bulk', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const { players: rawPlayers, teamId } = req.body as { players: Partial<Player>[]; teamId?: string };
    if (!Array.isArray(rawPlayers) || rawPlayers.length === 0) {
      return res.status(400).json({ error: 'Array of players is required' });
    }

    const resolvedTeamId = (teamId || rawPlayers[0]?.teamId || '').trim();
    if (!resolvedTeamId) {
      return res.status(400).json({ error: 'teamId is required for all players' });
    }

    // Prevent bulk cross-tenant injection via mismatched per-item teamId values
    const hasMismatchedTeamId = rawPlayers.some(
      (item) => item.teamId && item.teamId.trim() !== resolvedTeamId
    );
    if (hasMismatchedTeamId) {
      return res.status(403).json({ error: 'All bulk imported players must belong to the authorized teamId' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, resolvedTeamId, {
      errorMsg: 'Access denied: Cannot add players to this team',
    });
    if (!authorizedTeam) return;

    const createdPlayers: Player[] = rawPlayers.map((body) => {
      const resolvedPositions = resolvePlayerPositionsAndPercentages(
        body.preferredPositions && body.preferredPositions.length > 0
          ? body.preferredPositions
          : ['Midfield'],
        body.positionPercentages
      );
      return {
        id: body.id || `p_${crypto.randomUUID()}`,
        teamId: resolvedTeamId,
        name: (body.name || 'Unnamed Player').trim(),
        squadNumber: body.squadNumber,
        preferredPositions: resolvedPositions.preferredPositions,
        ...(resolvedPositions.positionPercentages
          ? { positionPercentages: resolvedPositions.positionPercentages }
          : {}),
        specificPositions: body.specificPositions || [],
        isFixedPosition: body.isFixedPosition,
        fixedPosition: body.fixedPosition,
        unavailableDates: body.unavailableDates || [],
        signOnDate: body.signOnDate,
        leaveDate: body.leaveDate,
        matchesPlayed: body.matchesPlayed || 0,
        totalMinutesPlayed: body.totalMinutesPlayed || 0,
        captainCount: body.captainCount || 0,
        playerOfTheMatchCount: body.playerOfTheMatchCount || 0,
      };
    });

    const saved = await storage.bulkSavePlayers(createdPlayers);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to bulk import players', details: err.message });
  }
});

// GET /api/players/:id
router.get('/players/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const player = await storage.getPlayerById(id);
    if (!player) {
      return res.status(404).json({ error: 'Player not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, player.teamId, {
      errorMsg: 'Access denied to this player',
    });
    if (!authorizedTeam) return;
    res.json(player);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch player', details: err.message });
  }
});

// PUT /api/players/:id
router.put('/players/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getPlayerById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Player not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify player on this team',
    });
    if (!authorizedTeam) return;

    const body = req.body as Partial<Player>;
    const hasIncomingPercentages = Object.prototype.hasOwnProperty.call(body, 'positionPercentages');
    const shouldResolvePercentages =
      hasIncomingPercentages ||
      (Boolean(existing.positionPercentages) && Array.isArray(body.preferredPositions));

    const updated: Player = {
      ...existing,
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      ...(body.squadNumber !== undefined ? { squadNumber: body.squadNumber } : {}),
      ...(Array.isArray(body.preferredPositions) ? { preferredPositions: body.preferredPositions } : {}),
      ...(Array.isArray(body.specificPositions) ? { specificPositions: body.specificPositions } : {}),
      ...(body.isFixedPosition !== undefined ? { isFixedPosition: Boolean(body.isFixedPosition) } : {}),
      ...(body.fixedPosition !== undefined ? { fixedPosition: body.fixedPosition } : {}),
      ...(Array.isArray(body.unavailableDates) ? { unavailableDates: body.unavailableDates } : {}),
      ...(body.signOnDate !== undefined ? { signOnDate: body.signOnDate } : {}),
      ...(body.leaveDate !== undefined ? { leaveDate: body.leaveDate } : {}),
      ...(typeof body.matchesPlayed === 'number' ? { matchesPlayed: body.matchesPlayed } : {}),
      ...(typeof body.totalMinutesPlayed === 'number' ? { totalMinutesPlayed: body.totalMinutesPlayed } : {}),
      ...(typeof body.captainCount === 'number' ? { captainCount: body.captainCount } : {}),
      ...(typeof body.playerOfTheMatchCount === 'number'
        ? { playerOfTheMatchCount: body.playerOfTheMatchCount }
        : {}),
      id,
      teamId: existing.teamId,
    };

    if (shouldResolvePercentages) {
      const resolvedPositions = resolvePlayerPositionsAndPercentages(
        updated.preferredPositions,
        hasIncomingPercentages ? body.positionPercentages : existing.positionPercentages
      );
      updated.preferredPositions = resolvedPositions.preferredPositions;
      if (resolvedPositions.positionPercentages) {
        updated.positionPercentages = resolvedPositions.positionPercentages;
      } else {
        delete updated.positionPercentages;
      }
    }

    const saved = await storage.savePlayer(updated);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update player', details: err.message });
  }
});

// DELETE /api/players/:id
router.delete('/players/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getPlayerById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Player not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot delete player from this team',
    });
    if (!authorizedTeam) return;

    const deleted = await storage.deletePlayer(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Player not found' });
    }
    res.json({ message: 'Player deleted successfully', id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete player', details: err.message });
  }
});

// ================= Fixtures Endpoints (Scoped by teamId) =================

// GET /api/fixtures?teamId=...
router.get('/fixtures', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const teamId = req.query.teamId as string | undefined;
    const userId = req.user?.uid;
    const verifiedEmail = getVerifiedUserEmail(req);

    if (teamId) {
      const team = await storage.getTeamById(teamId);
      if (team && userId && !storage.hasTeamAccess(team, userId, verifiedEmail)) {
        return res.status(403).json({ error: 'Access denied to team fixtures' });
      }
      if (userId && !team) {
        return res.status(404).json({ error: 'Team not found' });
      }
      const fixtures = await storage.getFixtures(teamId);
      const teamFixtures = fixtures.filter((f) => f.teamId === teamId);
      const reconciled = await storage.autoCompletePastFixtures(teamFixtures);
      return res.json(reconciled);
    }

    // If no teamId, return only fixtures belonging to user-accessible teams
    const accessibleTeams = await storage.getTeams(userId, verifiedEmail);
    const accessibleTeamIds = new Set(accessibleTeams.map((t) => t.id));
    const allFixtures = await storage.getFixtures();
    const filteredFixtures = allFixtures.filter((f) => f.teamId && accessibleTeamIds.has(f.teamId));
    const reconciled = await storage.autoCompletePastFixtures(filteredFixtures);
    res.json(reconciled);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch fixtures', details: err.message });
  }
});

// GET /api/fixtures/:id
router.get('/fixtures/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied to this fixture',
    });
    if (!authorizedTeam) return;
    const [reconciled] = await storage.autoCompletePastFixtures([fixture]);
    res.json(reconciled || fixture);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch fixture', details: err.message });
  }
});

// POST /api/fixtures
router.post('/fixtures', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const body = req.body as Partial<Fixture>;
    if (!body.opponent || !body.opponent.trim() || !body.date) {
      return res.status(400).json({ error: 'Opponent and date are required' });
    }
    if (!body.teamId || !body.teamId.trim()) {
      return res.status(400).json({ error: 'teamId is required' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, body.teamId.trim(), {
      errorMsg: 'Access denied: Cannot add fixtures to this team',
    });
    if (!authorizedTeam) return;

    const mapsUrlCheck = validateSafeMapsUrl(body.mapsUrl);
    if (!mapsUrlCheck.valid) {
      return res.status(400).json({ error: 'Invalid mapsUrl. Only https:// URLs are permitted.' });
    }

    const groundAddress = body.groundAddress?.trim();
    const mapsUrl =
      mapsUrlCheck.value ||
      (groundAddress
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(groundAddress)}`
        : undefined);

    const initialPotmIds = Array.isArray(body.playerOfTheMatchIds)
      ? Array.from(new Set(body.playerOfTheMatchIds.map((id: any) => String(id).trim()).filter(Boolean)))
      : body.playerOfTheMatchId
      ? [String(body.playerOfTheMatchId).trim()]
      : [];

    const newFixture: Fixture = {
      id: body.id || `fix_${crypto.randomUUID()}`,
      teamId: body.teamId.trim(),
      season: body.season || '2026/2027',
      date: body.date,
      kickOffTime: body.kickOffTime || '10:00',
      meetTime: body.meetTime || undefined,
      groundAddress: groundAddress || undefined,
      mapsUrl: mapsUrl || undefined,
      captainId: body.captainId || undefined,
      playerOfTheMatchId: initialPotmIds[0] || undefined,
      playerOfTheMatchIds: initialPotmIds.length > 0 ? initialPotmIds : undefined,
      opponent: body.opponent.trim(),
      venue: body.venue || 'Home',
      status: body.status || 'Upcoming',
      matchdaySquadCap: body.matchdaySquadCap ? Number(body.matchdaySquadCap) : undefined,
      pitchPlayerCount: body.pitchPlayerCount ? Number(body.pitchPlayerCount) : undefined,
      matchPeriodCount: body.matchPeriodCount ? Number(body.matchPeriodCount) : undefined,
      periodDurationMinutes: body.periodDurationMinutes ? Number(body.periodDurationMinutes) : undefined,
      formation: body.formation?.trim() || undefined,
      fixedPlayerPositions: body.fixedPlayerPositions || undefined,
      subTimingMode: body.subTimingMode || undefined,
      preserveLineupAcrossBreaks:
        body.preserveLineupAcrossBreaks !== undefined
          ? Boolean(body.preserveLineupAcrossBreaks)
          : undefined,
      midPeriodSubIntervalMinutes: body.midPeriodSubIntervalMinutes
        ? Number(body.midPeriodSubIntervalMinutes)
        : undefined,
    };

    const saved = await storage.saveFixture(newFixture);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create fixture', details: err.message });
  }
});

// PUT /api/fixtures/:id
router.put('/fixtures/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify fixture on this team',
    });
    if (!authorizedTeam) return;

    const mapsUrlCheck = validateSafeMapsUrl(req.body.mapsUrl);
    if (!mapsUrlCheck.valid) {
      return res.status(400).json({ error: 'Invalid mapsUrl. Only https:// URLs are permitted.' });
    }

    const groundAddress = req.body.groundAddress !== undefined ? req.body.groundAddress?.trim() : existing.groundAddress;
    const mapsUrl =
      mapsUrlCheck.value ||
      (groundAddress
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(groundAddress)}`
        : existing.mapsUrl);

    const matchdaySquadCap =
      req.body.matchdaySquadCap !== undefined
        ? (req.body.matchdaySquadCap ? Number(req.body.matchdaySquadCap) : undefined)
        : existing.matchdaySquadCap;

    const pitchPlayerCount =
      req.body.pitchPlayerCount !== undefined
        ? (req.body.pitchPlayerCount ? Number(req.body.pitchPlayerCount) : undefined)
        : existing.pitchPlayerCount;

    const matchPeriodCount =
      req.body.matchPeriodCount !== undefined
        ? (req.body.matchPeriodCount ? Number(req.body.matchPeriodCount) : undefined)
        : existing.matchPeriodCount;

    const periodDurationMinutes =
      req.body.periodDurationMinutes !== undefined
        ? (req.body.periodDurationMinutes ? Number(req.body.periodDurationMinutes) : undefined)
        : existing.periodDurationMinutes;

    const formation =
      req.body.formation !== undefined
        ? (req.body.formation?.trim() || undefined)
        : existing.formation;

    const fixedPlayerPositions =
      req.body.fixedPlayerPositions !== undefined
        ? req.body.fixedPlayerPositions
        : existing.fixedPlayerPositions;

    const subTimingMode =
      req.body.subTimingMode !== undefined
        ? (req.body.subTimingMode ? req.body.subTimingMode : undefined)
        : existing.subTimingMode;

    const preserveLineupAcrossBreaks =
      req.body.preserveLineupAcrossBreaks !== undefined
        ? (req.body.preserveLineupAcrossBreaks === null || req.body.preserveLineupAcrossBreaks === undefined
            ? undefined
            : Boolean(req.body.preserveLineupAcrossBreaks))
        : existing.preserveLineupAcrossBreaks;

    const midPeriodSubIntervalMinutes =
      req.body.midPeriodSubIntervalMinutes !== undefined
        ? (req.body.midPeriodSubIntervalMinutes ? Number(req.body.midPeriodSubIntervalMinutes) : undefined)
        : existing.midPeriodSubIntervalMinutes;

    const body = req.body as Partial<Fixture>;
    const updated: Fixture = {
      ...existing,
      ...(typeof body.season === 'string' ? { season: body.season } : {}),
      ...(typeof body.date === 'string' ? { date: body.date } : {}),
      ...(typeof body.kickOffTime === 'string' ? { kickOffTime: body.kickOffTime } : {}),
      ...(body.meetTime !== undefined ? { meetTime: body.meetTime || undefined } : {}),
      ...(body.captainId !== undefined ? { captainId: body.captainId || undefined } : {}),
      ...(body.playerOfTheMatchId !== undefined ? { playerOfTheMatchId: body.playerOfTheMatchId || undefined } : {}),
      ...(Array.isArray(body.playerOfTheMatchIds) ? { playerOfTheMatchIds: body.playerOfTheMatchIds } : {}),
      ...(typeof body.opponent === 'string' && body.opponent.trim() ? { opponent: body.opponent.trim() } : {}),
      ...(body.venue === 'Home' || body.venue === 'Away' || body.venue === 'Neutral' ? { venue: body.venue } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(typeof body.homeScore === 'number' ? { homeScore: body.homeScore } : {}),
      ...(typeof body.awayScore === 'number' ? { awayScore: body.awayScore } : {}),
      ...(Array.isArray(body.scorers) ? { scorers: body.scorers } : {}),
      ...(body.isLive !== undefined ? { isLive: Boolean(body.isLive) } : {}),
      matchdaySquadCap,
      pitchPlayerCount,
      matchPeriodCount,
      periodDurationMinutes,
      formation,
      fixedPlayerPositions,
      subTimingMode,
      preserveLineupAcrossBreaks,
      midPeriodSubIntervalMinutes,
      groundAddress: groundAddress || undefined,
      mapsUrl: mapsUrl || undefined,
      id,
      teamId: existing.teamId,
    };

    let saved = await storage.saveFixture(updated);
    if (saved.status === 'Completed' || saved.status === 'Played') {
      const resMinutes = await storage.applyFixtureMinutes(saved);
      saved = resMinutes.fixture;
    }
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update fixture', details: err.message });
  }
});

// PUT /api/fixtures/:id/fixed-positions (Lock/unlock players in position all match)
router.put('/fixtures/:id/fixed-positions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const { fixedPlayerPositions } = req.body as { fixedPlayerPositions?: Record<string, string> };
    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify fixture fixed positions',
    });
    if (!authorizedTeam) return;

    existing.fixedPlayerPositions = fixedPlayerPositions;
    if (existing.matchSquad) {
      existing.matchSquad.fixedPlayerPositions = fixedPlayerPositions;
    }
    const saved = await storage.saveFixture(existing);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update fixed positions', details: err.message });
  }
});

// PUT /api/fixtures/:id/captain
router.put('/fixtures/:id/captain', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const { captainId } = req.body as { captainId?: string };
    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify fixture captain',
    });
    if (!authorizedTeam) return;

    existing.captainId = captainId;
    const saved = await storage.saveFixture(existing);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update match captain', details: err.message });
  }
});

// PUT /api/fixtures/:id/player-of-the-match
router.put('/fixtures/:id/player-of-the-match', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const { playerOfTheMatchId, playerOfTheMatchIds } = req.body as {
      playerOfTheMatchId?: string;
      playerOfTheMatchIds?: string[];
    };
    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify player of the match',
    });
    if (!authorizedTeam) return;

    const normalizedPotmIds = Array.isArray(playerOfTheMatchIds)
      ? Array.from(new Set(playerOfTheMatchIds.map((pid) => String(pid).trim()).filter(Boolean)))
      : playerOfTheMatchId
      ? [String(playerOfTheMatchId).trim()]
      : [];
    existing.playerOfTheMatchIds = normalizedPotmIds.length > 0 ? normalizedPotmIds : undefined;
    existing.playerOfTheMatchId = normalizedPotmIds[0] || undefined;
    const saved = await storage.saveFixture(existing);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update player of the match', details: err.message });
  }
});

// DELETE /api/fixtures/:id
router.delete('/fixtures/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot delete fixture on this team',
    });
    if (!authorizedTeam) return;

    const deleted = await storage.deleteFixture(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    res.json({ message: 'Fixture deleted successfully', id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete fixture', details: err.message });
  }
});

// PUT /api/fixtures/:id/squad (Manual overrides and lineup updates)
router.put('/fixtures/:id/squad', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const matchSquad = req.body as MatchSquad;
    if (!matchSquad || !matchSquad.lineupsByPeriod) {
      return res.status(400).json({ error: 'Invalid match squad payload' });
    }

    const existingFixture = await storage.getFixtureById(id);
    if (!existingFixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, existingFixture.teamId, {
      errorMsg: 'Access denied: Cannot modify fixture squad',
    });
    if (!authorizedTeam) return;

    const players = await storage.getPlayers(existingFixture.teamId);
    const settings = await storage.getSettings(existingFixture.teamId);
    const reconciledSquad = reconcileMatchSquadPlannedSubs(
      existingFixture,
      matchSquad,
      players,
      settings
    );

    const updatedFixture = await storage.updateMatchSquad(id, reconciledSquad);
    if (!updatedFixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    res.json(updatedFixture);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update match squad', details: err.message });
  }
});

// POST /api/fixtures/:id/auto-rotate
router.post('/fixtures/:id/auto-rotate', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied: Cannot generate rotation for this fixture',
    });
    if (!authorizedTeam) return;

    // Get players for this fixture's team
    const players = await storage.getPlayers(fixture.teamId);
    const settings = await storage.getSettings(fixture.teamId);
    const selectedPlayerIds = req.body.selectedPlayerIds as string[] | undefined;

    const generatedSquad = generateFairRotation(fixture, players, settings, selectedPlayerIds);
    const updatedFixture = await storage.updateMatchSquad(id, generatedSquad);

    res.json({
      message: 'Fair rotation generated successfully',
      matchSquad: generatedSquad,
      fixture: updatedFixture,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate fair rotation', details: err.message });
  }
});

// POST /api/fixtures/:id/early-departure (Dynamic Sub Rebalancer for mid-match injury / departure)
router.post('/fixtures/:id/early-departure', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied: Cannot modify fixture for this team',
    });
    if (!authorizedTeam) return;

    if (!fixture.matchSquad) {
      return res.status(400).json({ error: 'Match squad has not been generated for this fixture yet' });
    }

    const {
      departedPlayerId,
      departurePeriod,
      minute,
      matchMinute,
      reason = 'injured',
      replacementPlayerId,
    } = req.body;

    if (!departedPlayerId || typeof departurePeriod !== 'number') {
      return res.status(400).json({ error: 'departedPlayerId and departurePeriod are required' });
    }

    const players = await storage.getPlayers(fixture.teamId);
    const settings = await storage.getSettings(fixture.teamId);

    const departedPlayer = players.find((p) => p.id === departedPlayerId);
    const replacementPlayer = replacementPlayerId
      ? players.find((p) => p.id === replacementPlayerId)
      : undefined;

    const duration = fixture.periodDurationMinutes || settings.periodDurationMinutes || 25;

    // Calculate pro-rated minutes for departed player
    const priorCompletedPeriods = fixture.matchSquad.lineupsByPeriod.filter(
      (l) => l.period < departurePeriod && l.onPitch.some((op) => op.playerId === departedPlayerId)
    ).length;
    const priorMinutes = priorCompletedPeriods * duration;

    const currentLineup = fixture.matchSquad.lineupsByPeriod.find((l) => l.period === departurePeriod);
    const wasOnPitch = Boolean(currentLineup?.onPitch.some((op) => op.playerId === departedPlayerId));

    const exitMinInPeriod = wasOnPitch
      ? typeof minute === 'number' && minute >= 0
        ? Math.min(duration, Math.max(1, Math.round(minute)))
        : duration
      : 0;

    const proRatedMinutes = priorMinutes + exitMinInPeriod;

    const calcMatchMinute =
      typeof matchMinute === 'number' && matchMinute >= 0
        ? Math.round(matchMinute)
        : (departurePeriod - 1) * duration + exitMinInPeriod;

    const departureEntry: EarlyDeparture = {
      playerId: departedPlayerId,
      playerName: departedPlayer?.name || 'Player',
      period: departurePeriod,
      minute: exitMinInPeriod,
      matchMinute: calcMatchMinute,
      reason: reason as 'injured' | 'left_early' | 'unwell',
      replacedByPlayerId: replacementPlayerId,
      replacedByPlayerName: replacementPlayer?.name,
      departedAt: new Date().toISOString(),
      proRatedMinutes,
    };

    // Rebalance remaining periods using the dynamic sub rebalancer engine
    const rebalancedSquad = rebalanceRemainingPeriods(
      fixture,
      players,
      settings,
      departedPlayerId,
      departurePeriod,
      replacementPlayerId
    );

    // Record departure in earlyDepartures on fixture
    const existingDepartures = (fixture.earlyDepartures || []).filter(
      (d) => d.playerId !== departedPlayerId
    );
    fixture.earlyDepartures = [...existingDepartures, departureEntry];
    fixture.matchSquad = rebalancedSquad;

    // Audit log entry in live match state subLog
    const minStr = String(Math.floor(calcMatchMinute)).padStart(2, '0');
    const timeFormatted = `${minStr}:00`;
    const actionDesc =
      wasOnPitch && replacementPlayer
        ? `🚨 INJURY / DEPARTURE: ${departureEntry.playerName} off (${departureEntry.reason}) ➡️ ON: ${replacementPlayer.name}`
        : `🚨 EARLY DEPARTURE: ${departureEntry.playerName} departed match (${departureEntry.reason})`;

    const subLogEntry = {
      id: `dep_${crypto.randomUUID()}`,
      minute: calcMatchMinute,
      time: timeFormatted,
      period: departurePeriod,
      offPlayerId: departedPlayerId,
      offPlayerName: departureEntry.playerName,
      onPlayerId: replacementPlayerId || '',
      onPlayerName: replacementPlayer?.name || '',
      text: actionDesc,
      timestamp: new Date().toISOString(),
    };

    if (fixture.liveMatchState) {
      fixture.liveMatchState.subLog = [subLogEntry, ...(fixture.liveMatchState.subLog || [])];
    } else {
      fixture.liveMatchState = {
        isRunning: false,
        currentPeriod: departurePeriod,
        elapsedSeconds: 0,
        subLog: [subLogEntry],
      };
    }

    const updatedFixture = await storage.saveFixture(fixture);

    res.json({
      message: 'Dynamic sub rebalancing completed successfully',
      earlyDeparture: departureEntry,
      matchSquad: rebalancedSquad,
      fixture: updatedFixture,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to process early departure and rebalance', details: err.message });
  }
});

// GET /api/fixtures/:id/stats
router.get('/fixtures/:id/stats', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied to fixture stats',
    });
    if (!authorizedTeam) return;
    if (!fixture.matchSquad) {
      return res.status(400).json({ error: 'Match squad has not been generated for this fixture yet' });
    }

    const players = await storage.getPlayers(fixture.teamId);
    const settings = await storage.getSettings(fixture.teamId);
    const stats = calculateMatchStats(fixture.matchSquad, players, settings, fixture.postMatchRecording, fixture);

    res.json({
      fixtureId: fixture.id,
      stats,
      targetPercent: settings.targetGameTimePercent,
      periodCount: fixture.matchPeriodCount || settings.matchPeriodCount,
      periodDuration: fixture.periodDurationMinutes || settings.periodDurationMinutes,
      pitchPlayerCount: fixture.pitchPlayerCount || settings.pitchPlayerCount,
      postMatchRecording: fixture.postMatchRecording,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to calculate stats', details: err.message });
  }
});

// PUT /api/fixtures/:id/post-match (Record actual in-game time or default 100% full credit)
router.put('/fixtures/:id/post-match', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const recording = req.body as PostMatchRecording;

    const existing = await storage.getFixtureById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot save post-match recording for this team',
    });
    if (!authorizedTeam) return;

    if (
      !recording ||
      (recording.trackingMode !== 'exact' && recording.trackingMode !== 'full_credit')
    ) {
      return res.status(400).json({ error: 'Invalid post-match recording payload. trackingMode required.' });
    }

    const sanitizedRecording = sanitizePostMatchRecording(recording);
    const updated = await storage.updatePostMatchRecording(id, sanitizedRecording);
    if (!updated) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    res.json({
      message: 'Post-match playing time saved successfully',
      fixture: updated.fixture,
      updatedPlayers: updated.updatedPlayers,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to save post-match recording', details: err.message });
  }
});

// PUT /api/fixtures/:id/score (Record final score and goal scorers or live-match updates)
router.put('/fixtures/:id/score', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied: only authorised coaches or organisers can record match scores',
    });
    if (!authorizedTeam) return;

    const { homeScore, awayScore, scorers, status, isLive } = req.body as {
      homeScore: number;
      awayScore: number;
      scorers?: GoalScorer[];
      status?: Fixture['status'];
      isLive?: boolean;
    };

    // Validation: scores must be non-negative integers
    if (typeof homeScore !== 'number' || isNaN(homeScore) || homeScore < 0 || !Number.isInteger(homeScore)) {
      return res.status(400).json({ error: 'Home score must be a non-negative whole integer (>= 0)' });
    }
    if (typeof awayScore !== 'number' || isNaN(awayScore) || awayScore < 0 || !Number.isInteger(awayScore)) {
      return res.status(400).json({ error: 'Away score must be a non-negative whole integer (>= 0)' });
    }

    // Validation: scorers array and counts per team
    const validScorers: GoalScorer[] = [];
    if (scorers !== undefined) {
      if (!Array.isArray(scorers)) {
        return res.status(400).json({ error: 'Scorers must be provided as an array' });
      }

      for (let i = 0; i < scorers.length; i++) {
        const s = scorers[i];
        if (!s || (s.team !== 'home' && s.team !== 'away')) {
          return res.status(400).json({ error: `Scorer at index ${i} must have a valid team ('home' or 'away')` });
        }
        if (s.minute !== undefined && s.minute !== null && s.minute !== '') {
          const minuteStr = String(s.minute).trim();
          // Allow numeric or stoppage time formats like '45', '45+2', '90+4'
          const minuteRegex = /^\d+(\+\d+)?$/;
          if (!minuteRegex.test(minuteStr)) {
            return res.status(400).json({
              error: `Invalid goal minute '${s.minute}' at index ${i}. Must be numeric (e.g. 15) or stoppage time (e.g. 45+2)`,
            });
          }
        }
        validScorers.push({
          id: s.id || `scorer_${crypto.randomUUID()}`,
          playerId: s.playerId?.trim() || undefined,
          playerName: s.playerName?.trim() || undefined,
          team: s.team,
          minute: s.minute !== undefined && s.minute !== null && s.minute !== '' ? String(s.minute).trim() : undefined,
          isOwnGoal: Boolean(s.isOwnGoal),
        });
      }

      const homeScorerCount = validScorers.filter((s) => s.team === 'home').length;
      const awayScorerCount = validScorers.filter((s) => s.team === 'away').length;

      if (homeScorerCount > homeScore) {
        return res.status(400).json({
          error: `Total home scorers (${homeScorerCount}) cannot exceed entered home score (${homeScore})`,
        });
      }
      if (awayScorerCount > awayScore) {
        return res.status(400).json({
          error: `Total away scorers (${awayScorerCount}) cannot exceed entered away score (${awayScore})`,
        });
      }
    }

    const updated = await storage.updateFixtureScore(id, {
      homeScore,
      awayScore,
      scorers: validScorers,
      status:
        status ||
        (isLive
          ? 'In Progress'
          : fixture.status === 'Upcoming' || fixture.status === 'In Progress'
          ? 'Completed'
          : fixture.status),
      isLive: isLive !== undefined ? isLive : false,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    let updatedPlayers: Player[] | undefined;
    if (updated.status === 'Completed' || updated.status === 'Played') {
      updatedPlayers = await storage.getPlayers(updated.teamId);
    }

    res.json({
      message: 'Fixture score and goal scorers saved successfully',
      fixture: updated,
      updatedPlayers,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to save fixture score', details: err.message });
  }
});

// PUT /api/fixtures/:id/live-state (Persist live match timer, period timestamps, substitutions, and running state)
router.put('/fixtures/:id/live-state', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied: only authorised coaches or organisers can update live match state',
    });
    if (!authorizedTeam) return;

    // Body can be { liveMatchState: LiveMatchState, matchSquad?: MatchSquad } or directly LiveMatchState
    const payload = req.body;
    const liveMatchState: LiveMatchState = payload?.liveMatchState || payload;
    const matchSquad: MatchSquad | undefined = payload?.matchSquad;

    if (!liveMatchState || typeof liveMatchState !== 'object') {
      return res.status(400).json({ error: 'Live match state payload is required' });
    }

    if (matchSquad && matchSquad.lineupsByPeriod) {
      await storage.updateMatchSquad(id, matchSquad);
    }

    const existingFixture = await storage.getFixtureById(id);
    const settings = existingFixture ? await storage.getSettings(existingFixture.teamId) : undefined;
    const periodDurationMins =
      existingFixture?.periodDurationMinutes || settings?.periodDurationMinutes || 25;
    const { state: clampedLiveState } = clampLiveMatchStateTimers(
      liveMatchState,
      periodDurationMins
    );

    const updated = await storage.updateLiveMatchState(id, clampedLiveState);
    if (!updated) {
      return res.status(404).json({ error: 'Fixture not found' });
    }

    res.json({
      message: 'Live match state persisted successfully',
      fixture: updated,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update live match state', details: err.message });
  }
});

// GET /api/fixtures/:id/live-status (Lightweight polling heartbeat with ETag / 304 conditional support)
router.get('/fixtures/:id/live-status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    let fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied to fixture live status',
    });
    if (!authorizedTeam) return;

    if (fixture.liveMatchState) {
      const settings = await storage.getSettings(fixture.teamId);
      const periodDurationMins =
        fixture.periodDurationMinutes || settings?.periodDurationMinutes || 25;
      const { state: clampedState, didAutoStop } = clampLiveMatchStateTimers(
        fixture.liveMatchState,
        periodDurationMins
      );
      if (didAutoStop) {
        const persisted = await storage.updateLiveMatchState(id, clampedState);
        if (persisted) fixture = persisted;
      }
    }

    // Determine normalized match runtime status
    let status: LiveStatusResponse['status'] = 'upcoming';
    if (fixture.status === 'Completed' || fixture.status === 'Played') {
      status = 'completed';
    } else if (fixture.liveMatchState?.isRunning) {
      status = 'live';
    } else if (
      fixture.liveMatchState &&
      !fixture.liveMatchState.isRunning &&
      ((fixture.liveMatchState.elapsedSeconds || 0) > 0 || (fixture.liveMatchState.currentPeriod || 1) > 1)
    ) {
      status = 'paused';
    } else if (fixture.status === 'In Progress' || fixture.isLive) {
      status = 'live';
    } else {
      status = 'upcoming';
    }

    const period = fixture.liveMatchState?.currentPeriod ?? 1;
    const homeScore = fixture.homeScore ?? 0;
    const awayScore = fixture.awayScore ?? 0;
    const periodStartedAt = fixture.liveMatchState?.startedAt
      ? new Date(fixture.liveMatchState.startedAt).getTime()
      : null;
    const version = fixture.version ?? 1;
    const updatedAt =
      fixture.updatedAt ||
      fixture.liveMatchState?.updatedAt ||
      (fixture.date ? new Date(fixture.date).toISOString() : new Date().toISOString());

    // Generate ETag based on fixture ID, version, and updatedAt timestamp
    const timestampMs = new Date(updatedAt).getTime();
    const etag = `W/"${fixture.id}-${version}-${timestampMs}"`;

    // Authenticated / Private Caching Headers (avoid shared public CDN cross-tenant leaks in production)
    res.setHeader(
      'Cache-Control',
      process.env.NODE_ENV === 'production'
        ? 'private, max-age=1, must-revalidate'
        : 'public, max-age=1, s-maxage=3, stale-while-revalidate=2'
    );
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    res.setHeader('ETag', etag);
    res.setHeader('Access-Control-Expose-Headers', 'ETag');

    // HTTP Conditional Request Handling (If-None-Match)
    const clientEtag = req.headers['if-none-match'];
    if (clientEtag) {
      const cleanClient = clientEtag.replace(/^W\//, '').replace(/"/g, '').trim();
      const cleanServer = etag.replace(/^W\//, '').replace(/"/g, '').trim();
      if (cleanClient === cleanServer || clientEtag === etag) {
        return res.status(304).end();
      }
    }

    const payload: LiveStatusResponse = {
      status,
      period,
      homeScore,
      awayScore,
      periodStartedAt,
      version,
      updatedAt,
    };

    return res.status(200).json(payload);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch live match status', details: err.message });
  }
});

// GET /api/fixtures/:id/suggested-subs (Sideline substitution guide by interval)
router.get('/fixtures/:id/suggested-subs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const interval = req.query.interval ? parseInt(req.query.interval as string, 10) : 10;
    const rawSubsPerWindow = req.query.subsPerWindow as string | undefined;
    let subsPerWindow: SubsPerWindowOption = 'auto';
    if (rawSubsPerWindow === 'all_bench' || rawSubsPerWindow === 'auto') {
      subsPerWindow = rawSubsPerWindow;
    } else if (rawSubsPerWindow) {
      const parsedCount = parseInt(rawSubsPerWindow, 10);
      if (!isNaN(parsedCount) && parsedCount >= 1) {
        subsPerWindow = parsedCount;
      }
    }
    const ensureEveryoneSubbedOnce = req.query.ensureEveryoneSubbedOnce === 'true';
    const rawFromPeriod = req.query.fromPeriod ? parseInt(req.query.fromPeriod as string, 10) : NaN;
    const rawFromMinute = req.query.fromMinute ? parseInt(req.query.fromMinute as string, 10) : NaN;
    const fromPeriod = !isNaN(rawFromPeriod) && rawFromPeriod >= 1 ? rawFromPeriod : undefined;
    const fromMinute = !isNaN(rawFromMinute) && rawFromMinute >= 0 ? rawFromMinute : undefined;

    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied to suggested substitutions',
    });
    if (!authorizedTeam) return;

    const players = await storage.getPlayers(fixture.teamId);
    const settings = await storage.getSettings(fixture.teamId);
    const plans = generateSuggestedSubstitutions(fixture, players, settings, interval, {
      subsPerWindow,
      ensureEveryoneSubbedOnce,
      ...(fromPeriod !== undefined ? { fromPeriod } : {}),
      ...(fromMinute !== undefined ? { fromMinute } : {}),
    });

    res.json({
      fixtureId: fixture.id,
      interval,
      subsPerWindow,
      ensureEveryoneSubbedOnce,
      plans,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate suggested substitutions', details: err.message });
  }
});

// GET /api/fixtures/:id/export/whatsapp
router.get('/fixtures/:id/export/whatsapp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const fixture = await storage.getFixtureById(id);
    if (!fixture) {
      return res.status(404).json({ error: 'Fixture not found' });
    }
    const authorizedTeam = await authorizeTeamAccess(req, res, fixture.teamId, {
      errorMsg: 'Access denied to fixture announcement',
    });
    if (!authorizedTeam) return;

    const players = await storage.getPlayers(fixture.teamId);
    const settings = await storage.getSettings(fixture.teamId);
    const announcementText = generateWhatsAppAnnouncement(fixture, players, settings);

    res.json({
      fixtureId: fixture.id,
      announcement: announcementText,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate announcement', details: err.message });
  }
});

// GET /api/changelog (Public changelog endpoint with cache-control)
router.get('/changelog', async (_req: Request, res: Response) => {
  try {
    const changelog = getChangelogData();
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json(changelog);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve changelog', details: err.message });
  }
});

// ================= User Onboarding Endpoints =================

// GET /api/user/onboarding
router.get('/user/onboarding', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const uid = req.user?.uid;
    if (!uid) {
      return res.json({ onboarding: DEFAULT_ONBOARDING_STATE });
    }
    const onboarding = await storage.getUserOnboarding(uid);
    res.json({ onboarding });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve onboarding state', details: err.message });
  }
});

// POST /api/user/onboarding
router.post('/user/onboarding', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const uid = req.user?.uid;
    const body = req.body as Partial<UserOnboardingState>;

    if (body.hasCompletedWizard !== undefined && typeof body.hasCompletedWizard !== 'boolean') {
      return res.status(400).json({ error: 'hasCompletedWizard must be a boolean' });
    }
    if (body.hasSeenTour !== undefined && typeof body.hasSeenTour !== 'boolean') {
      return res.status(400).json({ error: 'hasSeenTour must be a boolean' });
    }
    if (body.completedSteps !== undefined && !Array.isArray(body.completedSteps)) {
      return res.status(400).json({ error: 'completedSteps must be an array' });
    }

    if (!uid) {
      const onboarding: UserOnboardingState = {
        ...DEFAULT_ONBOARDING_STATE,
        ...body,
      };
      return res.json({ onboarding });
    }

    const onboarding = await storage.saveUserOnboarding(uid, body);
    res.json({ onboarding });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update onboarding state', details: err.message });
  }
});

// ================= Account & Personal Data Deletion (GDPR & App Store Compliance) =================

// DELETE /api/account/me (also aliased at /api/users/me)
const handleAccountDeletion = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user?.uid;
    const email = req.user?.email;
    if (!uid) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Safety restriction: prevent accidental self-deletion of active platform super-admin in production
    if (isSuperAdminUser(req.user) && process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        error: 'Safety restriction: Cannot delete the active Platform Super-Administrator account.',
      });
    }

    // 1. Cancel any active/recurring Stripe subscription immediately before purging user records
    let canceledStripeSubscriptionId: string | undefined;
    try {
      const existingUser = await storage.getAdminUserByUid(uid);
      const sub = existingUser?.subscription;
      const stripeSubId = sub?.stripeSubscriptionId;
      const cancelableStatus =
        sub?.status === 'active' || sub?.status === 'trialing' || sub?.status === 'past_due';
      if (stripeSubId && cancelableStatus) {
        const stripeClient = getStripeClient();
        if (stripeClient?.subscriptions?.cancel) {
          await stripeClient.subscriptions.cancel(stripeSubId);
          canceledStripeSubscriptionId = stripeSubId;
        }
      }
    } catch (stripeErr: any) {
      console.warn(`Stripe subscription cancel notice during account deletion for ${uid}:`, stripeErr?.message || stripeErr);
    }

    // 2. Permanently delete all teams, squad players, match fixtures, lineups, and user records
    const details = await storage.deleteUserAccount(uid, email);

    // 3. Delete user identity from Firebase Authentication
    try {
      await getAuth().deleteUser(uid);
    } catch (authErr: any) {
      // In dev or test environments with mock tokens or mock users, ignore if user not found
      console.warn(`Firebase Auth user deletion notice for ${uid}:`, authErr?.message || authErr);
    }

    res.json({
      success: true,
      message: 'Account and all associated personal data have been permanently deleted.',
      details: {
        ...details,
        ...(canceledStripeSubscriptionId ? { canceledStripeSubscriptionId } : {}),
      },
    });
  } catch (err: any) {
    console.error('Account deletion error:', err);
    res.status(500).json({ error: 'Failed to delete account', details: err.message });
  }
};

router.delete('/account/me', requireAuth, handleAccountDeletion);
router.delete('/users/me', requireAuth, handleAccountDeletion);

// ================= Training Session Designer Endpoints (Team-Scoped & Coach-Private) =================

// GET /api/teams/:teamId/training-sessions?lookback=1|3|5|all
router.get('/teams/:teamId/training-sessions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const teamId = req.params.teamId as string;
    const authorizedTeam = await authorizeTeamAccess(req, res, teamId, {
      errorMsg: 'Access denied: Cannot view training sessions for this team',
    });
    if (!authorizedTeam) return;

    const rawLookback = String(req.query.lookback || '5').toLowerCase();
    let lookback: number | 'all' = 5;
    if (rawLookback === 'all') {
      lookback = 'all';
    } else {
      const parsed = parseInt(rawLookback, 10);
      if (!isNaN(parsed) && parsed >= 1) {
        lookback = Math.min(50, parsed);
      }
    }

    const [sessions, fixtures] = await Promise.all([
      storage.getTrainingSessions(teamId),
      storage.getFixtures(teamId),
    ]);
    const trends = computeTeamImprovementTrends(fixtures, sessions, lookback);

    res.json({ sessions, trends });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load training sessions', details: err.message });
  }
});

// POST /api/teams/:teamId/training-sessions
router.post('/teams/:teamId/training-sessions', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const teamId = req.params.teamId as string;
    const authorizedTeam = await authorizeTeamAccess(req, res, teamId, {
      errorMsg: 'Access denied: Cannot create training sessions for this team',
    });
    if (!authorizedTeam) return;

    const result = sanitizeTrainingSessionPayload(req.body, teamId);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    const saved = await storage.saveTrainingSession(result.session);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create training session', details: err.message });
  }
});

// PUT /api/training-sessions/:id
router.put('/training-sessions/:id', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getTrainingSessionById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Training session not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot modify this training session',
    });
    if (!authorizedTeam) return;

    const result = sanitizeTrainingSessionPayload(req.body, existing.teamId, existing);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    const saved = await storage.saveTrainingSession(result.session);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update training session', details: err.message });
  }
});

// DELETE /api/training-sessions/:id
router.delete('/training-sessions/:id', requireActiveSubscription, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireAuthInProduction(req, res)) return;
    const id = req.params.id as string;
    const existing = await storage.getTrainingSessionById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Training session not found' });
    }

    const authorizedTeam = await authorizeTeamAccess(req, res, existing.teamId, {
      errorMsg: 'Access denied: Cannot delete this training session',
    });
    if (!authorizedTeam) return;

    await storage.deleteTrainingSession(id);
    res.json({ message: 'Training session deleted successfully', id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete training session', details: err.message });
  }
});

export default router;
