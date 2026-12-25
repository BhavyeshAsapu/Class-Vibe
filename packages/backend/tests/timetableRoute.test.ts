import timetableRouter from '../src/routes/timetable';
import { StudentTimetable as Timetable } from '../src/models/StudentTimetable';
import { Types } from 'mongoose';

jest.mock('../src/models/StudentTimetable');
jest.mock('../src/middleware/auth', () => ({
  authenticate: (req: any, _res: any, next: any) => { next(); },
}));
jest.mock('../src/middleware/rateLimiter', () => ({
  generalRateLimit: (_req: any, _res: any, next: any) => next(),
}));
jest.mock('../src/config/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), http: jest.fn() },
}));

function createRes() {
  const res: any = {
    statusCode: 200,
    status(code: number) { this.statusCode = code; return this; },
    json: jest.fn().mockReturnThis(),
  };
  return res;
}

function getHandler(method: string, path: string) {
  const layer = (timetableRouter as any).stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method.toLowerCase()]
  );
  if (!layer) throw new Error('Route ' + method + ' ' + path + ' not found');
  const handlers = layer.route.stack;
  return handlers[handlers.length - 1].handle;
}

describe('GET /api/timetable', () => {
  afterEach(() => jest.clearAllMocks());

  it('returns success:true with empty slots when no timetable exists', async () => {
    const handler = getHandler('GET', '/');
    const req: any = { user: { id: '6acdd70299e98933d2b01c5e' }, params: {}, query: {}, body: {} };
    const res = createRes();
    (Timetable.findOne as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue(null),
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    const body = (res.json as jest.Mock).mock.calls[0][0];
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ slots: [] });
  });

  it('returns timetable document with slots array', async () => {
    const handler = getHandler('GET', '/');
    const req: any = { user: { id: '6acdd70299e98933d2b01c5e' }, params: {}, query: {}, body: {} };
    const res = createRes();
    const mockTimetable = {
      _id: new Types.ObjectId(),
      slots: [{ day: 'Monday', period: 1, sectionCode: 'CS-A' }],
    };
    (Timetable.findOne as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue(mockTimetable),
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    const body = (res.json as jest.Mock).mock.calls[0][0];
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.slots)).toBe(true);
    expect(body.data.slots[0].day).toBe('Monday');
  });

  it('returns 500 on DB errors', async () => {
    const handler = getHandler('GET', '/');
    const req: any = { user: { id: '6acdd70299e98933d2b01c5e' }, params: {}, query: {}, body: {} };
    const res = createRes();
    (Timetable.findOne as jest.Mock).mockReturnValue({
      lean: jest.fn().mockRejectedValue(new Error('DB failure')),
    });
    await handler(req, res);
    expect(res.statusCode).toBe(500);
    const body = (res.json as jest.Mock).mock.calls[0][0];
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INTERNAL_ERROR');
  });

  it('returns 401 when user is missing', async () => {
    const handler = getHandler('GET', '/');
    const req: any = { user: undefined, params: {}, query: {}, body: {} };
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(401);
    const body = (res.json as jest.Mock).mock.calls[0][0];
    expect(body.error.code).toBe('AUTH_REQUIRED');
  });
});

describe('Frontend timetable shape normalisation', () => {
  it('null API response does not cause .filter crash', () => {
    const rawData: any = null;
    const timetable = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : null;
    const entries = Array.isArray(timetable?.entries) ? timetable!.entries : [];
    expect(entries).toEqual([]);
    expect(() => entries.filter((e: any) => e.day === 'MON')).not.toThrow();
  });

  it('old stub empty array response normalises safely', () => {
    const rawData: any = [];
    const timetable = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : null;
    const entries = Array.isArray(timetable?.entries) ? timetable!.entries : [];
    expect(timetable).toBeNull();
    expect(entries).toEqual([]);
  });

  it('valid timetable object extracts entries array correctly', () => {
    const rawData: any = { entries: [{ day: 'TUE', startTime: '11:00', endTime: '12:00' }] };
    const timetable = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : null;
    const entries = Array.isArray(timetable?.entries) ? timetable!.entries : [];
    expect(entries).toHaveLength(1);
    expect(() => entries.filter((e: any) => e.day === 'TUE')).not.toThrow();
  });
});
