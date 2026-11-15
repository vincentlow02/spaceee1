const validTag=/^[A-Za-z][A-Za-z0-9_]{0,39}$/;

export function captureAppFailure(error,{area,operation,code}={}) {
  try {
    const safeArea=validTag.test(area || '')?area:'application';
    const safeOperation=validTag.test(operation || '')?operation:'unknown';
    const safeCode=validTag.test(code || '')?code:undefined;
    console.error('Application failure',{area:safeArea,operation:safeOperation,...(safeCode?{code:safeCode}:{})});
  } catch {} // Reporting must not interrupt the original error handling.
}
