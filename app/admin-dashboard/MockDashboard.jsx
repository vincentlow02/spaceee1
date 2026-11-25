'use client';

import {useReducer} from 'react';
import AdminDashboard from './AdminDashboard';
import {allVisits,changeDemo,initialDemo,roomById,visitEvents} from './fixtures';

export default function MockDashboard() {
  const [demo,dispatch]=useReducer(changeDemo,initialDemo);
  const mockEntry=entry=>({...entry,source:'experience',tracked:true,generationId:entry.attempt?.generationId,
    mockResult:roomById[entry.spaceId]?.result,timeline:visitEvents(entry,demo.now)});
  return <AdminDashboard dispatch={dispatch} mock={{...demo,
    history:demo.history.map(mockEntry),live:demo.live?mockEntry(demo.live):null,
    attempts:allVisits(demo).flatMap(entry=>entry.attempt?[entry.attempt]:[]),
    coverage:{runtime:true,experience:true,events:true,ledger:true},
  }}/>;
}
