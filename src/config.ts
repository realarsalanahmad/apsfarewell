import gpayQrDataUri from './assets/gpay_qr_cropped.webp?inline';

// Single source of truth for Farewell Pass fee & event details.
export const PASS_AMOUNT_INR = 1800;

// Set to true for offline/local Demo Mode without Firebase Google Auth.
export const DEMO_AUTH_MODE = false;
export const DEMO_VALID_UTR = 'DEMO12345678';

export const EVENT_CONFIG = {
  school: 'ALIGARH PUBLIC SCHOOL',
  title: 'Aligarh Public School Farewell',
  dateLine: '19 Dec 2026 · 4:30 PM',
  amount: PASS_AMOUNT_INR,
  formattedAmount: `₹${PASS_AMOUNT_INR.toLocaleString('en-IN')}`,
  upiId: 'alinaqui8@oksbi',
  paymentQrImageUrl: gpayQrDataUri,
  payeeName: 'Naqui Ali',
  whatsappNumber: '919927788581',
  whatsappDisplay: '+91 99277 88581',
  codeValidityMinutes: 10,
  supportEmail: 'aligarhpublicschoolsupport@gmail.com',
  prefix: 'APSfarewell',
};
