import React from 'react';
import { WebPlannerHandoffScreen } from '../../src/components/WebPlannerHandoffScreen';

export default function SquadManagementScreen() {
  return (
    <WebPlannerHandoffScreen
      icon="👟"
      title="Squad Roster & Holiday Availability"
      description="Add or edit players, bulk import rosters, assign preferred positions, and manage holiday/absence dates in the SubShuffle Web Planner."
      bullets={[
        'Add, edit, or bulk-paste squad rosters with shirt numbers',
        'Set preferred playing zones (Goalkeeper, Defence, Midfield, Attack)',
        'Manage player holiday calendars & matchday availability',
      ]}
    />
  );
}
