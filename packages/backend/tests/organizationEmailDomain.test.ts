import { authService } from '../src/services/authService';
import { Organization } from '../src/models/Organization';
import { OrganizationDomain } from '../src/models/OrganizationDomain';
import { Types } from 'mongoose';

jest.mock('../src/models/Organization');
jest.mock('../src/models/OrganizationDomain');
jest.mock('../src/models/User');

describe('Organization Email Domain Verification', () => {
  const mockOrgId = new Types.ObjectId('6acdd13b2e81d6a082d6a04f');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Organization & Domain Lookup (resolveOrganizationFromEmail)', () => {
    it('resolves valid university address when active', async () => {
      (OrganizationDomain.findOne as jest.Mock).mockResolvedValue({
        organizationId: mockOrgId,
        domain: 'kluniversity.in',
        isActive: true,
      });

      (Organization.findById as jest.Mock).mockResolvedValue({
        _id: mockOrgId,
        name: 'KL University',
        isActive: true,
        studentIdPattern: '^(\\d+)',
      });

      const result = await authService.resolveOrganizationFromEmail('2300030000@kluniversity.in');

      expect(result).not.toBeNull();
      expect(result?.organizationId).toBe(mockOrgId.toString());
      expect(result?.organizationName).toBe('KL University');
      expect(result?.studentIdPattern).toBe('^(\\d+)');
    });

    it('returns null for unregistered domains', async () => {
      (OrganizationDomain.findOne as jest.Mock).mockResolvedValue(null);

      const result = await authService.resolveOrganizationFromEmail('user@gmail.com');
      expect(result).toBeNull();
    });

    it('rejects when organization itself is inactive', async () => {
      (OrganizationDomain.findOne as jest.Mock).mockResolvedValue({
        organizationId: mockOrgId,
        domain: 'kluniversity.in',
        isActive: true,
      });

      (Organization.findById as jest.Mock).mockResolvedValue({
        _id: mockOrgId,
        name: 'KL University',
        isActive: false,
      });

      const result = await authService.resolveOrganizationFromEmail('student@kluniversity.in');
      expect(result).toBeNull();
    });

    it('rejects when domain record is inactive', async () => {
      (OrganizationDomain.findOne as jest.Mock).mockResolvedValue(null);

      const result = await authService.resolveOrganizationFromEmail('student@kluniversity.in');
      expect(result).toBeNull();
    });

    it('handles malformed emails safely without throwing', async () => {
      expect(await authService.resolveOrganizationFromEmail('')).toBeNull();
      expect(await authService.resolveOrganizationFromEmail('not-an-email')).toBeNull();
      expect(await authService.resolveOrganizationFromEmail('@kluniversity.in')).toBeNull();
      expect(await authService.resolveOrganizationFromEmail('student@')).toBeNull();
    });
  });

  describe('2. Student ID Extraction (extractStudentId)', () => {
    it('extracts numeric student ID from email correctly', () => {
      const studentId = authService.extractStudentId('2300030000@kluniversity.in', '^(\\d+)');
      expect(studentId).toBe('2300030000');
    });

    it('falls back to local part if regex does not match', () => {
      const studentId = authService.extractStudentId('john.doe@kluniversity.in', '^(\\d+)');
      expect(studentId).toBe('john.doe');
    });
  });
});
