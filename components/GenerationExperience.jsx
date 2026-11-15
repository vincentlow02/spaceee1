'use client';

import LiveRefinementResult from './refinement/LiveRefinementResult';

/** Keep one continuous refinement surface while generation changes state. */
export default function GenerationExperience({generation,headingClassName,onRetry,onRetrySave,onStopChecking,onResetFailure,onExplore}) {
  return <LiveRefinementResult generation={generation} headingClassName={headingClassName} onRetry={onRetry} onRetrySave={onRetrySave} onStopChecking={onStopChecking} onResetFailure={onResetFailure} onExplore={onExplore}/>;
}
