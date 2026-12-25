// Tests for bounded plan upload validation.
import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, validatePlanFile } from './uploads';
describe('plan uploads', () => { it('accepts supported files within the limit', () => expect(validatePlanFile({ name: 'plan.pdf', type: 'application/pdf', size: 100 })).toEqual([])); it('rejects unsupported and oversized files', () => { const errors = validatePlanFile({ name: 'plan.dwg', type: 'application/acad', size: MAX_FILE_BYTES + 1 }); expect(errors).toHaveLength(2); }); });
