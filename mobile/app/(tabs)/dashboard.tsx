import React from 'react';
import { WebPlannerHandoffScreen } from '../../src/components/WebPlannerHandoffScreen';

export default function SeasonDashboardScreen() {
  return (
    <WebPlannerHandoffScreen
      icon="🏆"
      title="Season Dashboard & Leaderboards"
      description="Explore season win/draw/loss records, goal scorer leaderboards, Player of the Match tallies, and cumulative playing time fairness on SubShuffle Web."
      bullets={[
        'Season W/D/L overview & goal difference analytics',
        'Top Goal Scorers & Player of the Match award leaderboards',
        'Cumulative season minutes & fairness distribution charts',
      ]}
    />
  );
}
