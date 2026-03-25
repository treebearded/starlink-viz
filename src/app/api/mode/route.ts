import { NextResponse } from 'next/server';

let mode: 'demo' | 'live' =
  process.env.DEMO_MODE === 'true' ? 'demo' : process.env.DEMO_MODE === 'false' ? 'live' : 'live';

export async function GET() {
  return NextResponse.json({ mode });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    mode = body.mode === 'live' ? 'live' : 'demo';
    return NextResponse.json({ mode });
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
}
