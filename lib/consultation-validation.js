// Validation rules for the dedicated Consultation Booking form.
const FOCUS_AREAS = ['general-security-planning', 'service-selection', 'assessment-scoping', 'existing-provider', 'other'];
const TIME_WINDOWS = ['this-week', 'next-week', 'this-month', 'flexible'];
const FORMATS = ['video-call', 'phone-call', 'either'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+()\d\s.-]{7,40}$/;
const MIN_FILL_MS = 3000;

const str = (v) => (typeof v === 'string' ? v.trim() : '');

function validateConsultationBooking(input, now = Date.now()) {
  const errors = {};
  const data = {
    fullName: str(input.fullName),
    businessName: str(input.businessName),
    email: str(input.email).toLowerCase(),
    phone: str(input.phone),
    focusArea: str(input.focusArea),
    preferredTimeWindow: str(input.preferredTimeWindow),
    meetingFormat: str(input.meetingFormat),
    message: str(input.message)
  };

  if (!data.fullName) errors.fullName = 'Enter your full name.';
  else if (data.fullName.length > 120) errors.fullName = 'Full name must be 120 characters or fewer.';

  if (!data.businessName) errors.businessName = 'Enter your business name.';
  else if (data.businessName.length > 160) errors.businessName = 'Business name must be 160 characters or fewer.';

  if (!data.email) errors.email = 'Enter your email address.';
  else if (data.email.length > 254 || !EMAIL_RE.test(data.email)) {
    errors.email = 'Enter an email address in the format name@company.com.';
  }

  if (data.phone && !PHONE_RE.test(data.phone)) {
    errors.phone = 'Enter a valid phone number, or leave this field empty.';
  }

  if (!FOCUS_AREAS.includes(data.focusArea)) errors.focusArea = 'Select what you would like to discuss.';
  if (!TIME_WINDOWS.includes(data.preferredTimeWindow)) errors.preferredTimeWindow = 'Select your preferred timing.';
  if (!FORMATS.includes(data.meetingFormat)) errors.meetingFormat = 'Select your preferred meeting format.';

  if (data.message.length > 1000) errors.message = 'Message must be 1,000 characters or fewer.';

  let spam = false;
  if (str(input.companyFax)) spam = true;
  const started = Number(input.formStartedAt);
  if (!Number.isFinite(started) || now - started < MIN_FILL_MS || now - started > 24 * 60 * 60 * 1000) spam = true;

  return { valid: Object.keys(errors).length === 0, errors, data, spam };
}

module.exports = { validateConsultationBooking, FOCUS_AREAS, TIME_WINDOWS, FORMATS };
