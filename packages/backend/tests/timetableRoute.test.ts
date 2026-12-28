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

describe('PATCH /api/timetable/slot-subject', () => {
  afterEach(() => jest.clearAllMocks());

  it('saves a personal subject name for an existing slot', async () => {
    const handler = getHandler('PATCH', '/slot-subject');
    const req: any = {
      user: { id: '6acdd70299e98933d2b01c5e' },
      body: { day: 'Monday', period: 1, subjectName: '  Physics  ' },
    };
    const res = createRes();
    const updated = {
      slots: [{ day: 'Monday', period: 1, sectionCode: 'C101', subjectName: 'Physics' }],
    };
    (Timetable.findOneAndUpdate as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue(updated),
    });

    await handler(req, res);

    expect(Timetable.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ slots: { $elemMatch: { day: 'Monday', period: 1 } } }),
      { $set: { 'slots.$.subjectName': 'Physics' } },
      { new: true }
    );
    expect(res.statusCode).toBe(200);
    expect((res.json as jest.Mock).mock.calls[0][0].data.slots[0].subjectName).toBe('Physics');
  });

  it('unsets subjectName when cleared with empty string', async () => {
    const handler = getHandler('PATCH', '/slot-subject');
    const req: any = {
      user: { id: '6acdd70299e98933d2b01c5e' },
      body: { day: 'MON', period: 2, subjectName: '   ' },
    };
    const res = createRes();
    (Timetable.findOneAndUpdate as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue({ slots: [{ day: 'Monday', period: 2, sectionCode: 'C101' }] }),
    });

    await handler(req, res);

    expect(Timetable.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ slots: { $elemMatch: { day: 'Monday', period: 2 } } }),
      { $unset: { 'slots.$.subjectName': 1 } },
      { new: true }
    );
    expect(res.statusCode).toBe(200);
  });

  it('returns 400 when subjectName exceeds 60 chars', async () => {
    const handler = getHandler('PATCH', '/slot-subject');
    const req: any = {
      user: { id: '6acdd70299e98933d2b01c5e' },
      body: { day: 'Monday', period: 1, subjectName: 'a'.repeat(61) },
    };
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect((res.json as jest.Mock).mock.calls[0][0].error.code).toBe('SUBJECT_TOO_LONG');
  });

  it('returns 404 when the timetable slot does not exist', async () => {
    const handler = getHandler('PATCH', '/slot-subject');
    const req: any = {
      user: { id: '6acdd70299e98933d2b01c5e' },
      body: { day: 'Monday', period: 5, subjectName: 'phy' },
    };
    const res = createRes();
    (Timetable.findOneAndUpdate as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue(null),
    });
    await handler(req, res);
    expect(res.statusCode).toBe(404);
    expect((res.json as jest.Mock).mock.calls[0][0].error.code).toBe('SLOT_NOT_FOUND');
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
