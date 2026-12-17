import React, { Suspense } from 'react';
import {
  createRouter,
  createRoute,
  createRootRoute,
} from '@tanstack/react-router';
import { RootLayout } from './RootLayout';
import { LandingPage } from './pages/LandingPage';

const PageLoader: React.FC = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3">
    <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin motion-reduce:animate-none" />
    <span className="text-xs text-slate-400 font-medium">Loading view…</span>
  </div>
);

// Lazy-load authenticated dashboards and standalone secondary pages for optimal Core Web Vitals
const LazyLineupPage = React.lazy(() => import('./pages/LineupPage').then((m) => ({ default: m.LineupPage })));
const LazyMatrixPage = React.lazy(() => import('./pages/MatrixPage').then((m) => ({ default: m.MatrixPage })));
const LazySquadPage = React.lazy(() => import('./pages/SquadPage').then((m) => ({ default: m.SquadPage })));
const LazyFixturesPage = React.lazy(() => import('./pages/FixturesPage').then((m) => ({ default: m.FixturesPage })));
const LazyTrainingPage = React.lazy(() => import('./pages/TrainingPage').then((m) => ({ default: m.TrainingPage })));
const LazyStatsPage = React.lazy(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })));
const LazyTeamDashboardPage = React.lazy(() => import('./pages/TeamDashboardPage').then((m) => ({ default: m.TeamDashboardPage })));
const LazyTeamsPage = React.lazy(() => import('./pages/TeamsPage').then((m) => ({ default: m.TeamsPage })));
const LazyCalculatorPage = React.lazy(() => import('./pages/CalculatorPage').then((m) => ({ default: m.CalculatorPage })));
const LazyFeaturesPage = React.lazy(() => import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage })));
const LazyRulesPage = React.lazy(() => import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })));
const LazyGuidePage = React.lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const LazyPrivacyPage = React.lazy(() => import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })));
const LazyTermsPage = React.lazy(() => import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })));
const LazyDeleteAccountPage = React.lazy(() => import('./pages/DeleteAccountPage').then((m) => ({ default: m.DeleteAccountPage })));

const withSuspense = (Component: React.ComponentType) => () => (
  <Suspense fallback={<PageLoader />}>
    <Component />
  </Suspense>
);

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: LandingPage,
});

const calculatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/calculator',
  component: withSuspense(LazyCalculatorPage),
});

const featuresRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/features',
  component: withSuspense(LazyFeaturesPage),
});

const rulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/rules',
  component: withSuspense(LazyRulesPage),
});

const guideRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/guide',
  component: withSuspense(LazyGuidePage),
});

const lineupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/lineup',
  component: withSuspense(LazyLineupPage),
});

const matrixRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/matrix',
  component: withSuspense(LazyMatrixPage),
});

const squadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/squad',
  component: withSuspense(LazySquadPage),
});

const fixturesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/fixtures',
  component: withSuspense(LazyFixturesPage),
});

const trainingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/training',
  component: withSuspense(LazyTrainingPage),
});

const statsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stats',
  component: withSuspense(LazyStatsPage),
});

const teamDashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/team-dashboard',
  component: withSuspense(LazyTeamDashboardPage),
});

const dashboardAliasRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  component: withSuspense(LazyTeamDashboardPage),
});

const teamsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams',
  component: withSuspense(LazyTeamsPage),
});

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: withSuspense(LazyPrivacyPage),
});

const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: withSuspense(LazyTermsPage),
});

const deleteAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/delete-account',
  component: withSuspense(LazyDeleteAccountPage),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  calculatorRoute,
  featuresRoute,
  rulesRoute,
  guideRoute,
  lineupRoute,
  matrixRoute,
  squadRoute,
  fixturesRoute,
  trainingRoute,
  statsRoute,
  teamDashboardRoute,
  dashboardAliasRoute,
  teamsRoute,
  privacyRoute,
  termsRoute,
  deleteAccountRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

