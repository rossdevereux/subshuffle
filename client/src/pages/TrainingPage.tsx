import React, { lazy, Suspense } from 'react';
import { PageLoadingSkeleton } from '../components/PageLoadingSkeleton';

const TrainingSessionPlanner = lazy(() =>
  import('../components/TrainingSessionPlanner').then((m) => ({
    default: m.TrainingSessionPlanner,
  }))
);

export const TrainingPage: React.FC = () => {
  return (
    <Suspense fallback={<PageLoadingSkeleton label="Loading Training Planner..." />}>
      <TrainingSessionPlanner />
    </Suspense>
  );
};
