import React from 'react';
import { WebPlannerHandoffScreen } from '../../src/components/WebPlannerHandoffScreen';

export default function FixturesScreen() {
  return (
    <WebPlannerHandoffScreen
      icon="📅"
      title="Fixtures & Match Preparation"
      description="Create upcoming fixtures, configure formations, auto-rotate starting lineups, and generate rolling substitution plans in the SubShuffle Web Planner."
      bullets={[
        'Schedule upcoming Home & Away fixtures with kick-off & meet times',
        'Auto-rotate fair lineups across halves or quarters',
        'Sync your prepared fixture to run the touchline clock on mobile',
      ]}
    />
  );
}
