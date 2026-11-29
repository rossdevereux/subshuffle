import React from 'react';
import { WebPlannerHandoffScreen } from '../../src/components/WebPlannerHandoffScreen';

export default function MatrixScreen() {
  return (
    <WebPlannerHandoffScreen
      icon="📊"
      title="Rotation Matrix & Post-Match Minutes"
      description="Pre-match rotation matrices, fair-play balance checks, and post-match minute overrides are managed in the full SubShuffle Web Planner."
      bullets={[
        'Inspect period-by-period player positions and target game time %',
        'Override actual minutes played after the match',
        'Changes sync automatically to your Live Match touchline app',
      ]}
    />
  );
}
