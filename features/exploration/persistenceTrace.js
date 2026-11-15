/** Trace an existing persistence operation without changing its return or error behavior. */
export async function tracePersistenceStep(trace, {stage,eventType,errorCode,attemptId = null,metadata = {},completionMetadata = {}} , operation) {
  let span = null;
  try {span = trace?.span(stage,eventType,metadata,{attemptId});} catch {}
  try {
    const result = await operation();
    try {span?.complete({metadata:completionMetadata,attemptId});} catch {}
    return result;
  } catch (error) {
    try {span?.fail(errorCode,{attemptId});} catch {}
    throw error;
  }
}
