// Findam referral programme: the text shown on the Refer page.
// Edit these lines to change the programme wording, add a reward amount, or link to a full programme document.
export const REFERRAL_PROGRAMME = {
  name: 'Findam Referral Programme',
  // One line that sums up what the referrer gains.
  promise: 'Refer a landlord to Findam and gain from their homes. Whenever a tenant pays to reach one of that landlord’s homes on Findam, we notify you, so you can ask the landlord for your referral reward. The landlord pays you directly.',
  // Optional: a reward amount, e.g. 'You receive 10% of the first month’s rent for every home let.' Leave empty to hide.
  reward: '',
  // Optional: link to the full programme terms (PDF, Google Doc or a page). Leave empty to hide the button.
  termsUrl: '',
  steps: [
    ['Refer a landlord', 'Send us the landlord’s name, phone number and area using the form below.'],
    ['We verify and list their homes', 'The Findam team calls the landlord, checks their homes and helps them list on Findam.'],
    ['We notify you', 'When a tenant pays to get the contact of one of their homes, or a home is rented, you get a notification on this page and on the bell.'],
    ['You collect from the landlord', 'Contact the landlord and ask for your referral reward. The landlord pays you directly, not Findam.'],
  ],
  rules: [
    'You only gain from landlords you referred and that we accepted.',
    'The referral reward is agreed with and paid by the landlord. Findam does not pay referral rewards.',
    'A landlord can only be referred once; the first accepted referral counts.',
    'Give a phone number where Findam can reach you about your referrals.',
  ],
}
