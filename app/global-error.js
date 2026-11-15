'use client';

import NextError from 'next/error';
import { useEffect } from 'react';
import { captureAppFailure } from '@/lib/monitoring/captureAppFailure';

export default function GlobalError({error}) {
  useEffect(()=>{
    captureAppFailure(error,{area:'client',operation:'render'});
  },[error]);

  return (
    <html>
      <body><NextError statusCode={0}/></body>
    </html>
  );
}
