import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (process.env.NODE_ENV !== 'development') return new Response(null, {status: 404});
  if (new URL(request.url).searchParams.has('address')) {
    const interfaces = Object.entries(networkInterfaces())
      .filter(([name]) => !/virtual|vethernet|wsl|loopback|vmware/i.test(name))
      .flatMap(([, addresses]) => addresses || [])
      .filter(address => address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.'));
    return Response.json({address: interfaces[0]?.address || null}, {headers: {'Cache-Control': 'no-store'}});
  }
  const image = await readFile(path.join(process.cwd(), 'public', 'images', 'spaceefurniture', '静谧日式茶室与光影.png'));
  return new Response(image, {headers: {'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="spaceee-preview.png"', 'Cache-Control': 'no-store'}});
}
